import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class AppStatusService {
	readonly loading = signal(false);
	readonly error = signal<string | null>(null);
	readonly details = signal<string | null>(null);

	setLoading(value: boolean): void {
		this.loading.set(value);
	}

	fail(message: string, details?: string): void {
		this.loading.set(false);
		this.error.set(message);
		this.details.set(details?.slice(0, 12_000) ?? null);
	}

	clear(): void {
		this.error.set(null);
		this.details.set(null);
	}
}
