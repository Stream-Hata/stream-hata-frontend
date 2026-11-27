import type { StreamerSite, StreamerSiteDesign } from '@api/streamer-site.service';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { I18nService } from '@api/i18n.service';
import { StreamerSiteService } from '@api/streamer-site.service';
import { TuiButton, TuiIcon } from '@taiga-ui/core';
import { catchError, of } from 'rxjs';

@Component({
	imports: [RouterLink, TuiButton, TuiIcon],
	selector: 'app-streamer-site-page',
	styleUrl: './streamer-site-page.scss',
	templateUrl: './streamer-site-page.html',
})
export default class StreamerSitePage {
	readonly site = signal<StreamerSite | null>(null);
	readonly loading = signal(true);
	readonly missing = signal(false);
	readonly activePreset = signal<StreamerSiteDesign['preset']>('midnight');
	private readonly sites = inject(StreamerSiteService);
	readonly i18n = inject(I18nService);
	private readonly route = inject(ActivatedRoute);

	get preview(): boolean {
		return this.route.snapshot.queryParamMap.get('preview') === '1';
	}

	private readonly destroyRef = inject(DestroyRef);

	constructor() {
		const slug = this.route.snapshot.paramMap.get('slug') ?? '';
		this.sites
			.public(slug, this.preview)
			.pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroyRef))
			.subscribe((site) => {
				this.site.set(site);
				this.missing.set(!site);
				this.loading.set(false);
				if (site) {
					this.activePreset.set(site.design?.preset ?? 'midnight');
					document.title = `${site.title} · StreamHata`;
				}
			});
	}

	activeAccent(): string {
		const design = this.site()?.design;
		const preset = this.activePreset();
		if (preset === 'neon') return '#22e0ff';
		if (preset === 'paper') return '#7c3aed';
		return preset === 'custom' ? design?.accentColor ?? '#9147ff' : '#9147ff';
	}

	activeBackground(): string {
		const design = this.site()?.design;
		const preset = this.activePreset();
		if (preset === 'neon') return '#090b17';
		if (preset === 'paper') return '#f7f3fb';
		return preset === 'custom' ? design?.backgroundColor ?? '#120d1c' : '#120d1c';
	}

	activeForeground(): string {
		return this.activePreset() === 'paper' ? '#201828' : '#ffffff';
	}

	backgroundImage(): string {
		const url = this.site()?.design?.backgroundImage;
		return url ? `url("${url}")` : 'none';
	}

	cycleTheme(): void {
		const presets: StreamerSiteDesign['preset'][] = ['midnight', 'neon', 'paper'];
		const current = presets.indexOf(this.activePreset());
		this.activePreset.set(presets[(current + 1) % presets.length]);
	}

	renderedContent(): string {
		const site = this.site();
		if (!site) return '';
		const schedule = site.schedule;
		const labels: Record<number, string> = {
			0: this.i18n.t('siteBuilder.daySun'),
			1: this.i18n.t('siteBuilder.dayMon'),
			2: this.i18n.t('siteBuilder.dayTue'),
			3: this.i18n.t('siteBuilder.dayWed'),
			4: this.i18n.t('siteBuilder.dayThu'),
			5: this.i18n.t('siteBuilder.dayFri'),
			6: this.i18n.t('siteBuilder.daySat'),
		};
		const days = (schedule?.daysOfWeek ?? [])
			.filter((day) => day >= 0 && day <= 6)
			.map((day) => `${labels[day]} · ${schedule?.startTime ?? '18:00'}`);
		const heading = this.i18n.t('siteBuilder.schedule');
		const block = days.length
			? `<strong>${heading}</strong><br>${days.join('<br>')}`
			: `<strong>${heading}</strong><br>${this.i18n.t('siteBuilder.scheduleMissing')}`;
		return site.content.replaceAll('[[STREAMHATA_SCHEDULE_BLOCK]]', block);
	}
}
