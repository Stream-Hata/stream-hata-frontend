import type { FeedbackReport, FeedbackReportSummary } from '@api/feedback.service';
import type { TranslationKey } from '@api/i18n.service';
import { DatePipe } from '@angular/common';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { FeedbackService } from '@api/feedback.service';
import { I18nService } from '@api/i18n.service';
import { TwitchService } from '@api/twitch.service';
import { FEEDBACK_REASONS } from '@shared/config/feedback-reasons';
import { openOAuthInSystemBrowser } from '@shared/helpers/open-oauth-in-system-browser';
import { TranslatePipe } from '@shared/pipes/translate.pipe';
import { TuiButton, TuiCheckbox, TuiDropdown, TuiInput, TuiSelectLike, TuiTextfield } from '@taiga-ui/core';
import { provideTuiEditor, TuiEditor } from '@taiga-ui/editor';
import { TuiChevron, TuiDataListWrapper, TuiSwitch, TuiTextarea } from '@taiga-ui/kit';

@Component({
	imports: [
		DatePipe,
		ReactiveFormsModule,
		TuiButton,
		TuiCheckbox,
		TuiChevron,
		TuiDataListWrapper,
		TuiDropdown,
		TuiEditor,
		TuiInput,
		TuiSelectLike,
		TuiSwitch,
		TuiTextarea,
		TuiTextfield,
		TranslatePipe,
	],
	selector: 'app-feedback-page',
	providers: [provideTuiEditor()],
	styleUrl: './feedback-page.scss',
	templateUrl: './feedback-page.html',
})
export default class FeedbackPage {
	readonly i18n = inject(I18nService);
	private readonly feedback = inject(FeedbackService);
	private readonly twitch = inject(TwitchService);
	private readonly destroyRef = inject(DestroyRef);

	readonly area = signal<FeedbackReport['area']>('frontend');
	readonly areaLabels = computed(() => [
		this.i18n.t('feedbackOptions.areaFrontend'),
		this.i18n.t('feedbackOptions.areaBackend'),
		this.i18n.t('feedbackOptions.areaDesktop'),
	]);

	readonly areaLabel = computed(() => this.areaLabels()[this.areaValues.indexOf(this.area())] ?? this.i18n.t('feedbackOptions.areaFrontend'));
	readonly kind = signal<FeedbackReport['kind']>('bug');
	readonly kindLabels = computed(() => [
		this.i18n.t('feedbackOptions.bug'),
		this.i18n.t('feedbackOptions.suggestion'),
		this.i18n.t('feedbackOptions.feedback'),
	]);

	readonly kindLabel = computed(() => this.kindLabels()[this.kindValues.indexOf(this.kind())] ?? this.i18n.t('feedbackOptions.bug'));
	readonly prefixPreview = computed(() =>
		this.kind() === 'feedback'
			? 'FB'
			: this.area() === 'backend'
				? 'BE'
				: this.area() === 'frontend'
					? 'FE'
					: 'DT',
	);

	readonly platform = signal('');
	readonly platformOptions = computed(() => ['Linux', 'Windows', 'macOS', 'Android', 'iOS', this.i18n.t('feedbackOptions.other')]);
	readonly platformLabel = computed(() => this.platform() || this.i18n.t('feedbackOptions.none'));
	readonly attachments = signal<{ label: string; url: string; enabled: boolean }[]>([]);
	readonly reason = signal('');
	readonly reasons = signal<string[]>([]);
	readonly reasonQuery = signal('');
	readonly customReason = signal('');
	readonly customReasonVisible = signal(false);
	readonly areaValues = ['frontend', 'backend', 'desktop'];
	readonly kindValues = ['bug', 'suggestion', 'feedback'];
	readonly severityLabels = computed(() => [
		this.i18n.t('feedbackOptions.severityLow'),
		this.i18n.t('feedbackOptions.severityMedium'),
		this.i18n.t('feedbackOptions.severityHigh'),
		this.i18n.t('feedbackOptions.severityCritical'),
	]);

