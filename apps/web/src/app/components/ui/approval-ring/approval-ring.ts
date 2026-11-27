import { Component, computed, inject, input } from '@angular/core';
import { I18nService } from '@api/i18n.service';

const RADIUS = 42;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

@Component({
	selector: 'app-approval-ring',
	styleUrl: './approval-ring.scss',
	templateUrl: './approval-ring.html',
})
export class ApprovalRing {
	readonly value = input(72);
	readonly size = input(96);
	private readonly i18n = inject(I18nService);
	readonly label = computed(() => this.i18n.t('chatJuryPage.13'));
	readonly stroke = input(4);
	readonly circumference = CIRCUMFERENCE;
	readonly offset = computed(
		() => CIRCUMFERENCE * (1 - Math.min(Math.max(this.value(), 0), 100) / 100),
	);
}
