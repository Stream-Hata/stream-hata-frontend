import type { FormControl } from '@angular/forms';
import { Component, input } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { TranslatePipe } from '@shared/pipes/translate.pipe';
import { TuiSwitch } from '@taiga-ui/kit';

@Component({
	selector: 'app-now-playing-label-setting',
	imports: [ReactiveFormsModule, TuiSwitch, TranslatePipe],
	template: `
		<div class="setting-row">
			<span>{{ 'widgetConfig.showNowPlayingLabel' | translate }}</span>
			<input
				type="checkbox"
				[attr.aria-label]="'widgetConfig.showNowPlayingLabel' | translate"
				[formControl]="control()"
				tuiSwitch
			/>
		</div>
	`,
	styles: [`
		.setting-row {
			min-height: 52px;
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: var(--space-md);
			border-bottom: 1px solid var(--border-divider);
			padding-block: var(--space-xs);
			font: 500 14px/20px var(--tui-font-text);
		}
	`],
})
export class NowPlayingLabelSetting {
	readonly control = input.required<FormControl<boolean>>();
}
