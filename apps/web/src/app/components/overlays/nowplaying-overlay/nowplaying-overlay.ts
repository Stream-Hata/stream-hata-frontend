import type { ElementRef } from '@angular/core';
import type { SafeResourceUrl } from '@angular/platform-browser';
import type { WidgetConfig } from '@api/widgets.service';
import type { MusicListResponse, Track } from '@shared/types/music';
import {
	Component,
	computed,
	DestroyRef,
	effect,
	HostListener,
	inject,
	signal,
	untracked,
	ViewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { DomSanitizer } from '@angular/platform-browser';
import { MediaService } from '@api/media.service';
import { MusicService } from '@api/music.service';
import { WidgetConfigService } from '@api/widgets.service';
import { TranslatePipe } from '@shared/pipes/translate.pipe';
import { TuiMedia } from '@taiga-ui/cdk';
import { TuiIcon } from '@taiga-ui/core';
import { catchError, of, switchMap, timer } from 'rxjs';

interface PlayerInfo { playerState?: number; currentTime?: number; duration?: number }
interface PlayerMessage { event?: string; info?: number | PlayerInfo }

@Component({
	selector: 'app-nowplaying-overlay',
	imports: [TuiIcon, TuiMedia, TranslatePipe],
	styleUrl: './nowplaying-overlay.scss',
	templateUrl: './nowplaying-overlay.html',
})
export class NowPlayingOverlay {
	private readonly music = inject(MusicService);
	private readonly mediaService = inject(MediaService);
	private readonly configService = inject(WidgetConfigService);
	private readonly sanitizer = inject(DomSanitizer);
	private readonly destroyRef = inject(DestroyRef);
	private endTimer: ReturnType<typeof setTimeout> | null = null;
	private gestureTimer: ReturnType<typeof setTimeout> | null = null;
	private advancing = false;
	private queue: string[] = [];
	private completedTracks = this.loadCompletedTracks();
	private readonly playbackRevision = signal(0);
	private streamerPlaylistIndex = this.loadStreamerPlaylistIndex();

	@ViewChild('player')
	private player?: ElementRef<HTMLIFrameElement>;

	@ViewChild('media')
	private media?: ElementRef<HTMLMediaElement>;

	readonly state = toSignal(
		timer(0, 3000).pipe(
			switchMap(() =>
				this.music.list().pipe(catchError(() => of(null as MusicListResponse | null))),
			),
		),
		{ initialValue: null as MusicListResponse | null },
	);

	readonly remotePlayback = toSignal(
		timer(0, 1000).pipe(
			switchMap(() => this.music.current(this.lastControlRevision ?? undefined).pipe(catchError(() => of(null)))),
		),
		{ initialValue: null },
	);

	readonly config = toSignal(
		this.configService
			.watch('nowplaying')
			.pipe(catchError(() => of({ config: {} as WidgetConfig }))),
		{ initialValue: { config: {} as WidgetConfig } },
	);

	private readonly requestPlaylist = computed(() => {
		const today = new Date().toLocaleDateString('en-CA');

		return [...(this.state()?.tracks ?? [])]
			.filter((track) => new Date(track.lastAddedAt).toLocaleDateString('en-CA') === today)
			.sort((left, right) => Date.parse(left.lastAddedAt) - Date.parse(right.lastAddedAt));
	});

	readonly streamerPlaylist = computed(() => this.state()?.streamerPlaylist?.tracks ?? []);
	readonly playlist = computed(() => {
		this.playbackRevision();
		const serverTrack = this.serverCurrent();
		const selected = serverTrack?.videoId;
		const requestTracks = this.requestPlaylist();
		const requested = requestTracks.filter(
			(track) => !this.completedTracks.has(this.completedTrackKey(track)),
		);
		const streamerTracks = this.streamerPlaylist();
		if (selected && streamerTracks.some((track) => track.videoId === selected)) {
			return [...streamerTracks, ...requested];
		}
		const selectedRequest = requestTracks.find((track) => track.videoId === selected);
		if (selectedRequest) {
			return [selectedRequest, ...requested.filter((track) => track.videoId !== selectedRequest.videoId)];
		}
		if (serverTrack) {
			return [serverTrack, ...requested, ...streamerTracks];
		}
		return requested.length ? requested : streamerTracks;
	});

	private readonly restoredPlayback = this.storedPlayback();
	private restoredPositionApplied = false;
	private videoSeekApplied = false;
	private serverPlaylistIndexApplied = false;
	readonly currentId = signal<string | null>(this.restoredPlayback.id);
	readonly serverCurrent = signal<Track | null>(null);
	readonly reloadKey = signal(0);
	readonly finished = signal(false);
	readonly current = computed<Track | null>(
		() => this.playlist().find((track) => track.videoId === this.currentId()) ?? null,
	);

	readonly currentKind = computed(() => this.current()?.kind ?? '');
	readonly thumbnailFailed = signal(false);
	readonly playbackStarted = signal(false);
	readonly needsGesture = signal(false);
	readonly paused = signal(false);
	readonly mediaCurrentTime = signal(this.restoredPlayback.time);
	readonly mediaDuration = signal(0);
	readonly videoError = signal(false);
	readonly activeAudioUrl = signal('');
	readonly forceAudio = signal(false);
	private repairedSourceFor = '';
	readonly searchingAudio = signal(false);
	readonly sourceRepairFailed = signal(false);
	private audioFallbacks: string[] = [];
	private audioFallbackIndex = -1;
	private lastSeek: { videoId: string; time: number } | null = null;
	private resolvingYandexId = '';
	private readonly yandexAudioCache = new Map<string, string[]>();
	private lastControlRevision: number | null = null;
	private readonly remotePlaybackLoaded = signal(false);
	readonly thumbnailUrl = computed(() => {
		const track = this.current();
		const videoId = track ? this.sourceVideoId(track) : this.currentId();

		return videoId && this.currentKind() === 'youtube'
			? `rgg-sync/music/thumbnail?id=${encodeURIComponent(videoId)}`
			: '';
	});

	readonly showVideo = computed(() => this.config().config.showVideo !== false);
	readonly showControls = computed(() => this.config().config.showControls !== false);
	readonly showLabel = computed(() => this.config().config.showLabel !== false);
	private lastVideoKey = '';
	private playerReady = false;
	private lastVideoUrl: SafeResourceUrl | null = null;
	readonly videoUrl = computed<SafeResourceUrl | null>(() => {
		const track = this.current();
		const videoId = track ? this.sourceVideoId(track) : this.currentId();
		const kind = this.currentKind();

		if (!videoId || kind === 'audio' || kind === 'video') {
			return null;
		}

		const key = `${videoId}|${kind}|${this.reloadKey()}`;
		if (key === this.lastVideoKey) {
			return this.lastVideoUrl;
		}

		const params = [
			'autoplay=1',
			'controls=1',
			'autohide=1',
			'modestbranding=1',
			'rel=0',
			'showinfo=0',
			'iv_load_policy=3',
			'fs=0',
			'disablekb=1',
			'cc_load_policy=0',
			'playsinline=1',
			'enablejsapi=1',
			`origin=${encodeURIComponent(location.origin)}`,
			`reload=${this.reloadKey()}`,
		].join('&');

		this.lastVideoKey = key;
		this.lastVideoUrl = this.sanitizer.bypassSecurityTrustResourceUrl(
			`https://www.youtube.com/embed/${encodeURIComponent(videoId)}?${params}`,
		);

		return this.lastVideoUrl;
	});

	constructor() {
		effect(() => {
			const remote = this.remotePlayback();
			if (!remote) return;
			this.serverCurrent.set(remote.track);
			if (!this.remotePlaybackLoaded()) {
				this.remotePlaybackLoaded.set(true);
				this.lastControlRevision = remote.commandRevision;
				if (remote.track) this.currentId.set(remote.track.videoId);
				return;
			}
			if (this.lastControlRevision === null) {
				this.lastControlRevision = remote.commandRevision;
				return;
			}
			for (const command of remote.commands) {
				if (command.revision <= this.lastControlRevision) continue;
				this.lastControlRevision = command.revision;
				if (command.action === 'toggle') this.togglePlayback();
				if (command.action === 'next') this.skipTrack();
				if (command.action === 'rewind') this.rewindAudio();
				if (command.action === 'undo-rewind') this.undoRewind();
				if (command.action === 'seek') this.seekTo(command.positionSeconds ?? 0);
			}
			this.lastControlRevision = Math.max(this.lastControlRevision, remote.commandRevision);
		});

		effect(() => {
			const state = this.state();
			if (!state || this.serverPlaylistIndexApplied) return;
			this.serverPlaylistIndexApplied = true;
			const index = state.streamerPlaylist?.currentIndex;
			if (Number.isInteger(index) && index !== undefined && index >= 0) {
				this.streamerPlaylistIndex = index;
			}
		});

		effect(() => {
			const state = this.state();
			const track = this.serverCurrent();
			if (!state || !track || this.currentId() === track.videoId) return;
			const current = this.playlist().find((item) => item.videoId === track.videoId);
			if (current) {
				this.forgetCompletedTrack(current);
				this.finished.set(false);
				this.currentId.set(track.videoId);
				this.reloadKey.update((value) => value + 1);
			}
		});

		effect(() => {
			const state = this.state();
			if (!state) return;

			const playlist = this.playlist();
			const currentId = this.currentId();
			if (currentId) {
				const interruptedAt = this.streamerPlaylist().findIndex((track) => track.videoId === currentId);
				if (interruptedAt >= 0) this.setStreamerPlaylistIndex(interruptedAt);
			}
			const ids = playlist
				.map((track) => track.videoId);

			if (!playlist.length) {
				this.queue = [];
				this.currentId.set(null);
				return;
			}

			let added: string[] = [];
			if (!this.queue.length) {
				this.queue = [...ids];
				if (!ids.length) {
					this.currentId.set(null);
					this.finished.set(true);
					return;
				}
				if (this.finished()) {
					this.finished.set(false);
					this.currentId.set(ids[this.streamerPlaylistIndex % ids.length] ?? ids[0]);
					return;
				}
			} else {
				const current = this.currentId();
				const existing = this.queue.filter((id) => ids.includes(id));
				added = ids.filter((id) => !this.queue.includes(id));
				const index = current ? existing.indexOf(current) : -1;

				if (added.length) {
					if (index >= 0) existing.splice(index + 1, 0, ...added);
					else existing.push(...added);
				}
				this.queue = existing;
			}

			if (this.finished()) {
				if (added.length) {
					this.finished.set(false);
					const isStreamerPlaylist = !this.requestPlaylist().some(
						(item) => !this.completedTracks.has(this.completedTrackKey(item)),
					);
					const nextId = isStreamerPlaylist
						? ids[this.streamerPlaylistIndex % ids.length]
						: added[0];
					this.currentId.set(nextId ?? added[0]);
				}
				return;
			}

			if (!this.currentId() || !this.queue.includes(this.currentId() ?? '')) {
				const nextId = added.length ? added[0] : this.queue[0];
				if (nextId) this.currentId.set(nextId);
			}
		});

		effect(() => {
			const videoId = this.currentId();
			this.reloadKey();
			if (!this.remotePlaybackLoaded()) return;
			const restorePosition = !this.restoredPositionApplied && videoId === this.restoredPlayback.id;
			this.restoredPositionApplied = true;
			this.mediaCurrentTime.set(restorePosition ? this.restoredPlayback.time : 0);
			this.videoSeekApplied = false;
			this.playerReady = false;
			this.persistCurrent(videoId, restorePosition ? this.restoredPlayback.time : 0);
			this.music.setCurrent(videoId).subscribe({ error: () => undefined });
			this.thumbnailFailed.set(false);
			this.videoError.set(false);
			this.activeAudioUrl.set('');
			this.forceAudio.set(false);
			this.repairedSourceFor = '';
			this.sourceRepairFailed.set(false);
			this.searchingAudio.set(false);
			this.audioFallbacks = [];
			this.audioFallbackIndex = -1;
			this.playbackStarted.set(false);
			this.needsGesture.set(false);
			this.clearEndTimer();
			this.clearGestureTimer();

			if (!this.currentId()) {
				return;
			}

			const duration = untracked(() => this.current()?.durationSeconds ?? 0);
			this.scheduleEnd(duration);
			const track = untracked(() => this.current());
			if (track?.kind === 'yandex') this.resolveYandexTrack(track);
		});

		timer(0, 5000).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
			if (this.currentId() && this.playbackStarted()) {
				this.persistCurrent(this.currentId());
				this.reportPlaybackPosition();
			}
		});

		this.destroyRef.onDestroy(() => {
			this.clearEndTimer();
			this.clearGestureTimer();
		});
	}

	@HostListener('window:message', ['$event'])
	onMessage(event: MessageEvent): void {
		if (
			!event.origin.includes('youtube.com') ||
			event.source !== this.player?.nativeElement.contentWindow ||
			!this.playerReady
		) {
			return;
		}

		const payload = this.parseMessage(event.data);

		if (payload?.event === 'onStateChange') {
			this.applyPlayerState(typeof payload.info === 'number' ? payload.info : undefined);
		}

		if (payload?.event === 'infoDelivery' && typeof payload.info === 'object') {
			this.applyPlayerState(payload.info.playerState);
			if (typeof payload.info.currentTime === 'number') this.onMediaTime(payload.info.currentTime);
			if (typeof payload.info.duration === 'number') this.mediaDuration.set(payload.info.duration);
		}

		if (payload?.event === 'onError') {
			this.handleVideoError();
		}
	}

	onVideoLoad(event: Event): void {
		const frame = event.target as HTMLIFrameElement;
		if (frame !== this.player?.nativeElement) return;
		this.playerReady = true;

		this.listenToPlayer(frame);
		setTimeout(() => this.listenToPlayer(frame), 1000);
		setTimeout(() => this.listenToPlayer(frame), 3000);
		const resumeVideo = (): void => {
			if (
				this.currentId() !== this.restoredPlayback.id ||
				this.videoSeekApplied ||
				this.restoredPlayback.time < 1
			) {
				return;
			}
			this.videoSeekApplied = true;
			frame.contentWindow?.postMessage(
				JSON.stringify({
					event: 'command',
					func: 'seekTo',
					args: [this.restoredPlayback.time, true],
				}),
				'*',
			);
		};
		setTimeout(resumeVideo, 1000);
		setTimeout(resumeVideo, 3000);

		for (const func of ['playVideo', 'unMute']) {
			frame.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args: [] }), '*');
		}

		this.videoError.set(false);
		this.clearGestureTimer();
		this.gestureTimer = setTimeout(() => {
			if (!this.playbackStarted() && !this.videoError()) {
				this.needsGesture.set(true);
			}
		}, 2500);
	}

	resumePlayback(): void {
		if (this.media?.nativeElement) {
			void this.media.nativeElement.play();
			this.paused.set(false);
			this.needsGesture.set(false);

			return;
		}

		this.sendCommand('playVideo');
		this.sendCommand('unMute');
		this.sendCommand('setVolume', [100]);
		this.paused.set(false);
		this.needsGesture.set(false);
		this.scheduleEnd();
	}

	togglePlayback(): void {
		if (this.media?.nativeElement) {
			if (this.media.nativeElement.paused) {
				void this.media.nativeElement.play();
				this.paused.set(false);
				this.scheduleEnd();
			} else {
				this.media.nativeElement.pause();
				this.paused.set(true);
				this.clearEndTimer();
			}

			return;
		}

		if (this.paused()) {
			this.resumePlayback();

			return;
		}

		this.sendCommand('pauseVideo');
		this.paused.set(true);
		this.clearEndTimer();
	}

	onMediaPlaying(): void {
		this.playbackStarted.set(true);
		const track = this.current();
		const recovered = this.audioFallbacks[this.audioFallbackIndex];
		if (track && recovered && this.repairedSourceFor !== `${track.videoId}|${recovered}`) {
			this.repairedSourceFor = `${track.videoId}|${recovered}`;
			this.music.replaceSource(track.videoId, recovered).subscribe({
				next: () => this.sourceRepairFailed.set(false),
				error: () => {
					this.repairedSourceFor = '';
					this.sourceRepairFailed.set(true);
				},
			});
		}
		this.paused.set(false);
		this.needsGesture.set(false);
		this.clearGestureTimer();
		this.scheduleEnd();
		this.reportPlaybackPosition();
	}

	onMediaPause(): void {
		this.paused.set(true);
		this.clearEndTimer();
		this.reportPlaybackPosition();
	}

	onMediaMetadata(event: Event): void {
		const media = event.target as HTMLMediaElement;
		this.mediaDuration.set(Number.isFinite(media.duration) ? media.duration : 0);
		this.scheduleEnd();
	}

	handleMediaError(event: Event): void {
		const media = event.currentTarget;
		if (media instanceof HTMLAudioElement) {
			if (media !== this.media?.nativeElement) return;
			const expected = this.activeAudioUrl() || this.current()?.url || '';
			const actual = media.currentSrc;
			const requested = media.getAttribute('src') ?? '';
			if (expected && ((actual && this.normalizeMediaURL(expected) !== this.normalizeMediaURL(actual)) ||
				(requested && this.normalizeMediaURL(expected) !== this.normalizeMediaURL(requested)))) {
				return;
			}
		}
		this.handleVideoError();
	}

	handleMediaEnded(event: Event): void {
		const media = event.currentTarget;
		if (media instanceof HTMLAudioElement) {
			if (media !== this.media?.nativeElement) return;
			const expected = this.activeAudioUrl() || this.current()?.url || '';
			const actual = media.currentSrc || media.getAttribute('src') || '';
			if (expected && actual && this.normalizeMediaURL(expected) !== this.normalizeMediaURL(actual)) return;
		}
		this.nextTrack();
	}

	private sourceVideoId(track: Track): string {
		try {
			const url = new URL(track.url, location.href);
			const host = url.hostname.toLowerCase();
			if (host === 'youtu.be') return url.pathname.split('/').filter(Boolean)[0] ?? track.videoId;
			const queryId = url.searchParams.get('v');
			if (queryId) return queryId;
			return url.pathname.match(/\/embed\/([^/]+)/)?.[1] ?? track.videoId;
		} catch {
			return track.videoId;
		}
	}

	private normalizeMediaURL(value: string): string {
		try {
			return new URL(value, location.href).href;
		} catch {
			return value;
		}
	}

	handleVideoError(): void {
		if (this.currentKind() === 'audio' || this.currentKind() === 'yandex' || this.currentKind() === 'youtube') {
			this.forceAudio.set(this.currentKind() === 'youtube');
			this.recoverAudio();
			return;
		}

		this.clearEndTimer();
		this.clearGestureTimer();
		this.videoError.set(true);
		this.playbackStarted.set(false);
		this.needsGesture.set(false);
		this.paused.set(true);

		setTimeout(() => {
			if (this.videoError()) {
				this.nextTrack();
			}
		}, 1500);
	}

	private recoverAudio(): void {
		const track = this.current();
		if (!track || this.searchingAudio()) return;

		this.clearEndTimer();
		this.clearGestureTimer();
		this.playbackStarted.set(false);
		this.paused.set(true);
		if (this.audioFallbackIndex + 1 < this.audioFallbacks.length) {
			this.audioFallbackIndex += 1;
			this.activeAudioUrl.set(this.mediaService.playUrl(this.audioFallbacks[this.audioFallbackIndex]));
			return;
		}
		if (this.audioFallbacks.length) {
			this.nextTrack();
			return;
		}

		this.searchingAudio.set(true);
		this.music.searchAudio(track.title, track.author, track.url).subscribe({
			next: ({ sources }) => {
				if (this.currentId() !== track.videoId) return;
				this.searchingAudio.set(false);
				this.audioFallbacks = sources.map((source) => source.url);
				this.audioFallbackIndex = 0;
				if (this.audioFallbacks.length) {
					this.activeAudioUrl.set(this.mediaService.playUrl(this.audioFallbacks[0]));
				} else {
					this.nextTrack();
				}
			},
			error: () => {
				if (this.currentId() !== track.videoId) return;
				this.searchingAudio.set(false);
				this.nextTrack();
			},
		});
	}

	private resolveYandexTrack(track: Track): void {
		const cachedSources = this.yandexAudioCache.get(track.videoId);
		if (cachedSources?.length) {
			this.audioFallbacks = cachedSources;
			this.audioFallbackIndex = 0;
			this.activeAudioUrl.set(this.mediaService.playUrl(cachedSources[0]));
			return;
		}
		if (this.resolvingYandexId === track.videoId) return;
		this.resolvingYandexId = track.videoId;
		this.searchingAudio.set(true);
		this.music.searchAudio(track.title, track.author, track.url).subscribe({
			next: ({ sources }) => {
				if (this.currentId() !== track.videoId) return;
				this.resolvingYandexId = '';
				this.searchingAudio.set(false);
				this.audioFallbacks = sources.map((source) => source.url);
				this.audioFallbackIndex = 0;
				if (this.audioFallbacks.length) {
					this.yandexAudioCache.set(track.videoId, this.audioFallbacks);
					if (this.yandexAudioCache.size > 64) {
						const oldestId = this.yandexAudioCache.keys().next().value;
						if (oldestId) this.yandexAudioCache.delete(oldestId);
					}
					this.activeAudioUrl.set(this.mediaService.playUrl(this.audioFallbacks[0]));
				} else {
					this.nextTrack();
				}
			},
			error: () => {
				if (this.currentId() !== track.videoId) return;
				this.resolvingYandexId = '';
				this.searchingAudio.set(false);
				this.nextTrack();
			},
		});
	}

	skipTrack(): void {
		this.clearEndTimer();
		this.nextTrack(true);
	}

	nextTrack(force = false): void {
		if (!this.queue.length || !this.currentId() || (this.advancing && !force)) {
			return;
		}

		this.advancing = true;
		const currentId = this.currentId() ?? '';
		const streamerTracks = this.streamerPlaylist();
		const wasStreamerTrack =
			streamerTracks.some((track) => track.videoId === currentId) &&
			!this.requestPlaylist().some(
				(track) => track.videoId === currentId && !this.completedTracks.has(this.completedTrackKey(track)),
			);
		if (wasStreamerTrack && this.queue.includes(currentId)) {
			this.setStreamerPlaylistIndex(
				(this.queue.indexOf(currentId) + 1) % Math.max(1, streamerTracks.length),
			);
		}
		this.rememberCompletedTrack(currentId);
		const index = this.queue.indexOf(currentId);
		const next = index >= 0 ? this.queue[index + 1] : undefined;

		if (!next) {
			if (wasStreamerTrack && streamerTracks.length) {
				const nextIndex = this.streamerPlaylistIndex % streamerTracks.length;
				this.finished.set(false);
				this.currentId.set(streamerTracks[nextIndex].videoId);
				this.reloadKey.update((value) => value + 1);
				setTimeout(() => {
					this.advancing = false;
				}, 1000);
				return;
			}
			this.finished.set(true);
			this.currentId.set(null);
			this.serverCurrent.set(null);
			this.music.setCurrent(null).subscribe({ error: () => undefined });
			this.playbackRevision.update((value) => value + 1);
			this.clearEndTimer();
			setTimeout(() => {
				this.advancing = false;
			}, 1000);

			return;
		}

		this.finished.set(false);
		this.reloadKey.update((value) => value + 1);
		this.currentId.set(next);
		if (wasStreamerTrack) this.setStreamerPlaylistIndex(this.streamerPlaylistIndex);
		setTimeout(() => {
			this.advancing = false;
		}, 1000);
	}

	onMediaTime(value: number): void {
		this.mediaCurrentTime.set(Number.isFinite(value) ? value : 0);
	}

	rewindAudio(): void {
		const track = this.current();
		if (!track) return;
		const currentTime = this.media?.nativeElement.currentTime ?? this.mediaCurrentTime();
		this.lastSeek = { videoId: track.videoId, time: currentTime };
		this.seekTo(Math.max(0, currentTime - 10));
	}

	undoRewind(): void {
		const track = this.current();
		const previous = this.lastSeek;
		if (!track || !previous || previous.videoId !== track.videoId) return;
		this.seekTo(previous.time);
		this.lastSeek = null;
	}

	private seekTo(seconds: number): void {
		const duration = this.mediaDuration() || this.current()?.durationSeconds || seconds;
		const bounded = Math.min(Math.max(0, seconds), duration);
		this.mediaCurrentTime.set(bounded);
		if (this.media?.nativeElement) {
			this.media.nativeElement.currentTime = bounded;
			this.reportPlaybackPosition();
			return;
		}
		if (this.currentKind() === 'youtube') this.sendCommand('seekTo', [bounded, true]);
		this.reportPlaybackPosition();
	}

	private reportPlaybackPosition(): void {
		const track = this.current();
		if (!track) return;
		const positionSeconds = this.media?.nativeElement.currentTime ?? this.mediaCurrentTime();
		const durationSeconds = this.mediaDuration() || track.durationSeconds;
		this.music.reportProgress({
			videoId: track.videoId,
			positionSeconds,
			durationSeconds,
			paused: this.paused(),
		}).subscribe({ error: () => undefined });
	}

	readonly elapsed = computed(() => this.formatTime(this.mediaCurrentTime()));

	readonly duration = computed(() => this.formatTime(this.current()?.durationSeconds ?? 0));

	private formatTime(seconds: number): string {
		const safe = Math.max(0, Math.floor(seconds));
		const minutes = Math.floor(safe / 60);
		const rest = safe % 60;

		return `${minutes}:${String(rest).padStart(2, '0')}`;
	}

	private scheduleEnd(seconds = this.current()?.durationSeconds ?? 0): void {
		this.clearEndTimer();

		if (this.paused() || !this.playbackStarted()) {
			return;
		}

		const duration = seconds || this.mediaDuration();
		if (!duration) {
			return;
		}

		this.endTimer = setTimeout(() => this.nextTrack(), Math.max(15, duration + 10) * 1000);
	}

	private clearEndTimer(): void {
		if (this.endTimer) {
			clearTimeout(this.endTimer);
			this.endTimer = null;
		}
	}

	private clearGestureTimer(): void {
		if (this.gestureTimer) {
			clearTimeout(this.gestureTimer);
			this.gestureTimer = null;
		}
	}

	private applyPlayerState(value?: number | string): void {
		const state = typeof value === 'string' ? Number(value) : value;

		if (state === 0) {
			this.nextTrack();
		}

		if (state === 1 || state === 3) {
			this.playbackStarted.set(true);
			this.paused.set(state === 3);
			this.needsGesture.set(false);
			this.clearGestureTimer();

			if (state === 1) {
				this.paused.set(false);
				this.scheduleEnd();
			}
			this.reportPlaybackPosition();
		}

		if (state === 2) {
			this.paused.set(true);
			this.clearEndTimer();
			this.reportPlaybackPosition();
		}
	}

	private listenToPlayer(frame: HTMLIFrameElement): void {
		frame.contentWindow?.postMessage(
			JSON.stringify({ event: 'listening', id: 'nowplaying-player', channel: 'widget' }),
			'*',
		);
	}

	private sendCommand(func: string, args: unknown[] = []): void {
		this.player?.nativeElement.contentWindow?.postMessage(
			JSON.stringify({ event: 'command', func, args }),
			'*',
		);
	}

	private completedTrackKey(track: Track): string {
		const day = new Date(track.lastAddedAt).toLocaleDateString('en-CA');
		return `${day}|${track.videoId}`;
	}

	private loadCompletedTracks(): Set<string> {
		try {
			const raw = localStorage.getItem('nsh.nowplaying.completed');
			const values: unknown = raw ? JSON.parse(raw) : [];
			const completed = new Set<string>();
			if (Array.isArray(values)) {
				for (const value of values) {
					if (typeof value !== 'string') continue;
					const [first, ...rest] = value.split('|');
					if (/^\d{4}-\d{2}-\d{2}$/.test(first) && rest.length) {
						completed.add(value);
						continue;
					}
					const addedAt = rest.join('|');
					const timestamp = Date.parse(addedAt);
					if (first && Number.isFinite(timestamp)) {
						completed.add(`${new Date(timestamp).toLocaleDateString('en-CA')}|${first}`);
					} else if (first && addedAt) {
						completed.add(value);
					}
				}
			}
			return completed;
		} catch {
			return new Set();
		}
	}

	private rememberCompletedTrack(videoId: string): void {
		const track = this.requestPlaylist().find((item) => item.videoId === videoId);
		if (!track) return;

		this.completedTracks.add(this.completedTrackKey(track));
		this.playbackRevision.update((value) => value + 1);
		try {
			localStorage.setItem('nsh.nowplaying.completed', JSON.stringify([...this.completedTracks].slice(-1000)));
		} catch {
			// storage may be unavailable
		}
	}

	private forgetCompletedTrack(track: Track): void {
		if (!this.completedTracks.delete(this.completedTrackKey(track))) return;
		this.playbackRevision.update((value) => value + 1);
		try {
			localStorage.setItem('nsh.nowplaying.completed', JSON.stringify([...this.completedTracks].slice(-1000)));
		} catch {
			// storage may be unavailable
		}
	}

	private loadStreamerPlaylistIndex(): number {
		try {
			const value = Number(localStorage.getItem('nsh.nowplaying.streamer-index') ?? 0);
			return Number.isInteger(value) && value >= 0 ? value : 0;
		} catch { return 0; }
	}

	private setStreamerPlaylistIndex(index: number): void {
		const tracks = this.streamerPlaylist();
		const normalized = tracks.length ? ((Math.trunc(index) % tracks.length) + tracks.length) % tracks.length : 0;
		if (normalized === this.streamerPlaylistIndex) return;
		this.streamerPlaylistIndex = normalized;
		this.music.setStreamerPlaylistIndex(normalized).subscribe({ error: () => undefined });
	}

	private storedPlayback(): { id: string | null; time: number } {
		try {
			const raw = localStorage.getItem('nsh.nowplaying.current');
			if (!raw) return { id: null, time: 0 };

			const saved = JSON.parse(raw) as { id?: string; at?: number; time?: number };
			if (!saved.id || !saved.at || Date.now() - saved.at > 6 * 60 * 60 * 1000) {
				localStorage.removeItem('nsh.nowplaying.current');
				return { id: null, time: 0 };
			}

			return { id: saved.id, time: Math.max(0, Number(saved.time) || 0) };
		} catch {
			return { id: null, time: 0 };
		}
	}

	private persistCurrent(videoId: string | null, time = this.mediaCurrentTime()): void {
		try {
			if (videoId) {
				localStorage.setItem(
					'nsh.nowplaying.current',
					JSON.stringify({ id: videoId, at: Date.now(), time }),
				);
			} else {
				localStorage.removeItem('nsh.nowplaying.current');
			}
		} catch {
			// storage may be unavailable
		}
	}

	private parseMessage(
		data: unknown,
	): { event?: string; info?: number | { playerState?: number; currentTime?: number; duration?: number } } | null {
		if (typeof data === 'object' && data !== null) {
			return data as PlayerMessage;
		}

		if (typeof data !== 'string') {
			return null;
		}

		try {
			return JSON.parse(data) as PlayerMessage;
		} catch {
			return null;
		}
	}
}
