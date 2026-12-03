import type { ParamMap } from '@angular/router';
import type { Game, GameListResponse, GameTier } from '@shared/types/game';
import { Component, computed, DestroyRef, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { GamesCatalogService } from '@api/games-catalog.service';
import { I18nService } from '@api/i18n.service';
import { PlatformCatalogService } from '@api/platform-catalog.service';
import { RoleService } from '@api/role.service';
import { DOWNLOAD_URL } from '@shared/config';
import { openDesktopAppOrDownload } from '@shared/helpers/open-desktop-app';
import { imageUrl } from '@shared/helpers/proxy-image';
import { TranslatePipe } from '@shared/pipes/translate.pipe';
import { TuiDropdownSheet } from '@taiga-ui/addon-mobile';
import {
	TuiButton,
	TuiDropdown,
	TuiIcon,
	TuiInput,
	tuiItemsHandlersProvider,
	TuiSelectLike,
	TuiTextfield,
} from '@taiga-ui/core';
import {
	TuiBadge,
	TuiChevron,
	TuiDataListWrapper,
	TuiInputNumber,
	TuiSegmented,
	TuiSelect,
	TuiSwitch,
} from '@taiga-ui/kit';
import { catchError, debounceTime, of, timer } from 'rxjs';

const EMPTY_RESPONSE: GameListResponse = {
	items: [],
	total: 0,
	page: 1,
	pageSize: 24,
	facets: { platforms: [], tiers: [], ages: [] },
};

const TIER_LABELS: Record<GameTier, string> = {
	none: '',
	gold: 'Gold',
	diamond: 'Diamond',
	platinum: 'Platinum',
};

@Component({
	imports: [
		ReactiveFormsModule,
		RouterLink,
		TuiBadge,
		TuiButton,
		TuiChevron,
		TuiDataListWrapper,
		TuiDropdown,
		TuiDropdownSheet,
		TuiIcon,
		TuiInput,
		TuiInputNumber,
		TuiSegmented,
		TuiSelect,
		TuiSelectLike,
		TuiSwitch,
		TuiTextfield,
		TranslatePipe,
	],
	providers: [
		tuiItemsHandlersProvider({
			stringify: signal(
				(value: string) =>
					({
						rawg: 'RAWG',
						igdb: 'IGDB',
					})[value] ?? value,
			),
		}),
	],
	selector: 'app-games-page',
	styleUrl: './games-page.scss',
	templateUrl: './games-page.html',
})
export default class GamesPage {
	private readonly catalog = inject(GamesCatalogService);
	private readonly roles = inject(RoleService);
	readonly i18n = inject(I18nService);
	readonly downloadUrl = DOWNLOAD_URL;
	private autoImportStarted = false;
	private readonly destroyRef = inject(DestroyRef);
	private readonly route = inject(ActivatedRoute);
	private readonly router = inject(Router);
	readonly publicCatalog = !this.route.snapshot.pathFromRoot.some(
		(route) => route.routeConfig?.path === 'app',
	);

	readonly canImport = computed(() => !this.publicCatalog && this.roles.isAdmin());

	gameLink(slug: string): string[] {
		return this.publicCatalog ? ['/games', slug] : ['/app/games', slug];
	}

	openDesktopApp(event: MouseEvent): void {
		event.preventDefault();
		openDesktopAppOrDownload(DOWNLOAD_URL);
	}

	importOrderLabel(): string {
		const values = this.importOrderValues();
		const index = ['rating', 'new', 'popular'].indexOf(this.importOrderControl.value);

		return values[index] ?? values[0];
	}

	setImportOrder(label: string): void {
		const index = this.importOrderValues().indexOf(label);
		this.importOrderControl.setValue(['rating', 'new', 'popular'][Math.max(0, index)]);
	}

	platformLabel(): string {
		const value = this.form.controls.platform.value;

		return value === 'all'
			? this.i18n.t('games.allPlatforms')
			: (this.platformCatalog.platforms().find((platform) => platform.code === value)?.name ?? value);
	}

	setPlatform(label: string): void {
		const allLabel = this.i18n.t('games.allPlatforms');
		const platform = this.platformCatalog.platforms().find((item) => item.name === label);
		this.form.controls.platform.setValue(label === allLabel ? 'all' : (platform?.code ?? label));
	}

	tierFilterLabel(): string {
		const value = this.form.controls.tier.value;

		return value === 'all' ? this.i18n.t('games.allTiers') : value[0].toUpperCase() + value.slice(1);
	}

	setTier(label: string): void {
		const index = this.tierSelectValues().indexOf(label);
		this.form.controls.tier.setValue(['all', 'gold', 'diamond', 'platinum'][Math.max(0, index)]);
	}

	ageFilterLabel(): string {
		const labels: Record<string, string> = {
			all: this.i18n.t('games.anyAge'),
			classic: this.i18n.t('games.ageClassic'),
			retro: this.i18n.t('games.ageRetro'),
			modern: this.i18n.t('games.ageModern'),
			new: this.i18n.t('games.ageNew'),
		};

		return labels[this.form.controls.age.value] ?? labels['all'];
	}

	setAge(label: string): void {
		const index = this.ageSelectValues().indexOf(label);
		this.form.controls.age.setValue(['all', 'classic', 'retro', 'modern', 'new'][Math.max(0, index)]);
	}

	emulatorFilterLabel(): string {
		const labels: Record<string, string> = {
			all: this.i18n.t('games.anyEmulator'),
			required: this.i18n.t('games.onlyWithEmulator'),
			none: this.i18n.t('games.withoutEmulator'),
		};

		return labels[this.form.controls.emulator.value] ?? labels['all'];
	}

	setEmulator(label: string): void {
		const index = this.emulatorSelectValues().indexOf(label);
		this.form.controls.emulator.setValue(['all', 'required', 'none'][Math.max(0, index)]);
	}

	readonly pageSize = 24;
	protected readonly imageUrl = imageUrl;
	readonly page = signal(1);
	readonly pageControl = new FormControl<number | null>(null, { nonNullable: true });
	readonly pageMode = signal<'buttons' | 'input'>('buttons');

	setPageMode(index: number): void {
		this.pageMode.set(index === 0 ? 'buttons' : 'input');
	}

	readonly loading = signal(true);
	readonly importing = signal(false);
	readonly importOpen = signal(false);
	readonly importResult = signal('');
	readonly importSources = ['RAWG', 'IGDB', 'Steam'];
	readonly importSourceControl = new FormControl('RAWG', { nonNullable: true });
	readonly importQueryControl = new FormControl('', { nonNullable: true });
	readonly importSearching = signal(false);
	readonly importSearchText = signal('');
	readonly importLimitControl = new FormControl(20000, { nonNullable: true });
	readonly importMinRatingControl = new FormControl(0, { nonNullable: true });
	readonly importOrderControl = new FormControl('rating', { nonNullable: true });
	readonly importYearFromControl = new FormControl(0, { nonNullable: true });
	readonly importYearToControl = new FormControl(0, { nonNullable: true });
	readonly importOrderValues = computed(() => [
		this.i18n.t('games.sortRating'),
		this.i18n.t('games.sortNew'),
		this.i18n.t('games.sortPopular'),
	]);

	readonly importOnlyMissingControl = new FormControl(true, { nonNullable: true });
	readonly response = signal<GameListResponse>(EMPTY_RESPONSE);
	readonly mobileFiltersOpen = signal(false);
	private readonly platformCatalog = inject(PlatformCatalogService);
	readonly form = new FormGroup({
		q: new FormControl('', { nonNullable: true }),
		platform: new FormControl('all', { nonNullable: true }),
		tier: new FormControl('all', { nonNullable: true }),
		age: new FormControl('all', { nonNullable: true }),
		emulator: new FormControl('all', { nonNullable: true }),
		verified: new FormControl(false, { nonNullable: true }),
		yearFrom: new FormControl<number | null>(null),
		yearTo: new FormControl<number | null>(null),
	});

	readonly totalPages = computed(() =>
		Math.max(1, Math.ceil(this.response().total / this.pageSize)),
	);

	readonly pageList = computed(() => {
		const total = this.totalPages();
		const current = this.page();
		const pages = new Set<number>([1, total]);

		for (let page = Math.max(1, current - 4); page <= Math.min(total, current + 4); page++) {
			pages.add(page);
		}

		return [...pages].filter((page) => page >= 1 && page <= total).sort((a, b) => a - b);
	});

	readonly tierValues: GameTier[] = ['gold', 'diamond', 'platinum'];
	readonly tierSelectValues = computed(() => [
		this.i18n.t('games.allTiers'),
		'Gold',
		'Diamond',
		'Platinum',
	]);

	readonly platformValues = computed(() => [
		this.i18n.t('games.allPlatforms'),
		...this.platformCatalog.platforms().map((platform) => platform.name),
	]);

	readonly ageSelectValues = computed(() => [
		this.i18n.t('games.anyAge'),
		this.i18n.t('games.ageClassic'),
		this.i18n.t('games.ageRetro'),
		this.i18n.t('games.ageModern'),
		this.i18n.t('games.ageNew'),
	]);

	readonly emulatorSelectValues = computed(() => [
		this.i18n.t('games.anyEmulator'),
		this.i18n.t('games.onlyWithEmulator'),
		this.i18n.t('games.withoutEmulator'),
	]);

	constructor() {
		const preload = this.route.snapshot.data['games'] as GameListResponse | undefined;
		this.applyQueryParams(this.route.snapshot.queryParamMap);

		if (preload) {
			this.response.set(preload);
			this.page.set(preload.page || 1);
			this.pageControl.setValue(preload.page || 1, { emitEvent: false });
			this.loading.set(false);
		}

		this.route.data
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe((data) => {
				const resolved = data['games'] as GameListResponse | undefined;

				if (resolved) {
					this.response.set(resolved);
					this.page.set(resolved.page || 1);
					this.pageControl.setValue(resolved.page || 1, { emitEvent: false });
					this.loading.set(false);
				}
			});

		this.route.queryParamMap
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe((params) => {
				if (this.applyQueryParams(params)) {
					this.load();
				}
			});

		this.form.valueChanges
			.pipe(debounceTime(250), takeUntilDestroyed(this.destroyRef))
			.subscribe(() => {
				this.page.set(1);
				this.pageControl.setValue(1, { emitEvent: false });
				this.updateQueryParams(1, true);
				this.load();
			});

		if (!preload) {
			this.load();
		}

		timer(15000, 15000)
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe(() => this.load(true));

		effect(() => {
			if (this.canImport() && !this.autoImportStarted) {
				this.autoImportStarted = true;
				this.runAutoImport();
			}
		});
	}

	private applyQueryParams(params: ParamMap): boolean {
		const page = Math.max(1, Math.trunc(Number(params.get('page')) || 1));
		const rawPlatform = params.get('platform') ?? '';
		const platform =
			this.platformCatalog
				.platforms()
				.find((item) => item.code === rawPlatform || item.name === rawPlatform)
				?.code ?? rawPlatform;
		const tier = ['gold', 'diamond', 'platinum'].includes((params.get('tier') ?? '').toLowerCase())
			? (params.get('tier') ?? '').toLowerCase()
			: 'all';
		const age = ['classic', 'retro', 'modern', 'new'].includes((params.get('age') ?? '').toLowerCase())
			? (params.get('age') ?? '').toLowerCase()
			: 'all';
		const emulator =
			params.get('emulator') === 'true' || params.get('emulator') === '1'
				? 'required'
				: params.get('emulator') === 'false' || params.get('emulator') === '0'
					? 'none'
					: 'all';
		const yearFromValue = Number(params.get('yearFrom'));
		const yearToValue = Number(params.get('yearTo'));
		const next = {
			q: params.get('q') ?? '',
			platform: platform || 'all',
			tier,
			age,
			emulator,
			verified: params.get('verified') === 'true' || params.get('verified') === '1',
			yearFrom: Number.isFinite(yearFromValue) && yearFromValue > 0 ? yearFromValue : null,
			yearTo: Number.isFinite(yearToValue) && yearToValue > 0 ? yearToValue : null,
		};
		const current = this.form.getRawValue();
		const formChanged = Object.keys(next).some(
			(key) => current[key as keyof typeof current] !== next[key as keyof typeof next],
		);
		const pageChanged = page !== this.page();

		if (formChanged) {
			this.form.patchValue(next, { emitEvent: false });
		}
		if (pageChanged || this.pageControl.value !== page) {
			this.page.set(page);
			this.pageControl.setValue(page, { emitEvent: false });
		}

		return formChanged || pageChanged;
	}

	private updateQueryParams(page: number, replaceUrl = false): void {
		const value = this.form.getRawValue();
		const emulator =
			value.emulator === 'required'
				? 'true'
				: value.emulator === 'none'
					? 'false'
					: null;

		void this.router.navigate([], {
			relativeTo: this.route,
			queryParams: {
				q: value.q.trim() || null,
				platform: value.platform === 'all' ? null : value.platform,
				tier: value.tier === 'all' ? null : value.tier,
				age: value.age === 'all' ? null : value.age,
				emulator,
				verified: value.verified ? 'true' : null,
				yearFrom: value.yearFrom && value.yearFrom > 0 ? value.yearFrom : null,
				yearTo: value.yearTo && value.yearTo > 0 ? value.yearTo : null,
				page: page > 1 ? page : null,
			},
			queryParamsHandling: 'merge',
			replaceUrl,
		});
	}

	load(silent = false): void {
		if (!silent) {
			this.loading.set(true);
		}

		const value = this.form.getRawValue();

		this.catalog
			.list({
				q: value.q,
				platform: value.platform === 'all' ? '' : value.platform,
				tier: value.tier === 'all' ? '' : value.tier,
				age: value.age === 'all' ? '' : value.age,
				emulator:
					value.emulator === 'required'
						? true
						: value.emulator === 'none'
							? false
							: null,
				verified: value.verified || undefined,
				yearFrom: value.yearFrom ?? undefined,
				yearTo: value.yearTo ?? undefined,
				page: this.page(),
				pageSize: this.pageSize,
				sort: 'title',
				order: 'asc',
			})
			.pipe(
				catchError(() => of(EMPTY_RESPONSE)),
				takeUntilDestroyed(this.destroyRef),
			)
			.subscribe((response) => {
				this.response.set(response);
				this.loading.set(false);
			});
	}

	importCatalog(): void {
		if (this.importSourceControl.value === 'Steam') {
			const query = this.importQueryControl.value.trim();

			if (!query) {
				this.importResult.set(this.i18n.t('games.importSteamQueryRequired'));

				return;
			}

			this.importing.set(true);
			this.importResult.set('');
			this.catalog
				.importSearch(query, 'steam')
				.pipe(
					catchError(() => of(null)),
					takeUntilDestroyed(this.destroyRef),
				)
				.subscribe((result) => {
					this.importing.set(false);
					this.importResult.set(
						result
							? this.i18n.t('games.importSteamSuccess', {
								imported: result.imported,
								skipped: result.skipped,
							})
							: this.i18n.t('games.importSteamError'),
					);

					if (result?.imported) {
						this.load(true);
					}
				});

			return;
		}

		this.importing.set(true);
		this.importResult.set('');

		this.catalog
			.import({
				source: this.importSourceControl.value === 'IGDB' ? 'igdb' : 'rawg',
				limit: this.importLimitControl.value,
				minRating: this.importMinRatingControl.value,
				order: this.importOrderControl.value,
				yearFrom: this.importYearFromControl.value,
				yearTo: this.importYearToControl.value,
				onlyMissing: true,
			})
			.pipe(
				catchError((response) => {
					this.importResult.set(response.error?.error ?? this.i18n.t('games.importError'));

					return of(null);
				}),
				takeUntilDestroyed(this.destroyRef),
			)
			.subscribe((result) => {
				this.importing.set(false);

				if (result) {
					this.importResult.set(
						result.running
							? this.i18n.t('games.importRunning')
							: this.i18n.t('games.importSummary', {
								imported: result.imported,
								skipped: result.skipped,
								total: result.total,
							}),
					);

					if (!result.running) {
						this.page.set(1);
						this.load();
						this.importOpen.set(false);
					}
				}
			});
	}

	importByQuery(): void {
		const query = this.importQueryControl.value.trim();

		if (!query || this.importSearching()) {
			return;
		}

		this.importSearching.set(true);
		this.importSearchText.set('');

		this.catalog
			.importSearch(query)
			.pipe(
				catchError(() => of(null)),
				takeUntilDestroyed(this.destroyRef),
			)
			.subscribe((result) => {
				this.importSearching.set(false);

				if (!result) {
					this.importSearchText.set(this.i18n.t('games.importSearchError'));

					return;
				}

				this.importSearchText.set(
					this.i18n.t('games.importSearchSummary', {
						imported: result.imported,
						skipped: result.skipped,
					}),
				);

				if (result.imported > 0) {
					this.load(true);
				}
			});
	}

	private runAutoImport(): void {
		this.catalog
			.import({
				source: 'rawg',
				limit: 500,
				minRating: 0,
				order: 'new',
				yearFrom: 0,
				yearTo: 0,
				onlyMissing: true,
			})
			.pipe(
				catchError(() => of(null)),
				takeUntilDestroyed(this.destroyRef),
			)
			.subscribe((result) => {
				if (result) {
					this.load(true);
				}
			});
	}

	setPage(page: number): void {
		if (page < 1 || page > this.totalPages()) {
			return;
		}

		this.page.set(page);
		this.pageControl.setValue(page, { emitEvent: false });
		this.load();
		this.updateQueryParams(page);
		const scrollContainer = document.querySelector<HTMLElement>('.main-scroll');
		if (scrollContainer) {
			scrollContainer.scrollTo({ top: 0, behavior: 'smooth' });
		} else {
			window.scrollTo({ top: 0, behavior: 'smooth' });
		}
	}

	goToPage(): void {
		const target = Math.trunc(Number(this.pageControl.value));

		if (!Number.isFinite(target) || target < 1) {
			this.pageControl.setValue(this.page());

			return;
		}

		this.setPage(Math.min(target, this.totalPages()));
	}

	tierLabel(tier: GameTier): string {
		return TIER_LABELS[tier];
	}

	emulatorLabel(game: Game): string {
		if (!game.emulatorsRequired) {
			return this.i18n.t('games.emulatorNotNeeded');
		}

		return this.i18n.t('games.emulatorNeeded', {
			names: game.emulators.map((item) => item.name).join(', ') || this.i18n.t('common.yes'),
		});
	}

	initials(title: string): string {
		return title
			.split(/\s+/)
			.slice(0, 2)
			.map((part) => part[0] ?? '')
			.join('')
			.toUpperCase();
	}
}
