import type { HttpErrorResponse } from '@angular/common/http';
import type { MusicControlAction } from '@api/music.service';
import type { MusicListResponse, Track } from '@shared/types/music';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { AppSettingsService } from '@api/app-settings.service';
import { DesktopHotkeysService } from '@api/desktop-hotkeys.service';
import { I18nService } from '@api/i18n.service';
import { MusicService } from '@api/music.service';
import { saveTextFile } from '@shared/helpers/save-file';
import { TranslatePipe } from '@shared/pipes/translate.pipe';
import {
	TuiTable,
	TuiTableTbody,
	TuiTableTd,
	TuiTableTh,
	TuiTableThead,
} from '@taiga-ui/addon-table';
import { TuiButton, TuiIcon, TuiInput, TuiSlider, TuiTextfield } from '@taiga-ui/core';
import { TuiBadge } from '@taiga-ui/kit';
import { catchError, firstValueFrom, fromEvent, merge, of, switchMap, timer } from 'rxjs';
import { FeatureStatusNotice } from '../../ui/feature-status-notice';
import { UnstableBadge } from '../../ui/unstable-badge/unstable-badge';

type MusicTab = 'tracks' | 'streamer' | 'favorites' | 'shortcuts';

interface GroupedStreamerTrack {
	track: Track;
	playlistIndex: number;
}

interface StreamerAlbumGroup {
	key: string;
	title: string;
	tracks: GroupedStreamerTrack[];
}

function normalizeArtistKey(value: string): string {
	return value
		.normalize('NFKC')
		.replace(/\s*[-–—]\s*(?:topic|vevo|official(?:\s+(?:audio|video))?)$/i, '')
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim()
		.toLocaleLowerCase();
}

function musicLabelsMatch(left: string, right: string): boolean {
	const leftWords = left.split(' ').filter(Boolean);
	const rightWords = right.split(' ').filter(Boolean);
	if (leftWords.length !== rightWords.length || leftWords.length === 0) return false;
	const unmatched = new Set(rightWords.map((_, index) => index));
	for (const word of leftWords) {
		const exact = Array.from(unmatched).find((index) => rightWords[index] === word);
		if (exact !== undefined) {
			unmatched.delete(exact);
			continue;
		}
		const close = Array.from(unmatched).find((index) => musicWordsOneEditApart(word, rightWords[index]));
		if (close === undefined) return false;
		unmatched.delete(close);
	}
	return unmatched.size === 0;
}

function musicWordsOneEditApart(left: string, right: string): boolean {
	const a = Array.from(left);
	const b = Array.from(right);
	if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 5) return false;
	let i = 0;
	let j = 0;
	let edits = 0;
	while (i < a.length && j < b.length) {
		if (a[i] === b[j]) {
			i++;
			j++;
			continue;
		}
		if (++edits > 1) return false;
		if (a.length > b.length) {
			i++;
		} else if (b.length > a.length) {
			j++;
		} else {
			i++;
			j++;
		}
	}
	return edits + Number(i < a.length || j < b.length) === 1;
}

function countUniqueArtists(tracks: Track[]): number {
	const artists: string[] = [];
	for (const track of tracks) {
		const artist = normalizeArtistKey(track.author);
		if (!artist || artists.some((known) => musicLabelsMatch(known, artist))) continue;
		artists.push(artist);
	}
	return artists.length;
}

export function extractDroppedUrl(dataTransfer: DataTransfer | null): string {
	if (!dataTransfer) return '';

	for (const type of ['text/uri-list', 'text/plain']) {
		const value = dataTransfer.getData(type)
			.split(/\r?\n/)
			.map((line) => line.trim())
			.find((line) => line && !line.startsWith('#'));

		if (!value) continue;

		try {
			const url = new URL(value);
			if (url.protocol === 'http:' || url.protocol === 'https:') return url.href;
		} catch {
			// Ignore non-URL drag payloads and try the next supported MIME type.
		}
	}

	return '';
}

