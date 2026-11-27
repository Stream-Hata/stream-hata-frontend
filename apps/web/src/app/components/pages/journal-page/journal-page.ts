import type { SavedStreamReport } from '@api/stream-report.service';
import type { AnalyticsState, StreamSession } from '@shared/types/stream';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { I18nService } from '@api/i18n.service';
import { StreamJournalService } from '@api/stream-journal.service';
import { StreamReportService } from '@api/stream-report.service';
import { AnalyticsService } from '@api/stream.services';
import { TranslatePipe } from '@shared/pipes/translate.pipe';
import { TuiButton, TuiIcon, TuiInput, TuiTextfield } from '@taiga-ui/core';
import { catchError, of, switchMap, timer } from 'rxjs';

@Component({
	imports: [TuiButton, TuiIcon, TuiInput, TuiTextfield, TranslatePipe],
	selector: 'app-journal-page',
	styleUrl: './journal-page.scss',
	templateUrl: './journal-page.html',
})
export default class JournalPage {
	readonly journal = inject(StreamJournalService);
	readonly i18n = inject(I18nService);
	readonly reportService = inject(StreamReportService);
	private readonly analytics = inject(AnalyticsService);
	readonly draft = signal('');
	readonly status = signal('');
	readonly state = toSignal(
		timer(0, 15000).pipe(
			switchMap(() =>
				this.analytics.state().pipe(
					catchError(() => of({ current: null, history: [], messages: 0 } as AnalyticsState)),
				),
			),
		),
		{ initialValue: { current: null, history: [], messages: 0 } as AnalyticsState },
	);

	readonly report = computed(() => {
		const state = this.state();
		const session = state.current ?? state.history[0];
		const entries = this.journal.entries();
		const lines = [`# ${this.i18n.t('journal.report')}`, ''];

		if (session) {
			lines.push(
				`- ${this.i18n.t('journal.start')}: ${this.date(session.startedAt)}`,
				`- ${this.i18n.t('journal.end')}: ${session.endedAt ? this.date(session.endedAt) : this.i18n.t('journal.live')}`,
				`- ${this.i18n.t('journal.durationLabel')}: ${this.duration(session)}`,
				`- ${this.i18n.t('journal.peak')}: ${session.peakViewers}`,
				`- ${this.i18n.t('journal.averageViewers')}: ${Math.round(session.avgViewers)}`,
				`- ${this.i18n.t('journal.activeChatters')}: ${session.chatters}`,
				`- ${this.i18n.t('journal.messages')}: ${session.messages}`,
			);
		} else {
			lines.push(`- ${this.i18n.t('journal.noSession')}`);
		}
		lines.push('', `## ${this.i18n.t('journal.markersNotes')}`, '');
		if (entries.length) {
			lines.push(this.journal.toMarkdown().split('\n').slice(2).join('\n'));
		} else {
			lines.push(this.i18n.t('journal.noEntries'));
		}

		return lines.join('\n');
	});

	addNote(): void {
		this.journal.add(this.draft());
		this.draft.set('');
	}

	copyReport(): void {
		void navigator.clipboard.writeText(this.report());
		this.status.set(this.i18n.t('journal.reportCopied'));
	}

	downloadReport(): void {
		const blob = new Blob([this.report()], { type: 'text/markdown;charset=utf-8' });
		const url = URL.createObjectURL(blob);
		const link = document.createElement('a');
		link.href = url;
		link.download = `stream-report-${new Date().toISOString().slice(0, 10)}.md`;
		link.click();
		URL.revokeObjectURL(url);
		this.status.set(this.i18n.t('journal.reportSaved'));
	}

	downloadSaved(report: SavedStreamReport): void {
		const blob = new Blob([report.markdown], { type: 'text/markdown;charset=utf-8' });
		const url = URL.createObjectURL(blob);
		const link = document.createElement('a');
		link.href = url;
		link.download = `stream-report-${report.session.startedAt.slice(0, 10)}.md`;
		link.click();
		URL.revokeObjectURL(url);
	}

	time(value: string): string {
		return new Date(value).toLocaleTimeString(this.i18n.language() === 'en' ? 'en-US' : 'ru-RU', { hour: '2-digit', minute: '2-digit' });
	}

	private date(value: string): string {
		return new Date(value).toLocaleString(this.i18n.language() === 'en' ? 'en-US' : 'ru-RU');
	}

	private duration(session: StreamSession): string {
		const end = session.endedAt ? new Date(session.endedAt).getTime() : Date.now();
		const minutes = Math.max(0, Math.round((end - new Date(session.startedAt).getTime()) / 60000));
		return this.i18n.t('journal.durationFormat', { hours: Math.floor(minutes / 60), minutes: minutes % 60 });
	}
}