	readonly filteredGroups = computed(() => {
		const query = this.reasonQuery().trim().toLowerCase();
		const groups = new Map<string, string[]>();

		for (const item of FEEDBACK_REASONS) {
			if (query && !`${item.label} ${item.group} ${item.area}`.toLowerCase().includes(query)) {
				continue;
			}
			const area = this.areaLabels()[this.areaValues.indexOf(item.area)] ?? item.area;
			const key = this.i18n.t('feedbackOptions.areaGroup', { area, group: item.group });
			const values = groups.get(key) ?? [];
			values.push(item.label);
			groups.set(key, values);
		}

		const customReason = this.i18n.t('feedbackOptions.customReason');
		if (!query || customReason.toLowerCase().includes(query)) {
			groups.set(this.i18n.t('feedbackOptions.other'), [customReason]);
		}

		return {
			labels: [...groups.keys()],
			items: [...groups.values()],
		};
	});

	readonly title = signal('');
	readonly description = signal('');
	readonly descriptionControl = new FormControl('', { nonNullable: true });
	readonly steps = signal('');
	readonly expected = signal('');
	readonly actual = signal('');
	readonly version = signal('');
	readonly versionOptions = computed(() => [
		'1.0.0-pre-alpha',
		'0.9.9-pre-alpha',
		'0.9.8-pre-alpha',
		'0.9.7-pre-alpha',
		'0.9.6-pre-alpha',
		'0.9.5-pre-alpha',
		'0.9.4-pre-alpha',
		'0.9.3-pre-alpha',
		'0.9.2-pre-alpha',
		'0.9.1-pre-alpha',
		'0.9.0-pre-alpha',
		'0.8.11-pre-alpha',
		'0.8.9-pre-alpha',
		'0.8.8-pre-alpha',
		'0.8.7-pre-alpha',
		'0.8.6-pre-alpha',
		'0.8.5-pre-alpha',
		this.i18n.t('feedbackOptions.unknown'),
	]);

	readonly versionLabel = computed(() => this.version() || this.i18n.t('feedbackOptions.none'));
	readonly severity = signal('medium');
	readonly severityValues = ['low', 'medium', 'high', 'critical'];
	readonly severityLabel = computed(
		() => this.severityLabels()[this.severityValues.indexOf(this.severity())] ?? this.i18n.t('feedbackOptions.severityMedium'),
	);

	readonly pageUrl = signal('');
	readonly environment = signal('');
	readonly contact = signal('');
	readonly website = signal('');
	readonly author = signal('');
	readonly authenticated = signal(false);
	readonly authLoading = signal(true);
	readonly mineVisible = signal(false);
	readonly mineLoading = signal(false);
	readonly mineItems = signal<FeedbackReportSummary[]>([]);
	readonly similarQuery = signal('');
	readonly similarLoading = signal(false);
	readonly similarItems = signal<FeedbackReportSummary[]>([]);
	readonly telegramMessage = signal('');
	readonly diagnosticsEnabled = signal(true);
	readonly logPeriod = signal('1h');
	readonly logPeriodValues = ['15m', '1h', '6h', '24h'];
	readonly logPeriodLabels = computed(() => [
		this.i18n.t('feedbackOptions.period15m'),
		this.i18n.t('feedbackOptions.period1h'),
		this.i18n.t('feedbackOptions.period6h'),
		this.i18n.t('feedbackOptions.period24h'),
	]);

	readonly logPeriodLabel = computed(
		() => this.logPeriodLabels()[this.logPeriodValues.indexOf(this.logPeriod())] ?? this.i18n.t('feedbackOptions.period1h'),
	);

