import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { catchError, EMPTY, switchMap, timer } from 'rxjs';

export interface FeatureStatus {
	features: Array<{ id: string }>;
	statuses?: Record<string, FeatureStatusKind>;
	unstable: string[];
}

export type FeatureStatusKind = 'untested' | 'unstable' | 'experimental' | 'maintenance';

@Injectable({ providedIn: 'root' })
export class FeatureStatusService {
	private readonly http = inject(HttpClient);
	readonly unstable = signal<ReadonlySet<string>>(new Set());
	readonly statuses = signal<ReadonlyMap<string, FeatureStatusKind>>(new Map());

	constructor() {
		timer(0, 10_000).pipe(
			switchMap(() => this.http.get<FeatureStatus>('rgg-sync/features').pipe(catchError(() => EMPTY))),
		).subscribe((snapshot) => {
			const statuses = snapshot.statuses ?? Object.fromEntries(snapshot.unstable.map((id) => [id, 'unstable']));
			this.statuses.set(new Map(Object.entries(statuses)));
			this.unstable.set(new Set(snapshot.unstable));
		});
	}

	isUnstable(id: string): boolean {
		return this.unstable().has(id);
	}

	badgeStatus(ids: readonly string[]): FeatureStatusKind | null {
		const statuses = this.statuses();
		if (ids.some((id) => statuses.get(id) === 'maintenance')) return 'maintenance';
		if (ids.some((id) => statuses.get(id) === 'unstable')) return 'unstable';
		if (ids.some((id) => statuses.get(id) === 'experimental')) return 'experimental';
		if (ids.some((id) => statuses.get(id) === 'untested')) return 'untested';
		return null;
	}
}
