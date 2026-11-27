import { Component, input } from '@angular/core';
import { TranslatePipe } from '@shared/pipes/translate.pipe';

@Component({
	imports: [TranslatePipe],
	selector: 'app-jury-preview',
	styleUrl: './jury-preview.scss',
	templateUrl: './jury-preview.html',
})
export class JuryPreview {
	readonly compact = input(false);
}
