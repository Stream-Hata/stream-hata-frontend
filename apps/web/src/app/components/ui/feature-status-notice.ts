import type { TranslationKey } from '@api/i18n.service';
import { Component, computed, effect, inject, input } from '@angular/core';
import { FeatureStatusService } from '@api/feature-status.service';
import { I18nService } from '@api/i18n.service';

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
};

@Component({
	selector: 'app-feature-status-notice',
	template: `
		@for (item of items(); track item.id) {
			<aside class="feature-status-notice" role="status">
				<strong>{{ i18n.t('status.notice') }} {{ item.label }}</strong>
				<ul>
					@for (stage of item.stages; track stage.label) {
						<li><strong>{{ stage.label }}:</strong> {{ stage.description }}</li>
					}
				</ul>
			</aside>
		}
	`,
	styles: `
		.feature-status-notice {
			display: grid;
			gap: 4px;
			padding: 10px 14px;
			border: 1px solid color-mix(in srgb, var(--warning, #e6a23c) 38%, transparent);
			border-radius: var(--radius-md, 10px);
			background: color-mix(in srgb, var(--warning, #e6a23c) 9%, var(--surface-elevated-1, #171923));
			color: var(--text-secondary, #c5c7d0);
			font: var(--font-caption, 12px/1.45 sans-serif);
		}
		.feature-status-notice strong { color: var(--text-primary, #fff); font-weight: 600; }
		.feature-status-notice ul { display: grid; gap: 3px; margin: 0; padding-inline-start: 18px; }
	`,
})
export class FeatureStatusNotice {
	readonly featureIds = input.required<readonly string[]>();
	readonly i18n = inject(I18nService);
	private readonly status = inject(FeatureStatusService);
	readonly items = computed(() => this.featureIds().flatMap((id) => {
		const stages = this.status.stagesFor(id);
		if (!stages.length) return [];
		const labelKey = FEATURE_LABELS[id];
		return [{
			id,
			label: labelKey ? this.i18n.t(labelKey) : id,
			stages: stages.map((stage) => ({
				label: this.i18n.t(`status.${stage}` as TranslationKey),
				description: this.i18n.t(`status.${stage}.description` as TranslationKey),
			})),
		}];
	}));

	constructor() {
		effect(() => this.status.register(this.featureIds()));
	}
}
