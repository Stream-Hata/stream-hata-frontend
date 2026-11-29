import type { FeatureStatus, FeatureStatusKind } from '@api/feature-status.service';
import type { TranslationKey } from '@api/i18n.service';
import { Component, inject, signal } from '@angular/core';
import { FeatureStatusAdminService } from '@api/feature-status-admin.service';
import { I18nService } from '@api/i18n.service';
import { TuiButton } from '@taiga-ui/core';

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
};

const STATUS_OPTIONS: FeatureStatusKind[] = ['untested', 'unstable', 'experimental', 'maintenance'];

@Component({
	imports: [TuiButton],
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
									<label class="feature-toggle">
										<input type="checkbox" [checked]="statuses()[feature.id] === status" (change)="toggle(feature.id, status, $event)" />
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
	readonly statuses = signal<Record<string, FeatureStatusKind>>({});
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
		return key ? this.i18n.t(key) : id;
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
				this.statuses.set(this.fromSnapshot(snapshot));
				this.loading.set(false);
			},
			error: () => {
				this.error.set(this.i18n.t('admin.featureStatus.loadError'));
				this.loading.set(false);
			},
		});
	}

	toggle(id: string, status: FeatureStatusKind, event: Event): void {
		const next = { ...this.statuses() };
		if ((event.target as HTMLInputElement).checked) next[id] = status;
		else if (next[id] === status) delete next[id];
		this.statuses.set(next);
		this.saved.set(false);
	}

	save(): void {
		this.saving.set(true);
		this.error.set('');
		this.saved.set(false);
		this.service.save(this.statuses()).subscribe({
			next: (snapshot) => {
				this.features.set(snapshot.features ?? []);
				this.statuses.set(this.fromSnapshot(snapshot));
				this.saved.set(true);
				this.saving.set(false);
			},
			error: () => {
				this.error.set(this.i18n.t('admin.featureStatus.saveError'));
				this.saving.set(false);
			},
		});
	}

	private fromSnapshot(snapshot: FeatureStatus): Record<string, FeatureStatusKind> {
		if (snapshot.statuses) return { ...snapshot.statuses };
		return Object.fromEntries(snapshot.unstable.map((id) => [id, 'unstable' as const]));
	}
}