const EMPTY: MusicListResponse = {
	tracks: [],
	stats: { totalTracks: 0, totalDurationSeconds: 0, uniqueAuthors: 0 },
	enabled: true,
};

@Component({
	imports: [
		TuiBadge,
		TuiButton,
		TuiIcon,
		TuiInput,
		TuiTable,
		TuiTableTbody,
		TuiTableTd,
		TuiTableTh,
		TuiTableThead,
		TuiTextfield,
		TuiSlider,
		FeatureStatusNotice,
		UnstableBadge,
		TranslatePipe,
	],
	selector: 'app-music-page',
	styleUrl: './music-page.scss',
	templateUrl: './music-page.html',
})
export default class MusicPage {
	private readonly service = inject(MusicService);
	readonly appSettings = inject(AppSettingsService);
	readonly hotkeys = inject(DesktopHotkeysService);
	private readonly i18n = inject(I18nService);
	private readonly destroyRef = inject(DestroyRef);
	private readonly refresh = signal(0);

	readonly tab = signal<MusicTab>('tracks');
	readonly link = signal('');
	readonly trackDropActive = signal(false);
	readonly playlistLink = signal('');
	readonly streamerTrackLink = signal('');
	readonly streamerPlaylistCollapsed = signal(false);
	readonly collapsedArtists = signal<ReadonlySet<string>>(new Set());
	readonly collapsedAlbums = signal<ReadonlySet<string>>(new Set());
	readonly sortField = signal<'artist' | 'album' | 'year'>('artist');
	readonly sortAscending = signal(true);
	readonly queueingTrackId = signal<string | null>(null);
	readonly queueError = signal('');
	readonly filter = signal('');
	readonly musicToolsPinned = computed(() => this.tab() === 'tracks');
	readonly stickySearchOpen = signal(false);
	readonly adding = signal(false);
	readonly error = signal<string | null>(null);
	readonly telegramSent = signal(false);
	readonly playbackError = signal('');
	readonly playbackCommandBusy = signal(false);
	readonly seekPosition = signal<number | null>(null);
	private readonly playbackClock = toSignal(timer(0, 1000), { initialValue: 0 });

	constructor() {
		fromEvent<KeyboardEvent>(window, 'keydown')
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe((event) => {
				if (
					this.tab() !== 'tracks' ||
					!event.ctrlKey ||
					(event.key.toLowerCase() !== 'l' && event.code !== 'KeyL')
				) {
					return;
				}
				event.preventDefault();
				event.stopPropagation();
				this.stickySearchOpen.set(true);
				requestAnimationFrame(() =>
					document.querySelector<HTMLInputElement>('.music-sticky-search input')?.focus(),
				);
			});
	}

	readonly playback = toSignal(
		timer(0, 3000).pipe(
			switchMap(() => this.service.current().pipe(catchError(() => of(null)))),
		),
		{ initialValue: null },
	);

	readonly playbackDuration = computed(() =>
		this.playback()?.playbackPosition.durationSeconds ?? this.playback()?.track?.durationSeconds ?? 0,
	);

	readonly playbackPaused = computed(() => this.playback()?.playbackPosition.paused ?? true);

	readonly playbackSeconds = computed(() => {
		this.playbackClock();
		const position = this.playback()?.playbackPosition;
		if (!position) return 0;
		const updatedAt = Date.parse(position.updatedAt);
		const elapsed = !position.paused && Number.isFinite(updatedAt)
			? Math.max(0, (Date.now() - updatedAt) / 1000)
			: 0;
		const current = position.positionSeconds + elapsed;
		return position.durationSeconds > 0 ? Math.min(current, position.durationSeconds) : current;
	});

	readonly seekValue = computed(() => this.seekPosition() ?? this.playbackSeconds());