	readonly logSources = signal<string[]>(['backend', 'nginx', 'database', 'postgres', 'openbao', 'chat', 'music', 'metrics']);
	readonly logSourceOptions = computed(() => [
		{ value: 'backend', label: 'Backend' },
		{ value: 'nginx', label: 'Nginx' },
		{ value: 'database', label: this.i18n.t('feedbackOptions.database') },
		{ value: 'postgres', label: 'PostgreSQL' },
		{ value: 'openbao', label: 'OpenBao' },
		{ value: 'chat', label: this.i18n.t('feedbackOptions.chat') },
		{ value: 'music', label: this.i18n.t('feedbackOptions.music') },
		{ value: 'metrics', label: this.i18n.t('feedbackOptions.metrics') },
	]);

	readonly sending = signal(false);
	readonly result = signal<string | null>(null);
	readonly error = signal('');
	readonly resultMessage = computed(() =>
		this.i18n.t('feedbackForm.sent', { result: this.result() ?? '' }),
	);

	setArea(label: string): void {
		const index = this.areaLabels().indexOf(label);
		if (index >= 0) {
			this.area.set(this.areaValues[index] as FeedbackReport['area']);
			this.reason.set('');
			this.reasons.set([]);
			this.reasonQuery.set('');
			this.customReasonVisible.set(false);
		}
	}

	setKind(label: string): void {
		const index = this.kindLabels().indexOf(label);
		if (index >= 0) {
			this.kind.set(this.kindValues[index] as FeedbackReport['kind']);
		}
	}

	setSeverity(label: string): void {
		const index = this.severityLabels().indexOf(label);
		if (index >= 0) {
			this.severity.set(this.severityValues[index]);
		}
	}

	setVersion(label: string): void {
		this.version.set(label === this.i18n.t('feedbackOptions.unknown') ? 'Не знаю' : label === this.i18n.t('feedbackOptions.none') ? '' : label);
	}

	setPlatform(label: string): void {
		this.platform.set(label === this.i18n.t('feedbackOptions.none') ? '' : label);
	}

	addAttachment(): void {
		this.attachments.update((items) => [...items, { label: '', url: '', enabled: true }]);
	}

	updateAttachment(index: number, field: 'label' | 'url', event: Event): void {
		const value = (event.target as HTMLInputElement).value;
		this.attachments.update((items) =>
			items.map((item, itemIndex) => (itemIndex === index ? { ...item, [field]: value } : item)),
		);
	}

	toggleAttachment(index: number): void {
		this.attachments.update((items) =>
			items.map((item, itemIndex) => (itemIndex === index ? { ...item, enabled: !item.enabled } : item)),
		);
	}

	removeAttachment(index: number): void {
		this.attachments.update((items) => items.filter((_, itemIndex) => itemIndex !== index));
	}

	addReason(label: string): void {
		if (label === this.i18n.t('feedbackOptions.customReason')) {
			this.customReasonVisible.set(true);
			this.reasonQuery.set(label);

			return;
		}

		this.customReasonVisible.set(false);
		const item = FEEDBACK_REASONS.find(
			(candidate) =>
				candidate.label === label &&
				this.i18n.t('feedbackOptions.areaGroup', {
					area: this.areaLabels()[this.areaValues.indexOf(candidate.area)] ?? candidate.area,
					group: candidate.group,
				}) ===
				[...this.filteredGroups().labels].find((group) => group.endsWith(` · ${candidate.group}`)) &&
				!this.reasons().includes(candidate.label),
		);
		if (item) {
			this.area.set(item.area);
			this.reasons.update((items) => [...items, item.label]);
		}
	}

	addCustomReason(): void {
		const value = this.customReason().trim();
		if (value && !this.reasons().includes(value)) {
			this.reasons.update((items) => [...items, value]);
			this.customReason.set('');
		}
	}

	removeReason(value: string): void {
		this.reasons.update((items) => items.filter((item) => item !== value));
	}

	constructor() {
		this.descriptionControl.valueChanges
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe((value) => this.description.set(value));

		this.twitch.login().subscribe({
			next: (profile) => {
				this.author.set(profile?.user?.username ?? '');
				this.authenticated.set(Boolean(profile?.valid));
				this.authLoading.set(false);
			},
			error: () => {
				this.authenticated.set(false);
				this.authLoading.set(false);
			},
		});
	}

