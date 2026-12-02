import type { FeatureStatus, FeatureStatusKind } from '@api/feature-status.service';
import type { TranslationKey } from '@api/i18n.service';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FeatureStatusAdminService } from '@api/feature-status-admin.service';
import { I18nService } from '@api/i18n.service';
import { TuiButton, TuiCheckbox, TuiLabel } from '@taiga-ui/core';

const FEATURE_LABELS: Record<string, TranslationKey> = {
	'streamer-sites': 'admin.featureStatus.streamerSites',
	'viewer-playlists': 'admin.featureStatus.viewerPlaylists',
	'streamer-playlists': 'admin.featureStatus.streamerPlaylists',
	'yandex-music': 'admin.featureStatus.yandexMusic',
	'chat-external-send': 'admin.featureStatus.externalChatSend',
	'tui-editor-plugins': 'admin.featureStatus.tuiPlugins',
	'android-tui-editor': 'admin.featureStatus.androidTui',
	'webgl-3d': 'admin.featureStatus.webgl',
	'faq-documentation': 'admin.featureStatus.documentation',
	'obs-preview': 'admin.featureStatus.obsPreview',
	'site-page-editor': 'admin.featureStatus.sitePageEditor',
	'site-theme-editor': 'admin.featureStatus.siteThemeEditor',
	'site-custom-domain': 'admin.featureStatus.siteCustomDomain',
	'site-screenshot-slider': 'admin.featureStatus.siteScreenshotSlider',
	'music-viewer-requests': 'admin.featureStatus.musicViewerRequests',
	'music-play-next': 'admin.featureStatus.musicPlayNext',
	'music-yandex-import': 'admin.featureStatus.musicYandexImport',
	'music-favorites': 'admin.featureStatus.musicFavorites',
	'music-audio-recovery': 'admin.featureStatus.musicAudioRecovery',
	'game-public-catalog': 'admin.featureStatus.gamePublicCatalog',
	'game-details': 'admin.featureStatus.gameDetails',
	'game-discussions': 'admin.featureStatus.gameDiscussions',
	'event-reminders': 'admin.featureStatus.eventReminders',
	'obs-widgets': 'admin.featureStatus.obsWidgets',
	'chat-widget-customization': 'admin.featureStatus.chatWidgetCustomization',
	'steam-auth': 'admin.featureStatus.steamAuth',
	'music-playback-controls': 'admin.featureStatus.musicPlaybackControls',
	'music-hotkeys': 'admin.featureStatus.musicHotkeys',
	'page-guides': 'admin.featureStatus.pageGuides',
	'webgl-custom-backgrounds': 'admin.featureStatus.webglCustomBackgrounds',
	'sitePage': 'admin.featureStatus.sitePage',
};

const STATUS_OPTIONS: FeatureStatusKind[] = ['untested', 'unstable', 'experimental', 'maintenance'];

