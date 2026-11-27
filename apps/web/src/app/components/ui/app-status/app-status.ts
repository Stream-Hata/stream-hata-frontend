import { Component, inject } from '@angular/core';
import { AppStatusService } from '@api/app-status.service';
import { TranslatePipe } from '@shared/pipes/translate.pipe';
import { TuiButton, TuiIcon } from '@taiga-ui/core';

@Component({
	imports: [TranslatePipe, TuiButton, TuiIcon],
	selector: 'app-app-status',
	styleUrl: './app-status.scss',
	templateUrl: './app-status.html',
})
export class AppStatus {
	readonly status = inject(AppStatusService);

	reload(): void {
		location.reload();
	}
}
