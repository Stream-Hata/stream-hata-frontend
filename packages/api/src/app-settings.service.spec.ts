import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AppSettingsService } from './app-settings.service';

describe('appSettingsService neon grid preference', () => {
	let http: HttpTestingController;

	beforeEach(() => {
		localStorage.clear();
		TestBed.configureTestingModule({
			providers: [provideHttpClient(), provideHttpClientTesting()],
		});
		http = TestBed.inject(HttpTestingController);
	});

	afterEach(() => {
		http.verify();
		localStorage.clear();
	});

	it('restores the disabled state from saved app preferences', () => {
		localStorage.setItem('nsh.app-settings', JSON.stringify({ neonGrid: false }));

		const settings = TestBed.inject(AppSettingsService);

		expect(settings.neonGrid()).toBe(false);
	});

	it('persists the selected state with app settings', () => {
		const settings = TestBed.inject(AppSettingsService);
		settings.neonGrid.set(false);
		settings.saveNow().subscribe();

		http.expectOne('rgg-sync/app-settings').flush({});
		expect(JSON.parse(localStorage.getItem('nsh.app-settings') ?? '{}').neonGrid).toBe(false);
	});
});
