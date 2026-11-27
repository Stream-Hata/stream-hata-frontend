import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';

export interface StreamerSite {
	slug: string;
	title: string;
	description: string;
	content: string;
	published: boolean;
	schedule: StreamerSchedule;
	design: StreamerSiteDesign;
	ownerLogin: string;
	ownerName: string;
	avatarUrl: string;
	updatedAt: string;
}

export interface StreamerSchedule {
	enabled: boolean;
	daysOfWeek: number[];
	startTime: string;
	reminderMinutes: number;
}

export interface StreamerSiteDesign {
	preset: 'midnight' | 'neon' | 'paper' | 'custom';
	accentColor: string;
	backgroundColor: string;
	backgroundImage: string;
	themeSwitcher: boolean;
}

export type StreamerSiteInput = Pick<StreamerSite, 'slug' | 'title' | 'description' | 'content' | 'published' | 'schedule' | 'design'>;

@Injectable({ providedIn: 'root' })
export class StreamerSiteService {
	private readonly http = inject(HttpClient);

	current() {
		return this.http.get<StreamerSite>('rgg-sync/site');
	}

	public(slug: string, preview = false) {
		return this.http.get<StreamerSite>(`rgg-sync/site/${encodeURIComponent(slug)}`, {
			params: preview ? { preview: '1' } : {},
		});
	}

	save(input: StreamerSiteInput) {
		return this.http.put<StreamerSite>('rgg-sync/site', input);
	}

	upload(file: File) {
		const form = new FormData();
		form.append('file', file);
		return this.http.post<{ url: string }>('rgg-sync/site/upload', form);
	}
}