	readonly tracks = computed(() => {
		const today = new Date().toLocaleDateString('en-CA');

		const filter = this.filter().trim().toLocaleLowerCase('ru-RU');
		const tracks = this.data().tracks.filter((track) => {
			const addedToday = new Date(track.lastAddedAt).toLocaleDateString('en-CA') === today;
			const matches = !filter || [track.title, track.author, track.album, track.videoId]
				.some((value) => value.toLocaleLowerCase('ru-RU').includes(filter));
			return addedToday && matches;
		});
		const direction = this.sortAscending() ? 1 : -1;
		const field = this.sortField();
		return tracks.sort((left, right) => {
			const primary = field === 'year'
				? left.year - right.year
				: (field === 'artist' ? left.author : left.album).localeCompare(
					field === 'artist' ? right.author : right.album,
					this.i18n.language(),
				);
			const secondary = field === 'year'
				? left.author.localeCompare(right.author, this.i18n.language())
				: (field === 'artist' ? left.album : left.author).localeCompare(
					field === 'artist' ? right.album : right.author,
					this.i18n.language(),
				);
			return direction * (primary || secondary || left.title.localeCompare(right.title, this.i18n.language()));
		});
	});

	readonly streamerTracks = computed(() => this.data().streamerPlaylist?.tracks ?? []);
	readonly streamerArtistGroups = computed(() => {
		const artists = new Map<string, { name: string; albums: Map<string, StreamerAlbumGroup> }>();
		for (const [playlistIndex, track] of this.streamerTracks().entries()) {
			const artistName = track.author.trim() || this.i18n.t('musicPage.unknownArtist');
			const albumTitle = track.album.trim() || this.i18n.t('musicPage.singles');
			const normalizedArtist = normalizeArtistKey(artistName) || artistName.toLocaleLowerCase();
			const artistKey =
				Array.from(artists.keys()).find((key) => musicLabelsMatch(key, normalizedArtist)) ??
				normalizedArtist;
			const normalizedAlbum = normalizeArtistKey(albumTitle) || albumTitle.toLocaleLowerCase();
			let artist = artists.get(artistKey);
			if (!artist) {
				artist = { name: artistName, albums: new Map() };
				artists.set(artistKey, artist);
			}
			const albumKey =
				Array.from(artist.albums.keys()).find((key) => musicLabelsMatch(key, normalizedAlbum)) ??
				normalizedAlbum;
			let album = artist.albums.get(albumKey);
			if (!album) {
				album = { key: albumKey, title: albumTitle, tracks: [] };
				artist.albums.set(albumKey, album);
			}
			album.tracks.push({ track, playlistIndex });
		}
		return Array.from(artists, ([key, artist]) => ({
			key,
			name: artist.name,
			albums: Array.from(artist.albums.values()),
		}));
	});

	readonly favoriteTracks = computed(() => this.data().favorites ?? []);

	toggleTrackSort(field: 'artist' | 'album' | 'year'): void {
		if (this.sortField() === field) {
			this.sortAscending.update((value) => !value);
		} else {
			this.sortField.set(field);
			this.sortAscending.set(true);
		}
	}

	toggleArtist(key: string): void {
		const next = new Set(this.collapsedArtists());
		if (next.has(key)) {
			next.delete(key);
		} else {
			next.add(key);
		}
		this.collapsedArtists.set(next);
	}

	albumCollapseKey(artistKey: string, albumKey: string): string {
		return `${artistKey}:${albumKey}`;
	}

	toggleAlbum(key: string): void {
		const next = new Set(this.collapsedAlbums());
		if (next.has(key)) {
			next.delete(key);
		} else {
			next.add(key);
		}
		this.collapsedAlbums.set(next);
	}

