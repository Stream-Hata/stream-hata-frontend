import type { PollsState } from '@shared/types/automation';
import { Component, computed, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { PollsService } from '@api/engagement.services';
import { I18nService } from '@api/i18n.service';
import { TranslatePipe } from '@shared/pipes/translate.pipe';
import {
	TuiTable,
	TuiTableTbody,
	TuiTableTd,
	TuiTableTh,
	TuiTableThead,
} from '@taiga-ui/addon-table';
import { TuiButton, TuiIcon, TuiInput, TuiTextfield } from '@taiga-ui/core';
import { TuiBadge, TuiTextarea } from '@taiga-ui/kit';
import { catchError, merge, of, switchMap, timer } from 'rxjs';

const EMPTY: PollsState = { current: null, prediction: null, history: [] };

const DATE_FORMAT: Intl.DateTimeFormatOptions = {
	day: 'numeric',
	month: 'short',
	hour: '2-digit',
	minute: '2-digit',
};

@Component({
	imports: [
		TuiBadge,
		TuiButton,
		TuiIcon,
		TuiInput,
		TuiTable,
		TuiTableTbody,
		TuiTableTd,
		TuiTableTh,
		TuiTableThead,
		TuiTextarea,
		TuiTextfield,
		TranslatePipe,
	],
	selector: 'app-polls-page',
	styleUrl: './polls-page.scss',
	templateUrl: './polls-page.html',
})
export default class PollsPage {
	private readonly service = inject(PollsService);
	private readonly i18n = inject(I18nService);

	readonly refresh = signal(0);

	readonly state = toSignal(
		merge(timer(0, 5000), toObservable(this.refresh)).pipe(
			switchMap(() => this.service.getState().pipe(catchError(() => of(EMPTY)))),
		),
		{ initialValue: EMPTY },
	);

	readonly title = signal('');
	readonly choices = signal(`${this.i18n.t('pollsPage.defaultChoiceOne')}\n${this.i18n.t('pollsPage.defaultChoiceTwo')}`);
	readonly duration = signal(120);
	readonly error = signal<string | null>(null);

	readonly totalVotes = computed(() =>
		(this.state().current?.choices ?? []).reduce((sum, choice) => sum + choice.votes, 0),
	);

	create(): void {
		this.error.set(null);

		const list = this.choices()
			.split('\n')
			.map((line) => line.trim())
			.filter(Boolean);

		this.service
			.create(this.title().trim() || this.i18n.t('pollsPage.defaultTitle'), list, this.duration())
			.subscribe({
				next: () => {
					this.title.set('');
					this.refresh.update((v) => v + 1);
				},
				error: (response) => {
					this.error.set(response.error?.error ?? this.i18n.t('pollsPage.createError'));
				},
			});
	}

	end(): void {
		this.service.end().subscribe(() => this.refresh.update((v) => v + 1));
	}

	percent(votes: number): number {
		const total = this.totalVotes();

		return total === 0 ? 0 : Math.round((votes / total) * 100);
	}

	predictionPercent(votes: number): number {
		const outcomes = this.state().prediction?.outcomes ?? [];
		const total = outcomes.reduce((sum, outcome) => sum + outcome.votes, 0);

		return total === 0 ? 0 : Math.round((votes / total) * 100);
	}

	value(event: Event): string {
		return (event.target as HTMLInputElement).value;
	}

	formatDate(value: string): string {
		const date = new Date(value);

		return Number.isNaN(date.getTime())
			? '—'
			: date.toLocaleString(this.i18n.language() === 'en' ? 'en-US' : 'ru-RU', DATE_FORMAT);
	}
}