	login(): void {
		this.twitch.connect(location.protocol === 'https:' ? `${location.origin}/feedback` : undefined);
	}

	connectTelegram(): void {
		this.feedback.telegramLink().subscribe({
			next: ({ url }) => {
				this.telegramMessage.set(this.i18n.t('feedbackStatus.telegramStarted'));
				openOAuthInSystemBrowser(url);
			},
			error: () => {
				this.telegramMessage.set(this.i18n.t('feedbackStatus.telegramLinkError'));
			},
		});
	}

	toggleMine(): void {
		const next = !this.mineVisible();
		this.mineVisible.set(next);
		if (next) {
			this.loadMine();
		}
	}

	loadMine(): void {
		this.mineLoading.set(true);
		this.feedback.mine().subscribe({
			next: (response) => {
				this.mineItems.set(response.items);
				this.mineLoading.set(false);
			},
			error: () => {
				this.mineItems.set([]);
				this.mineLoading.set(false);
			},
		});
	}

	searchSimilar(): void {
		const query = (this.similarQuery().trim() || this.title().trim()).trim();
		if (query.length < 3) {
			this.similarItems.set([]);

			return;
		}
		this.similarLoading.set(true);
		this.feedback.similar(query).subscribe({
			next: (response) => {
				this.similarItems.set(response.items);
				this.similarLoading.set(false);
			},
			error: () => {
				this.similarItems.set([]);
				this.similarLoading.set(false);
			},
		});
	}

	statusLabel(status: string): string {
		const key = {
			created: 'feedbackStatus.created',
			feedback: 'feedbackStatus.feedback',
			open: 'feedbackStatus.open',
			closed: 'feedbackStatus.closed',
		}[status];

		return key ? this.i18n.t(key as TranslationKey) : status;
	}

	setLogPeriod(label: string): void {
		const index = this.logPeriodLabels().indexOf(label);
		if (index >= 0) {
			this.logPeriod.set(this.logPeriodValues[index] ?? '1h');
		}
	}

	toggleLogSource(value: string): void {
		this.logSources.update((items) =>
			items.includes(value) ? items.filter((item) => item !== value) : [...items, value],
		);
	}

	private diagnosticsRequest(): FeedbackReport['diagnostics'] {
		if (this.kind() !== 'bug') {
			return { enabled: false, period: '1h', sources: [] };
		}

		return {
			enabled: this.diagnosticsEnabled(),
			period: this.logPeriod(),
			sources: this.logSources(),
		};
	}

	submit(): void {
		if (!this.authenticated()) {
			this.error.set(this.i18n.t('feedbackStatus.authRequired'));

			return;
		}
		this.sending.set(true);
		this.error.set('');
		this.result.set(null);
		this.feedback
			.submit({
				area: this.area(),
				platform: this.platform(),
				attachments: this.attachments().filter((item) => item.url.trim()),
				reason: this.reasons()[0] ?? '',
				reasons: this.reasons(),
				kind: this.kind(),
				title: this.title(),
				description: this.description(),
				steps: this.steps(),
				expected: this.expected(),
				actual: this.actual(),
				version: this.version(),
				severity: this.severity(),
				pageUrl: this.pageUrl(),
				environment: this.environment(),
				contact: this.contact(),
				author: this.author(),
				website: this.website(),
				diagnostics: this.diagnosticsRequest(),
			})
			.subscribe({
				next: (result) => {
					this.sending.set(false);
					this.result.set(
						result.issueUrl || `${result.prefix}-${String(result.number).padStart(3, '0')}`,
					);
					this.title.set('');
					this.reasons.set([]);
					this.description.set('');
					this.descriptionControl.setValue('');
					this.steps.set('');
					this.expected.set('');
					this.actual.set('');
				},
				error: (response) => {
					this.sending.set(false);
					this.error.set(response?.error?.error ?? this.i18n.t('feedbackStatus.submitError'));
				},
			});
	}
}
