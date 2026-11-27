import { Component } from '@angular/core';
import { TranslatePipe } from '@shared/pipes/translate.pipe';
import { TuiIcon } from '@taiga-ui/core';

@Component({
	imports: [TuiIcon, TranslatePipe],
	selector: 'app-alert-preview',
	styleUrl: './alert-preview.scss',
	templateUrl: './alert-preview.html',
})
export class AlertPreview {}
