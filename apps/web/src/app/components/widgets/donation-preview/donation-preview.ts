import { Component } from '@angular/core';
import { TranslatePipe } from '@shared/pipes/translate.pipe';

@Component({
	imports: [TranslatePipe],
	selector: 'app-donation-preview',
	styleUrl: './donation-preview.scss',
	templateUrl: './donation-preview.html',
})
export class DonationPreview {}