	playTrack(track: Track): void {
		this.queueingTrackId.set(track.videoId);
		this.queueError.set('');
		this.service.setCurrent(track.videoId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
			next: () => {
				this.queueingTrackId.set(null);
				this.refresh.update((value) => value + 1);
			},
			error: () => {
				this.queueingTrackId.set(null);
				this.queueError.set(this.i18n.t('musicPage.playError'));
			},
		});
	}

	onSeekInput(event: Event): void {
		const target = event.target;
		if (target instanceof HTMLInputElement) this.seekPosition.set(Number(target.value));
	}

	commitPlaybackSeek(): void {
		const position = this.seekPosition();
		if (position === null) return;
		this.controlPlayback('seek', position);
	}

	formatPlaybackTime(seconds: number): string {
		const safe = Math.max(0, Math.floor(seconds));
		return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
	}

	controlPlayback(action: MusicControlAction, positionSeconds?: number): void {
		if (this.playbackCommandBusy()) return;
		this.playbackCommandBusy.set(true);
		this.playbackError.set('');
		this.service.control(action, positionSeconds).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
			next: () => {
				this.playbackCommandBusy.set(false);
				if (action === 'seek') this.seekPosition.set(null);
				this.refresh.update((value) => value + 1);
			},
			error: () => {
				this.playbackCommandBusy.set(false);
				this.playbackError.set(this.i18n.t('musicPage.controlError'));
			},
		});
	}

	playStreamerTrack(track: Track, index: number): void {
		this.queueingTrackId.set(track.videoId);
		this.queueError.set('');
		this.service
			.setStreamerPlaylistIndex(index)
			.pipe(
				switchMap(() => this.service.setCurrent(track.videoId)),
				takeUntilDestroyed(this.destroyRef),
			)
			.subscribe({
				next: () => {
					this.queueingTrackId.set(null);
					this.refresh.update((value) => value + 1);
				},
				error: () => {
					this.queueingTrackId.set(null);
					this.queueError.set(this.i18n.t('musicPage.queueError'));
				},
			});
	}

	selectTab(tab: MusicTab): void {
		this.tab.set(tab);
		this.stickySearchOpen.set(false);
	}

	toggleStickySearch(): void {
		const open = !this.stickySearchOpen();
		this.stickySearchOpen.set(open);
		if (open) {
			requestAnimationFrame(() =>
				document.querySelector<HTMLInputElement>('.music-sticky-search input')?.focus(),
			);
		}
	}

	scrollToTrackEntry(): void {
		const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
		document.querySelector<HTMLElement>('.music-add-track')?.scrollIntoView({ behavior, block: 'center' });
	}

	onTrackDragOver(event: DragEvent): void {
		event.preventDefault();
		this.trackDropActive.set(true);
	}

	onTrackDragLeave(): void {
		this.trackDropActive.set(false);
	}

	onTrackDrop(event: DragEvent): void {
		event.preventDefault();
		this.trackDropActive.set(false);
		const url = extractDroppedUrl(event.dataTransfer);
		if (url) this.link.set(url);
	}

	readonly data = toSignal(
		merge(timer(0, 7000), toObservable(this.refresh)).pipe(
			switchMap(() => this.service.list().pipe(catchError(() => of(EMPTY)))),
		),
		{ initialValue: EMPTY },
	);

	async exportCsv(): Promise<void> {
		const text = await firstValueFrom(this.service.exportCsv().pipe(catchError(() => of(''))));

		if (text) {
			await saveTextFile('streamhata-music.csv', text, 'text/csv');
		}
	}

	get statsLine(): string {
		const tracks = this.data().tracks;
		const totalDuration = tracks.reduce((sum, track) => sum + track.durationSeconds, 0);
		const duration = this.formatDuration(totalDuration);

		return this.i18n.t('musicPage.statsLine', {
			tracks: tracks.length,
			duration,
			artists: countUniqueArtists(tracks),
		});
	}

	addTrack(): void {
		const url = this.link().trim();

		if (!url || this.adding()) {
			return;
		}

		this.adding.set(true);
		this.error.set(null);

		this.service.add(url, 'panel').subscribe({
			next: () => {
				this.link.set('');
				this.adding.set(false);
				this.refresh.update((value) => value + 1);
			},
			error: (response: HttpErrorResponse) => {
				this.adding.set(false);
				this.error.set(
					typeof response.error?.error === 'string'
						? response.error.error
						: this.i18n.t('musicPage.trackError'),
				);
			},
		});
	}

	importPlaylist(): void {
		const url = this.playlistLink().trim();
		if (!url || this.adding()) return;
		this.adding.set(true);
		this.error.set(null);
		this.service.importStreamerPlaylist(url).subscribe({
			next: () => {
				this.playlistLink.set('');
				this.adding.set(false);
				this.refresh.update((value) => value + 1);
			},
			error: (response: HttpErrorResponse) => {
				this.adding.set(false);
				this.error.set(typeof response.error?.error === 'string' ? response.error.error : this.i18n.t('musicPage.playlistImportError'));
			},
		});
	}

	addStreamerTrack(): void {
		const url = this.streamerTrackLink().trim();
		if (!url || this.adding()) return;
		this.adding.set(true);
		this.error.set(null);
		this.service.addStreamerTrack(url).subscribe({
			next: () => {
				this.streamerTrackLink.set('');
				this.adding.set(false);
				this.refresh.update((value) => value + 1);
			},
			error: (response: HttpErrorResponse) => {
				this.adding.set(false);
				this.error.set(typeof response.error?.error === 'string' ? response.error.error : this.i18n.t('musicPage.streamerTrackError'));
			},
		});
	}

	queueNextStreamerTrack(): void {
		const tracks = this.streamerTracks();
		if (!tracks.length) return;
		const currentIndex = this.data().streamerPlaylist?.currentIndex ?? 0;
		this.queueStreamerTrack(tracks[(currentIndex + 1) % tracks.length]);
	}

	queueStreamerTrack(track: Track): void {
		if (this.queueingTrackId()) return;
		this.queueingTrackId.set(track.videoId);
		this.queueError.set('');
		this.service.add(track.url, 'streamer-next').pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
			next: () => {
				this.queueingTrackId.set(null);
				this.refresh.update((value) => value + 1);
			},
			error: () => {
				this.queueingTrackId.set(null);
				this.queueError.set(this.i18n.t('musicPage.queueError'));
			},
		});
	}

	removeStreamerTrack(videoId: string): void {
		this.service.removeStreamerTrack(videoId).subscribe({ next: () => this.refresh.update((value) => value + 1) });
	}

	isFavorite(videoId: string): boolean {
		return this.favoriteTracks().some((track) => track.videoId === videoId);
	}

	toggleFavorite(videoId: string): void {
		this.service.setFavorite(videoId, !this.isFavorite(videoId)).subscribe({
			next: () => this.refresh.update((value) => value + 1),
			error: () => this.error.set(this.i18n.t('musicPage.favoriteError')),
		});
	}

	sendToTelegram(): void {
		this.service.exportToTelegram().subscribe({
			next: () => {
				this.telegramSent.set(true);

				timer(1500)
					.pipe(takeUntilDestroyed(this.destroyRef))
					.subscribe(() => this.telegramSent.set(false));
			},
			error: (response: HttpErrorResponse) => {
				this.error.set(
					typeof response.error?.error === 'string'
						? response.error.error
						: this.i18n.t('musicPage.telegramError'),
				);
			},
		});
	}

	remove(videoId: string): void {
		this.service.remove(videoId).subscribe({
			next: () => this.refresh.update((value) => value + 1),
		});
	}

	formatDuration(seconds: number): string {
		if (!seconds) {
			return '—';
		}

		const hours = Math.floor(seconds / 3600);
		const minutes = Math.floor((seconds % 3600) / 60);
		const rest = seconds % 60;

		if (hours > 0) {
			return `${hours}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
		}

		return `${minutes}:${String(rest).padStart(2, '0')}`;
	}

	formatDate(value: string): string {
		const date = new Date(value);

		return Number.isNaN(date.getTime())
			? '—'
			: date.toLocaleDateString(this.i18n.language() === 'en' ? 'en-US' : 'ru-RU', {
				day: 'numeric',
				month: 'short',
			});
	}
}
