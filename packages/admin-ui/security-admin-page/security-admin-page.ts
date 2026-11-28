import type {
	SecurityAlert,
	SecurityHashRule,
	SecurityIncident,
	SecurityIncidentStatus,
	SecurityResolveAction,
	SecurityVerdict,
} from '@api/security.service';
import { DatePipe, JsonPipe } from '@angular/common';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { I18nService } from '@api/i18n.service';
import { SecurityNotificationsService } from '@api/security-notifications.service';
import { SecurityService } from '@api/security.service';
import { TuiButton } from '@taiga-ui/core';
import { catchError, forkJoin, map, of, switchMap, timer } from 'rxjs';

type Filter = 'all' | 'pending_review' | 'acknowledged' | 'auto_banned' | 'resolved';

@Component({
	imports: [DatePipe, JsonPipe, TuiButton],
	selector: 'app-security-admin-page',
	styleUrl: './security-admin-page.scss',
	templateUrl: './security-admin-page.html',
})
export default class SecurityAdminPage {
	readonly incidents = signal<SecurityIncident[]>([]);
	readonly alerts = signal(0);
	readonly loading = signal(true);
	readonly error = signal('');
	readonly busy = signal<number | null>(null);
	readonly filter = signal<Filter>('all');
	get filters(): ReadonlyArray<{ value: Filter; label: string }> {
		return [
			{ value: 'all', label: this.i18n.t('security.filterAll') },
			{ value: 'pending_review', label: this.i18n.t('security.filterNew') },
			{ value: 'acknowledged', label: this.i18n.t('security.filterActive') },
			{ value: 'auto_banned', label: this.i18n.t('security.filterAutoBanned') },
			{ value: 'resolved', label: this.i18n.t('security.filterResolved') },
		];
	}

	readonly notes = signal<Record<number, string>>({});
	readonly hashRules = signal<SecurityHashRule[]>([]);
	readonly hashValue = signal('');
	readonly hashVerdict = signal<'malicious' | 'trusted'>('malicious');
	readonly hashReason = signal('');
	readonly hashBusy = signal(false);
	readonly hashError = signal('');
	readonly bulkHashBusy = signal(false);
	readonly bulkHashMessage = signal('');

	readonly securityNotifications = inject(SecurityNotificationsService);
	readonly i18n = inject(I18nService);
	private readonly security = inject(SecurityService);
	private readonly destroyRef = inject(DestroyRef);

	readonly filtered = computed(() => {
		const filter = this.filter();

		if (filter === 'all') {
			return this.incidents();
		}

		if (filter === 'resolved') {
			return this.incidents().filter((item) =>
				['confirmed_fraud', 'false_positive', 'closed'].includes(item.status),
			);
		}

		return this.incidents().filter((item) => item.status === filter);
	});

	readonly stats = computed(() => {
		const items = this.incidents();

		return {
			total: items.length,
			pending: items.filter((item) => item.status === 'pending_review').length,
			critical: items.filter((item) => item.severity === 'critical').length,
			banned: items.filter((item) => item.status === 'auto_banned' || item.banApplied).length,
		};
	});

	constructor() {
		this.loadHashRules();
		timer(0, 20_000)
			.pipe(
				switchMap(() => this.fetch()),
				takeUntilDestroyed(this.destroyRef),
			)
			.subscribe((response) => this.apply(response));
	}

	load(silent = false): void {
		if (!silent) {
			this.loading.set(true);
		}
		this.fetch()
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe((response) => this.apply(response));
	}

	private fetch() {
		return forkJoin([this.security.incidents(), this.security.alerts()]).pipe(
			map(([incidents, alerts]) => ({ incidents: incidents.incidents, alerts: alerts.alerts })),
			catchError(() => of(null)),
		);
	}

	private apply(response: { incidents: SecurityIncident[]; alerts: SecurityAlert[] } | null): void {
		if (response) {
			this.incidents.set(response.incidents);
			this.alerts.set(response.alerts.length);
			this.error.set('');
		} else {
			this.error.set(this.i18n.t('security.loadIncidentsError'));
		}
		this.loading.set(false);
	}

	setHashVerdict(value: string): void {
		this.hashVerdict.set(value === 'trusted' ? 'trusted' : 'malicious');
	}

	loadHashRules(): void {
		this.security.hashRules()
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe({
				next: ({ items }) => this.hashRules.set(items),
				error: () => this.hashError.set(this.i18n.t('security.loadHashesError')),
			});
	}

	addHashRule(): void {
		const sha256 = this.hashValue().trim().toLowerCase();
		if (!/^[a-f0-9]{64}$/.test(sha256)) {
			this.hashError.set(this.i18n.t('security.invalidSha256'));
			return;
		}
		this.hashBusy.set(true);
		this.hashError.set('');
		this.security.addHashRule({ sha256, verdict: this.hashVerdict(), reason: this.hashReason().trim() })
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe({
				next: () => {
					this.hashValue.set('');
					this.hashReason.set('');
					this.hashBusy.set(false);
					this.loadHashRules();
				},
				error: () => {
					this.hashBusy.set(false);
					this.hashError.set(this.i18n.t('security.saveRuleError'));
				},
			});
	}

