import type { MusicListResponse, StreamerPlaylist, Track } from '@shared/types/music';
import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';

export interface AudioSearchSource {
	url: string;
	title: string;
	author: string;
	durationSeconds: number;
}

export type MusicControlAction = 'toggle' | 'next' | 'rewind' | 'undo-rewind' | 'seek';

export interface MusicPlaybackCommand {
	revision: number;
	action: MusicControlAction;
	positionSeconds?: number;
}

export interface MusicPlaybackPosition {
	videoId: string;
	positionSeconds: number;
	durationSeconds: number;
	paused: boolean;
	updatedAt: string;
}

@Injectable({ providedIn: 'root' })
export class MusicService {
	private readonly http = inject(HttpClient);

	list() {
		return this.http.get<MusicListResponse>('rgg-sync/music');
	}

	add(url: string, addedBy = 'panel') {
		return this.http.post<Track>('rgg-sync/music', { url, addedBy });
	}

	importStreamerPlaylist(url: string) {
		return this.http.post<StreamerPlaylist>('rgg-sync/music/streamer-playlist', { url });
	}

	addStreamerTrack(url: string) {
		return this.http.post<StreamerPlaylist>('rgg-sync/music/streamer-playlist/track', { url });
	}

	removeStreamerTrack(videoId: string) {
		return this.http.delete<void>(`rgg-sync/music/streamer-playlist/${encodeURIComponent(videoId)}`);
	}

	setFavorite(videoId: string, favorite: boolean) {
		const path = `rgg-sync/music/favorites/${encodeURIComponent(videoId)}`;
		return favorite
			? this.http.post<void>('rgg-sync/music/favorites', { videoId })
			: this.http.delete<void>(path);
	}

	remove(videoId: string) {
		return this.http.delete<void>(`rgg-sync/music/${videoId}`);
	}

	searchAudio(title: string, author: string, exclude: string) {
		return this.http.get<{ sources: AudioSearchSource[] }>('rgg-sync/music/search-audio', {
			params: { title, author, exclude },
		});
	}

	current(afterRevision?: number) {
		return this.http.get<{
			track: Track | null;
			commandRevision: number;
			commandAction: MusicControlAction | '';
			commands: MusicPlaybackCommand[];
			playbackPosition: MusicPlaybackPosition;
		}>('rgg-sync/music/current', {
			params: afterRevision === undefined ? {} : { after: afterRevision },
		});
	}

	control(action: MusicControlAction, positionSeconds?: number) {
		return this.http.post<{ ok: boolean; commandRevision: number }>('rgg-sync/music/control', { action, positionSeconds });
	}

	reportProgress(position: { videoId: string; positionSeconds: number; durationSeconds: number; paused: boolean }) {
		return this.http.post<{ ok: boolean }>('rgg-sync/music/progress', position);
	}

	setCurrent(videoId: string | null) {
		return this.http.post<{ ok: boolean }>('rgg-sync/music/current', { videoId: videoId ?? '' });
	}

	replaceSource(videoId: string, url: string) {
		return this.http.post<{ ok: boolean }>('rgg-sync/music/source', { videoId, url });
	}

	setStreamerPlaylistIndex(index: number) {
		return this.http.post<{ ok: boolean; index: number }>('rgg-sync/music/streamer-playlist/index', { index });
	}

	exportToTelegram() {
		return this.http.post<{ ok: boolean; chunks: number; tracks: number }>(
			'rgg-sync/music/telegram',
			{},
		);
	}

	exportUrl(): string {
		return 'rgg-sync/music/export';
	}

	exportCsv() {
		return this.http.get('rgg-sync/music/export', { responseType: 'text' });
	}
}
