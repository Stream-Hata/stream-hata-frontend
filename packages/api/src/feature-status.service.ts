import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { catchError, EMPTY, switchMap, timer } from 'rxjs';

export interface FeatureStatus {
	features: Array<{ id: string }>;
	stages?: Record<string, FeatureStatusKind[]>;
	statuses?: Record<string, FeatureStatusKind | FeatureStatusKind[]>;
	unstable: string[];
}

export type FeatureStatusKind = 'untested' | 'unstable' | 'experimental' | 'maintenance';

const STATUS_ORDER: FeatureStatusKind[] = ['maintenance', 'unstable', 'experimental', 'untested'];

@Injectable({ providedIn: 'root' })
export class FeatureStatusService {
	private readonly http = inject(HttpClient);
	private readonly registered = new Set<string>();
	private readonly pending = new Set<string>();
	private registrationTimer: ReturnType<typeof setTimeout> | null = null;
	readonly unstable = signal<ReadonlySet<string>>(new Set());
	readonly statuses = signal<ReadonlyMap<string, readonly FeatureStatusKind[]>>(new Map());

	constructor() {
		timer(0, 10_000).pipe(
			switchMap(() => this.http.get<FeatureStatus>('rgg-sync/features').pipe(catchError(() => EMPTY))),
		).subscribe((snapshot) => this.apply(snapshot));
	}

	register(ids: readonly string[]): void {
		for (const id of ids) {
			if (id && !this.registered.has(id)) this.pending.add(id);
		}
		if (this.pending.size && this.registrationTimer === null) {
			this.registrationTimer = setTimeout(() => this.flushRegistration(), 0);
		}
	}

	stagesFor(id: string): readonly FeatureStatusKind[] {
		return this.statuses().get(id) ?? [];
	}

	isUnstable(id: string): boolean {
		return this.unstable().has(id);
	}

	badgeStatus(ids: readonly string[]): FeatureStatusKind | null {
		const assigned = new Set(ids.flatMap((id) => this.stagesFor(id)));
		return STATUS_ORDER.find((status) => assigned.has(status)) ?? null;
	}

	private apply(snapshot: FeatureStatus): void {
		const incoming = snapshot.stages ?? snapshot.statuses ?? {};
		const stages = new Map<string, readonly FeatureStatusKind[]>();
		for (const [id, values] of Object.entries(incoming)) {
			stages.set(id, Array.isArray(values) ? values : [values]);
		}
		if (snapshot.unstable?.length) {
			for (const id of snapshot.unstable) {
				const current = stages.get(id) ?? [];
				if (!current.includes('unstable')) stages.set(id, [...current, 'unstable']);
			}
		}
		for (const feature of snapshot.features ?? []) this.registered.add(feature.id);
		this.statuses.set(stages);
		this.unstable.set(new Set([...stages].filter(([, values]) => values.includes('unstable')).map(([id]) => id)));
	}

	private flushRegistration(): void {
		this.registrationTimer = null;
		const features = [...this.pending];
		this.pending.clear();
		if (!features.length) return;
		this.http.post<FeatureStatus>('rgg-sync/features/register', { features }).subscribe({
			next: (snapshot) => this.apply(snapshot),
			error: () => {
				for (const id of features) this.pending.add(id);
				if (this.registrationTimer === null) {
					this.registrationTimer = setTimeout(() => this.flushRegistration(), 5_000);
				}
			},
		});
	}
}