	bulkHashRules(event: Event): void {
		const input = event.target as HTMLInputElement;
		const file = input.files?.[0];

		input.value = '';
		if (!file || this.bulkHashBusy()) {
			return;
		}
		this.bulkHashBusy.set(true);
		this.bulkHashMessage.set('');
		this.hashError.set('');
		this.security.bulkHashRules(file, this.hashVerdict())
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe({
				next: (result) => {
					this.bulkHashBusy.set(false);
					this.bulkHashMessage.set(
						this.i18n.t('security.bulkResult', {
							added: result.added,
							failed: result.failed,
							error: result.errors[0] ?? '',
						}),
					);
					this.loadHashRules();
				},
				error: () => {
					this.bulkHashBusy.set(false);
					this.hashError.set(this.i18n.t('security.bulkError'));
				},
			});
	}

	deleteHashRule(id: number): void {
		this.security.deleteHashRule(id)
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe({
				next: () => this.loadHashRules(),
				error: () => this.hashError.set(this.i18n.t('security.deleteRuleError')),
			});
	}

	setFilter(filter: Filter): void {
		this.filter.set(filter);
	}

	setNote(id: number, event: Event): void {
		const value = (event.target as HTMLTextAreaElement).value;
		this.notes.update((notes) => ({ ...notes, [id]: value }));
	}

	acknowledge(incident: SecurityIncident): void {
		this.action(incident, () => this.security.acknowledge(incident.id));
	}

	resolve(incident: SecurityIncident, action: SecurityResolveAction): void {
		this.action(incident, () =>
			this.security.resolve(incident.id, action, this.notes()[incident.id] ?? ''));
	}

	private action(
		incident: SecurityIncident,
		request: () => ReturnType<SecurityService['acknowledge']>,
	): void {
		if (this.busy() !== null) {
			return;
		}
		this.busy.set(incident.id);
		this.error.set('');
		request()
			.pipe(
				catchError(() => of(null)),
				takeUntilDestroyed(this.destroyRef),
			)
			.subscribe((updated) => {
				this.busy.set(null);
				if (!updated) {
					this.error.set(this.i18n.t('security.actionError'));
					return;
				}
				this.incidents.update((items) =>
					items.map((item) => (item.id === updated.id ? updated : item)),
				);
			});
	}

	statusLabel(status: SecurityIncidentStatus): string {
		switch (status) {
			case 'pending_review':
				return this.i18n.t('security.status.pending');
			case 'acknowledged':
				return this.i18n.t('security.status.acknowledged');
			case 'confirmed_fraud':
				return this.i18n.t('security.status.confirmed');
			case 'false_positive':
				return this.i18n.t('security.status.falsePositive');
			case 'auto_banned':
				return this.i18n.t('security.status.autoBanned');
			case 'closed':
				return this.i18n.t('security.status.closed');
		}
	}

	actionLabel(action: string): string {
		switch (action) {
			case 'confirm_fraud': return this.i18n.t('security.action.confirmFraud');
			case 'false_positive': return this.i18n.t('security.action.falsePositive');
			case 'close': return this.i18n.t('common.close');
			default: return action;
		}
	}

	verdictLabel(verdict: SecurityVerdict): string {
		switch (verdict) {
			case 'infected':
				return this.i18n.t('security.verdict.infected');
			case 'malware':
				return this.i18n.t('security.verdict.malware');
			case 'tampered':
				return this.i18n.t('security.verdict.tampered');
			case 'fake':
				return this.i18n.t('security.verdict.fake');
			case 'fraud':
				return this.i18n.t('security.verdict.fraud');
			case 'dangerous_code':
				return this.i18n.t('security.verdict.dangerousCode');
			case 'suspicious':
				return this.i18n.t('security.verdict.suspicious');
			case 'blocked':
				return this.i18n.t('security.verdict.blocked');
		}
	}

	kindLabel(kind: SecurityIncident['kind']): string {
		switch (kind) {
			case 'file':
				return this.i18n.t('security.kind.file');
			case 'code':
				return this.i18n.t('security.kind.code');
			case 'mod':
				return this.i18n.t('security.kind.mod');
			case 'modpack':
				return this.i18n.t('security.kind.modpack');
			case 'app':
				return this.i18n.t('security.kind.app');
			case 'update':
				return this.i18n.t('security.kind.update');
			case 'archive':
				return this.i18n.t('security.kind.archive');
			case 'link':
				return this.i18n.t('security.kind.link');
		}
	}

	badgeClass(incident: SecurityIncident): string {
		if (incident.status === 'false_positive' || incident.status === 'closed') {
			return 'neutral';
		}
		return incident.severity === 'critical'
			? 'critical'
			: incident.severity === 'warning'
				? 'warning'
				: 'info';
	}

	isResolved(incident: SecurityIncident): boolean {
		return ['confirmed_fraud', 'false_positive', 'closed'].includes(incident.status);
	}

	deadline(incident: SecurityIncident): Date | null {
		if (this.isResolved(incident)) {
			return null;
		}

		const value = incident.autoBanAt ?? incident.reviewDeadline;
		const date = new Date(value);

		return Number.isNaN(date.getTime()) ? null : date;
	}
}
