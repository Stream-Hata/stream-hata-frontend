import type { FeatureStatus, FeatureStatusKind } from './feature-status.service';
import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class FeatureStatusAdminService {
	private readonly http = inject(HttpClient);

	load() {
		return this.http.get<FeatureStatus>('rgg-sync/features/admin');
	}

	save(statuses: Record<string, FeatureStatusKind>) {
		return this.http.put<FeatureStatus>('rgg-sync/features/admin', { statuses });
	}
}
