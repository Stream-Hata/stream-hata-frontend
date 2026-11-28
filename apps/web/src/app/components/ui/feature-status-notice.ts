import type { FeatureStatusKind } from '@api/feature-status.service';
import type { TranslationKey } from '@api/i18n.service';
import { Component, computed, inject, input } from '@angular/core';
import { FeatureStatusService } from '@api/feature-status.service';
import { I18nService } from '@api/i18n.service';

const STATUS_ORDER: FeatureStatusKind[] = ['maintenance', 'unstable', 'experimental', 'untested'];

@Component({
	selector: 'app-feature-status-notice',
	template: `
		@if (labels().length) {
			<aside class="feature-status-notice" role="status">
				<strong>{{ i18n.t('status.notice') }}</strong>
				<span>{{ labels().join(' · ') }}</span>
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
	`,
})
export class FeatureStatusNotice {
	readonly featureIds = input.required<readonly string[]>();
	readonly i18n = inject(I18nService);
	private readonly status = inject(FeatureStatusService);
	readonly labels = computed(() => {
		const current = this.status.statuses();
		const assigned = new Set(
			this.featureIds()
				.map((id) => current.get(id))
				.filter((value): value is FeatureStatusKind => Boolean(value)),
		);
		return STATUS_ORDER.filter((value) => assigned.has(value)).map((value) => this.i18n.t(`status.${value}` as TranslationKey));
	});
}
