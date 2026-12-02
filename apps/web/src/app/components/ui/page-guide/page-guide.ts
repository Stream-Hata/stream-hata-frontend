import { Component, computed, effect, input, signal } from '@angular/core';
import { TranslatePipe } from '@shared/pipes/translate.pipe';
import { TuiButton, TuiIcon } from '@taiga-ui/core';
import { FeatureStatusNotice } from '../feature-status-notice';
import { UnstableBadge } from '../unstable-badge/unstable-badge';

const STORAGE_KEY = 'streamhata.page-guide.hidden.v1';

const GUIDE_HINTS: Record<string, string> = {
	'/app/chat': 'pageGuide.chat',
	'/app/music': 'pageGuide.music',
	'/app/widgets': 'pageGuide.widgets',
	'/app/wheel': 'pageGuide.wheel',
	'/app/roulette': 'pageGuide.roulette',
	'/app/telegram': 'pageGuide.telegram',
	'/app/moderation': 'pageGuide.moderation',
	'/app/points': 'pageGuide.points',
	'/app/profile': 'pageGuide.profile',
};

function readHiddenRoutes(): string[] {
	try {
		const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
		return Array.isArray(stored) ? stored.filter((route): route is string => typeof route === 'string') : [];
	} catch {
		return [];
	}
}

@Component({
	imports: [TuiButton, TuiIcon, TranslatePipe, FeatureStatusNotice, UnstableBadge],
	selector: 'app-page-guide',
	styleUrl: './page-guide.scss',
	templateUrl: './page-guide.html',
})
export class PageGuide {
	readonly route = input('');
	readonly pageTitle = input('');
	readonly open = signal(false);
	readonly hintKey = computed(() => {
		const path = this.route().split('?')[0].replace(/\/$/, '');
		const exact = GUIDE_HINTS[path];
		if (exact) return exact;
		const prefix = Object.keys(GUIDE_HINTS).find((key) => path.startsWith(`${key}/`));
		return prefix ? GUIDE_HINTS[prefix] : 'pageGuide.generic';
	});

	private currentRoute = '';

	constructor() {
		effect(() => {
			const route = this.route().split('?')[0].replace(/\/$/, '');
			if (!route || route === this.currentRoute) return;
			this.currentRoute = route;
			this.open.set(!readHiddenRoutes().includes(route));
		});
	}

	dismiss(): void {
		const route = this.route().split('?')[0].replace(/\/$/, '');
		const hidden = new Set(readHiddenRoutes());
		hidden.add(route);
		try {
			localStorage.setItem(STORAGE_KEY, JSON.stringify([...hidden]));
		} catch {
			// The guide remains dismissible for this route when storage is unavailable.
		}
		this.open.set(false);
	}

	reopen(): void {
		const route = this.route().split('?')[0].replace(/\/$/, '');
		const hidden = readHiddenRoutes().filter((item) => item !== route);
		try {
			localStorage.setItem(STORAGE_KEY, JSON.stringify(hidden));
		} catch {
			// Reopening still works for the current route.
		}
		this.open.set(true);
	}
}
