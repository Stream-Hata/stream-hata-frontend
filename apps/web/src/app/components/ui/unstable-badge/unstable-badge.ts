import { Component, computed, effect, inject, input } from '@angular/core';
import { FeatureStatusService } from '@api/feature-status.service';
import { I18nService } from '@api/i18n.service';
import { TuiBadge } from '@taiga-ui/kit';

@Component({
	imports: [TuiBadge],
	selector: 'app-unstable-badge',
	template: '@if (visible()) { <span appearance="warning" tuiBadge>{{ i18n.t(\'status.\' + statusType()) }}</span> }',
})
export class UnstableBadge {
	readonly featureId = input<string>();
	readonly featureIds = input<readonly string[]>([]);
	private readonly status = inject(FeatureStatusService);
	readonly i18n = inject(I18nService);
	readonly statusType = computed(() => this.status.badgeStatus([
		...(this.featureId() ? [this.featureId() as string] : []),
		...this.featureIds(),
	]));

	readonly visible = computed(() => this.statusType() !== null);

	constructor() {
		effect(() => this.status.register([
			...this.featureIds(),
			...(this.featureId() ? [this.featureId() as string] : []),
		]));
	}
}
