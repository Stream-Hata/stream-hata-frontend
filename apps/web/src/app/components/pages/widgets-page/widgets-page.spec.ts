import { TestBed } from '@angular/core/testing';
import { I18nService } from '@api/i18n.service';
import { RouletteService } from '@api/roulette.service';
import { TwitchService } from '@api/twitch.service';
import { WidgetConfigService, WidgetsService } from '@api/widgets.service';
import { DEFAULT_ROULETTE_CONFIG } from '@shared/types/roulette';
import { of, Subject } from 'rxjs';
import WidgetsPage from './widgets-page';

describe('widgets page access token', () => {
	let tokenRequest: Subject<{ token: string }>;
	let page: WidgetsPage;
	let previousStorage: PropertyDescriptor | undefined;

	beforeEach(() => {
		previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
		const values = new Map<string, string>([['nsh.obs-widget-access-token:channel-123', 'saved-widget-token']]);
		Object.defineProperty(globalThis, 'localStorage', {
			configurable: true,
			value: {
				getItem: (key: string) => values.get(key) ?? null,
				removeItem: (key: string) => values.delete(key),
				setItem: (key: string, value: string) => values.set(key, value),
			},
		});
		tokenRequest = new Subject<{ token: string }>();
		TestBed.configureTestingModule({
			providers: [
				{ provide: I18nService, useValue: { t: (key: string) => key } },
				{ provide: TwitchService, useValue: { login: () => of({ valid: true, user: { twitchId: 'channel-123' } }) } },
				{
					provide: WidgetsService,
					useValue: {
						createAccessToken: () => tokenRequest.asObservable(),
						get: () => of({ widgets: {} }),
						set: () => of({ widgets: {} }),
					},
				},
				{ provide: WidgetConfigService, useValue: { get: () => of({ config: {} }) } },
				{ provide: RouletteService, useValue: { config: () => of(DEFAULT_ROULETTE_CONFIG) } },
			],
		});
		page = TestBed.runInInjectionContext(() => new WidgetsPage());
	});

	afterEach(() => {
		TestBed.resetTestingModule();
		if (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage);
		else Reflect.deleteProperty(globalThis, 'localStorage');
	});

	it('restores a saved token while refreshing it and builds a tokenized URL', () => {
		expect(page.widgetToken()).toBe('saved-widget-token');
		expect(page.tokenBusy()).toBe(true);
		expect(page.tokenCopyDisabled()).toBe(false);
		expect(page.overlayUrl('chat')).toBe(`${location.origin}/overlay/chat#access_token=saved-widget-token`);
		page.widgetToken.set('');
		expect(page.tokenCopyDisabled()).toBe(true);
	});
});
