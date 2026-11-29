import type { ElementRef } from '@angular/core';
import type { TranslationKey } from '@api/i18n.service';
import type { FaqImage } from './faq.data';
import {
	Component,
	computed,
	DestroyRef,
	HostListener,
	inject,
	signal,
	viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { I18nService } from '@api/i18n.service';
import { VoiceSearchService } from '@api/voice-search.service';
import { TranslatePipe } from '@shared/pipes/translate.pipe';
import { TuiButton, TuiIcon, TuiInput, TuiLink, TuiTextfield } from '@taiga-ui/core';
import { FeatureStatusNotice } from '../../ui/feature-status-notice';
import { Logo } from '../../ui/logo/logo';
import { UnstableBadge } from '../../ui/unstable-badge/unstable-badge';
import { FAQ_CATEGORIES, FAQ_ITEMS } from './faq.data';

@Component({
	imports: [
		RouterLink,
		TuiButton,
		TuiIcon,
		TuiInput,
		TuiLink,
		TuiTextfield,
		Logo,
		TranslatePipe,
		UnstableBadge,
		FeatureStatusNotice,
	],
	selector: 'app-faq-page',
	styleUrl: './faq-page.scss',
	templateUrl: './faq-page.html',
})
export default class FaqPage {
	readonly i18n = inject(I18nService);
	readonly categories = computed(() =>
		FAQ_CATEGORIES.map((category) => ({
			...category,
			title: this.i18n.t(`faq.category.${category.id}` as TranslationKey),
		})),
	);

	readonly items = FAQ_ITEMS;
	readonly categoryImages: Record<string, FaqImage> = {
		start: {
			src: '/help/dashboard.webp',
			alt: this.i18n.t('faq.image.dashboard.alt'),
			caption: this.i18n.t('faq.image.dashboard.caption'),
		},
		features: {
			src: '/help/widgets.webp',
			alt: this.i18n.t('faq.image.widgets.alt'),
			caption: this.i18n.t('faq.image.widgets.caption'),
		},
		twitch: {
			src: '/help/login.webp',
			alt: this.i18n.t('faq.image.login.alt'),
			caption: this.i18n.t('faq.image.login.caption'),
		},
		auth: {
			src: '/help/login.webp',
			alt: this.i18n.t('faq.image.login.alt'),
			caption: this.i18n.t('faq.image.auth.caption'),
		},
		desktop: {
			src: '/help/landing.webp',
			alt: this.i18n.t('faq.image.landing.alt'),
			caption: this.i18n.t('faq.image.landing.caption'),
		},
		games: {
			src: '/help/games.webp',
			alt: this.i18n.t('faq.image.games.alt'),
			caption: this.i18n.t('faq.image.games.caption'),
		},
		hotbar: {
			src: '/help/hotbar.webp',
			alt: this.i18n.t('faq.image.hotbar.alt'),
			caption: this.i18n.t('faq.image.hotbar.caption'),
		},
		roulette: {
			src: '/help/roulette.webp',
			alt: this.i18n.t('faq.image.roulette.alt'),
			caption: this.i18n.t('faq.image.roulette.caption'),
		},
		points: {
			src: '/help/points.webp',
			alt: this.i18n.t('faq.image.points.alt'),
			caption: this.i18n.t('faq.image.points.caption'),
		},
		chat: {
			src: '/help/jury.webp',
			alt: this.i18n.t('faq.image.jury.alt'),
			caption: this.i18n.t('faq.image.jury.caption'),
		},
		widgets: {
			src: '/help/widgets.webp',
			alt: this.i18n.t('faq.image.widgetsPage.alt'),
			caption: this.i18n.t('faq.image.widgetsPage.caption'),
		},
		music: {
			src: '/help/music.webp',
			alt: this.i18n.t('faq.image.music.alt'),
			caption: this.i18n.t('faq.image.music.caption'),
		},
		donations: {
			src: '/help/donations.webp',
			alt: this.i18n.t('faq.image.donations.alt'),
			caption: this.i18n.t('faq.image.donations.caption'),
		},
		steam: {
			src: '/help/profile.webp',
			alt: this.i18n.t('faq.image.profile.alt'),
			caption: this.i18n.t('faq.image.profile.caption'),
		},
		profile: {
			src: '/help/profile.webp',
			alt: this.i18n.t('faq.image.userProfile.alt'),
			caption: this.i18n.t('faq.image.userProfile.caption'),
		},
		problems: {
			src: '/help/settings.webp',
			alt: this.i18n.t('faq.image.settings.alt'),
			caption: this.i18n.t('faq.image.settings.caption'),
		},
		privacy: {
			src: '/help/login.webp',
			alt: this.i18n.t('faq.image.privacy.alt'),
			caption: this.i18n.t('faq.image.privacy.caption'),
		},
	};

	private readonly voice = inject(VoiceSearchService);
	readonly query = signal('');
	readonly voiceError = signal('');
	private readonly route = inject(ActivatedRoute);
	private readonly destroyRef = inject(DestroyRef);
	readonly category = signal('all');
	readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');

	readonly filtered = computed(() => {
		const query = normalize(this.query());
		const category = this.category();

		return this.items.filter((item) => {
			if (category !== 'all' && item.category !== category) {
				return false;
			}

			if (!query) {
				return true;
			}

			const haystack = normalize(
				[item.question, item.keywords ?? '', ...item.paragraphs, ...(item.steps ?? [])].join(' '),
			);

			return haystack.includes(query);
		});
	});

	readonly categoryCounts = computed(() => {
		const counts = new Map<string, number>();

		for (const item of this.items) {
			counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
		}

		return counts;
	});

	constructor() {
		this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
			const query = params.get('q');
			const category = params.get('category');

			if (query) {
				this.query.set(query);
			}
			if (category) {
				this.category.set(category);
			}
		});
	}

	@HostListener('document:keydown', ['$event'])
	onKeydown(event: KeyboardEvent): void {
		const hotkey =
			(event.ctrlKey && event.key.toLowerCase() === 'f') ||
			(event.altKey && event.key.toLowerCase() === 'k');

		if (!hotkey) {
			return;
		}

		event.preventDefault();
		this.searchInput()?.nativeElement.focus();
	}

	startVoice(event: MouseEvent): void {
		event.preventDefault();
		this.voiceError.set('');
		this.voice.start().subscribe({
			next: (text) => {
				this.query.set(text);
				if (normalize(text).includes('десктоп') || normalize(text).includes('приложен')) {
					this.category.set('desktop');
				}
			},
			error: (error) => this.voiceError.set(error instanceof Error ? error.message : String(error)),
		});
	}

	setCategory(id: string): void {
		this.category.set(id);
	}

	openQuestion(id: string): void {
		const element = document.getElementById(`faq-${id}`) as HTMLDetailsElement | null;

		if (element) {
			element.open = true;
			element.scrollIntoView({ behavior: 'smooth', block: 'start' });
		}
	}

	categoryTitle(id: string): string {
		return this.categories().find((category) => category.id === id)?.title ?? '';
	}
}

function normalize(value: string): string {
	return value.trim().toLowerCase().replaceAll('ё', 'е');
}
