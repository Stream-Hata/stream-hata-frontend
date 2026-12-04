import type { HttpErrorResponse } from '@angular/common/http';
import type { WidgetConfig } from '@api/widgets.service';
import type { RouletteConfig } from '@shared/types/roulette';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { I18nService } from '@api/i18n.service';
import { RouletteService } from '@api/roulette.service';
import { TwitchService } from '@api/twitch.service';
import { WidgetConfigService, WidgetsService } from '@api/widgets.service';
import { TranslatePipe } from '@shared/pipes/translate.pipe';
import { DEFAULT_ROULETTE_CONFIG } from '@shared/types/roulette';
import { TuiButton, TuiIcon, TuiLink } from '@taiga-ui/core';
import { TuiBadge, TuiButtonCopy, TuiSwitch } from '@taiga-ui/kit';
import { Timer } from '../../hotbar/timer/timer';
import { AlertPreview } from '../../widgets/alert-preview/alert-preview';
import { HotbarPreview } from '../../widgets/hotbar-preview/hotbar-preview';
import { JuryPreview } from '../../widgets/jury-preview/jury-preview';
import { MiniWheel } from '../../widgets/mini-wheel/mini-wheel';
import { SystemStatsWidget } from '../../widgets/system-stats-widget/system-stats-widget';
import {
	loadSystemWidgetConfig,
	systemWidgetUrl,
} from '../../widgets/system-stats-widget/system-widget-config';
import { TimerPreview } from '../../widgets/timer-preview/timer-preview';

const WIDGET_TOKEN_KEY = 'nsh.obs-widget-access-token';

@Component({
	imports: [
		Timer,
		RouterLink,
		TuiBadge,
		TuiButton,
		TuiButtonCopy,
		TuiIcon,
		TuiLink,
		TuiSwitch,
		AlertPreview,
		HotbarPreview,
		JuryPreview,
		MiniWheel,
		SystemStatsWidget,
		TimerPreview,
		TranslatePipe,
	],
	selector: 'app-widgets-page',
	styleUrl: './widgets-page.scss',
	templateUrl: './widgets-page.html',
})
export default class WidgetsPage {
	readonly i18n = inject(I18nService);
	private readonly widgets = inject(WidgetsService);
	private readonly widgetConfig = inject(WidgetConfigService);
	private readonly roulette = inject(RouletteService);
	private readonly twitch = inject(TwitchService);
	private readonly destroyRef = inject(DestroyRef);

	readonly desktop =
		navigator.userAgent.includes('NamelessStreamHataDesktop') || '__TAURI_INTERNALS__' in window;

	readonly systemEnabled = signal(true);
	readonly systemUrl = signal(systemWidgetUrl(loadSystemWidgetConfig()));
	readonly state = signal<Record<string, boolean>>({});
	readonly channelId = signal('');
	readonly widgetToken = signal('');
	readonly tokenCopyDisabled = computed(() => !this.widgetToken());
	readonly tokenBusy = signal(false);
	readonly tokenError = signal('');
	readonly hotbarConfig = signal<WidgetConfig>({});
	readonly rouletteConfig = signal<RouletteConfig>(DEFAULT_ROULETTE_CONFIG);

	constructor() {
		this.initSystem();
		this.twitch.login().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
			next: (profile) => {
				if (!profile.valid || !profile.user?.twitchId) return;
				const channelId = profile.user.twitchId;
				this.channelId.set(channelId);
				this.restoreWidgetToken(channelId);
				this.createWidgetToken();
			},
			error: () => this.tokenError.set('Войди в Twitch, чтобы настроить доступ OBS.'),
		});

		this.widgetConfig
			.get('hotbar')
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe({
				next: (response) => this.hotbarConfig.set(response.config),
				error: () => undefined,
			});

		this.roulette
			.config()
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe({
				next: (config) => this.rouletteConfig.set(config),
				error: () => undefined,
			});

		this.widgets
			.get()
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe((response) => this.state.set(response.widgets));
	}

	private tokenStorageKey(channelId: string): string {
		return `${WIDGET_TOKEN_KEY}:${channelId}`;
	}

	private restoreWidgetToken(channelId: string): void {
		try {
			const token = localStorage.getItem(this.tokenStorageKey(channelId));
			if (token) this.widgetToken.set(token);
		} catch {
			this.tokenError.set('Не удалось прочитать токен из этого браузера.');
		}
	}

	createWidgetToken(): void {
		const channelId = this.channelId();
		if (!channelId) {
			this.tokenError.set('Войди в Twitch, чтобы создать токен.');
			return;
		}
		this.tokenBusy.set(true);
		this.tokenError.set('');
		this.widgets
			.createAccessToken()
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe({
				next: ({ token }) => {
					try {
						localStorage.setItem(this.tokenStorageKey(channelId), token);
					} catch {
						this.tokenError.set('Не удалось сохранить токен в этом браузере.');
					}
					this.widgetToken.set(token);
				},
				error: (error: HttpErrorResponse) => {
					const message = error.status === 401
						? this.i18n.t('widgetsPage.tokenAuthError')
						: error.status >= 500
							? this.i18n.t('widgetsPage.tokenServerError')
							: this.i18n.t('widgetsPage.tokenRequestError', { status: error.status || '—' });
					this.tokenError.set(message);
					this.tokenBusy.set(false);
				},
				complete: () => this.tokenBusy.set(false),
			});
	}

	revokeWidgetToken(): void {
		const channelId = this.channelId();
		if (!channelId) return;
		this.tokenBusy.set(true);
		this.tokenError.set('');
		this.widgets
			.revokeAccessToken()
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe({
				next: () => {
					try {
						localStorage.removeItem(this.tokenStorageKey(channelId));
					} catch {
					// The token was revoked on the backend.
					}
					this.widgetToken.set('');
				},
				error: () => {
					this.tokenError.set('Не удалось отозвать токен.');
					this.tokenBusy.set(false);
				},
				complete: () => this.tokenBusy.set(false),
			});
	}

	private initSystem(): void {
		const internals = (window as unknown as Record<string, unknown>)['__TAURI_INTERNALS__'] as
			{ invoke?: (command: string) => Promise<unknown> } | undefined;

		if (!internals?.invoke) {
			return;
		}

		void internals
			.invoke('system_widget_enabled')
			.then((enabled) => this.systemEnabled.set(Boolean(enabled)));
	}

	toggleSystem(enabled: boolean): void {
		this.systemEnabled.set(enabled);
		const internals = (window as unknown as Record<string, unknown>)['__TAURI_INTERNALS__'] as
			| { invoke?: (command: string, args?: Record<string, unknown>) => Promise<unknown> }
			| undefined;

		void internals?.invoke?.('set_system_widget_enabled', { enabled });
	}

	isEnabled(kind: string): boolean {
		return this.state()[kind] ?? false;
	}

	toggle(kind: string, enabled: boolean): void {
		this.state.update((state) => ({ ...state, [kind]: enabled }));
		this.widgets
			.set(kind, enabled)
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe((response) => this.state.set(response.widgets));
	}

	overlayUrl(kind: string): string {
		const token = this.widgetToken();
		return `${location.origin}/overlay/${kind}${token ? `#access_token=${encodeURIComponent(token)}` : ''}`;
	}
}
