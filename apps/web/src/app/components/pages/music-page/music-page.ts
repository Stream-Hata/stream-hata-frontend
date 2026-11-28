import type { HttpErrorResponse } from '@angular/common/http';
import type { MusicListResponse } from '@shared/types/music';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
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
import { TuiButton, TuiIcon, TuiInput, TuiTextfield } from '@taiga-ui/core';
import { catchError, firstValueFrom, merge, of, switchMap, timer } from 'rxjs';
import { FeatureStatusNotice } from '../../ui/feature-status-notice';
import { UnstableBadge } from '../../ui/unstable-badge/unstable-badge';

const EMPTY: MusicListResponse = {
	tracks: [],
	stats: { totalTracks: 0, totalDurationSeconds: 0, uniqueAuthors: 0 },
	enabled: true,
};

@Component({
	imports: [
		TuiButton,
		TuiIcon,
		TuiInput,
		TuiTable,
		TuiTableTbody,
		TuiTableTd,
		TuiTableTh,
		TuiTableThead,
		TuiTextfield,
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
	private readonly i18n = inject(I18nService);
	private readonly destroyRef = inject(DestroyRef);
	private readonly refresh = signal(0);

	readonly link = signal('');
	readonly playlistLink = signal('');
	readonly streamerTrackLink = signal('');
	readonly filter = signal('');
	readonly adding = signal(false);
	readonly error = signal<string | null>(null);
	readonly telegramSent = signal(false);

	readonly tracks = computed(() => {
		const today = new Date().toLocaleDateString('en-CA');

		const filter = this.filter().trim().toLocaleLowerCase('ru-RU');
		return this.data().tracks.filter((track) => {
			const addedToday = new Date(track.lastAddedAt).toLocaleDateString('en-CA') === today;
			const matches = !filter || [track.title, track.author, track.album, track.videoId]
				.some((value) => value.toLocaleLowerCase('ru-RU').includes(filter));
			return addedToday && matches;
		});
	});

	readonly streamerTracks = computed(() => this.data().streamerPlaylist?.tracks ?? []);
	readonly favoriteTracks = computed(() => this.data().favorites ?? []);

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
		const stats = this.data().stats;
		const duration = this.formatDuration(stats.totalDurationSeconds);

		return this.i18n.t('musicPage.statsLine', {
			tracks: stats.totalTracks,
			duration,
			artists: stats.uniqueAuthors,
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