@Component({
	imports: [FormsModule, TuiButton, TuiCheckbox, TuiLabel],
	selector: 'app-admin-feature-status',
	styleUrl: './feature-status.scss',
	template: `
		<div class="admin-page">
			<header class="admin-page-head">
				<div>
					<h1>{{ i18n.t('admin.featureStatus.title') }}</h1>
					<p class="jk-caption">{{ i18n.t('admin.featureStatus.hint') }}</p>
				</div>
				<button type="button" appearance="flat" tuiButton (click)="load()">{{ i18n.t('common.retry') }}</button>
			</header>
			@if (error()) { <p class="admin-error" role="alert">{{ error() }}</p> }
			@if (saved()) { <p class="jk-caption" role="status">{{ i18n.t('admin.featureStatus.saved') }}</p> }
			@if (loading()) {
				<div class="admin-card jk-empty">{{ i18n.t('common.loading') }}</div>
			} @else {
				<div class="admin-grid">
					@for (feature of features(); track feature.id) {
						<section class="admin-card">
							<div class="admin-card-head">
								<div><h2>{{ featureLabel(feature.id) }}</h2><span class="jk-caption">{{ feature.id }}</span></div>
							</div>
							<div class="feature-status-options">
								@for (status of statusOptions; track status) {
									<label tuiLabel class="feature-toggle">
										<input tuiCheckbox type="checkbox" [ngModel]="hasStatus(feature.id, status)" (ngModelChange)="toggle(feature.id, status, $event)" [ngModelOptions]="{standalone: true}" />
										<span>{{ statusLabel(status) }}</span>
									</label>
								}
							</div>
						</section>
					}
				</div>
				<div class="admin-table-actions">
					<button type="button" appearance="primary" tuiButton [disabled]="saving()" (click)="save()">{{ saving() ? i18n.t('admin.featureStatus.saving') : i18n.t('common.save') }}</button>
				</div>
			}
		</div>
	`,
})
export class FeatureStatusAdminPage {
	readonly statusOptions = STATUS_OPTIONS;
	readonly i18n = inject(I18nService);
	readonly features = signal<FeatureStatus['features']>([]);
	readonly stages = signal<Record<string, FeatureStatusKind[]>>({});
	readonly loading = signal(true);
	readonly saving = signal(false);
	readonly saved = signal(false);
	readonly error = signal('');
	private readonly service = inject(FeatureStatusAdminService);

	statusLabel(status: FeatureStatusKind): string {
		return this.i18n.t(`status.${status}` as TranslationKey);
	}

	featureLabel(id: string): string {
		const key = FEATURE_LABELS[id];
		return key
			? this.i18n.t(key)
			: this.i18n.t('admin.featureStatus.otherFeature', { name: this.readableFeatureId(id) });
	}

	hasStatus(id: string, status: FeatureStatusKind): boolean {
		return this.stages()[id]?.includes(status) ?? false;
	}

	constructor() {
		this.load();
	}

	load(): void {
		this.loading.set(true);
		this.error.set('');
		this.service.load().subscribe({
			next: (snapshot) => {
				this.features.set(snapshot.features ?? []);
				this.stages.set(this.fromSnapshot(snapshot));
				this.loading.set(false);
			},
			error: () => {
				this.error.set(this.i18n.t('admin.featureStatus.loadError'));
				this.loading.set(false);
			},
		});
	}

	toggle(id: string, status: FeatureStatusKind, checked: boolean): void {
		const next = { ...this.stages() };
		const selected = new Set(next[id] ?? []);
		if (checked) {
			selected.add(status);
		} else {
			selected.delete(status);
		}
		next[id] = this.statusOptions.filter((item) => selected.has(item));
		this.stages.set(next);
		this.saved.set(false);
	}

	save(): void {
		this.saving.set(true);
		this.error.set('');
		this.saved.set(false);
		this.service.save(this.stages()).subscribe({
			next: (snapshot) => {
				this.features.set(snapshot.features ?? []);
				this.stages.set(this.fromSnapshot(snapshot));
				this.saved.set(true);
				this.saving.set(false);
			},
			error: () => {
				this.error.set(this.i18n.t('admin.featureStatus.saveError'));
				this.saving.set(false);
			},
		});
	}

	private fromSnapshot(snapshot: FeatureStatus): Record<string, FeatureStatusKind[]> {
		if (snapshot.stages) {
			return Object.fromEntries(
				Object.entries(snapshot.stages).map(([id, values]) => [id, [...values]]),
			);
		}
		return Object.fromEntries(
			Object.entries(snapshot.statuses ?? {}).map(([id, value]) => [
				id,
				Array.isArray(value) ? value : [value],
			]),
		);
	}

	private readableFeatureId(id: string): string {
		return id
			.replace(/([a-z\d])([A-Z])/g, '$1 $2')
			.replace(/[-_]+/g, ' ')
			.trim();
	}
}
