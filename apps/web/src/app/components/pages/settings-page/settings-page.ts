import type { AccountInfo } from '@api/accounts.service';
import type { TranslationKey } from '@api/i18n.service';
import type { NotificationKind } from '@api/notification-center.service';
import type { SystemAlertRule } from '@api/system-alert-settings.service';
import type { RecoveryBlob } from '@shared/crypto/recovery';
import type { NotifySettings } from '@shared/types/stream';
import { Component, computed, DestroyRef, inject, Injector, model, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AccountsService } from '@api/accounts.service';
import { AppLockService } from '@api/app-lock.service';
import { AppSettingsService } from '@api/app-settings.service';
import { AutoClipsService } from '@api/auto-clips.service';
import { ChatJuryService } from '@api/chat-jury.service';
import { DesktopUpdateService } from '@api/desktop-update.service';
import { DonationsService } from '@api/donations.service';
import { I18nService } from '@api/i18n.service';
import { IntegrationsService } from '@api/integrations.service';
import { MessagingIdentityService } from '@api/messaging-identity.service';
import { MessagingService } from '@api/messaging.service';
import { NotificationCenterService } from '@api/notification-center.service';
import { OnboardingService } from '@api/onboarding.service';
import { MetricsService, NetworkService } from '@api/ops.services';
import { QuietHoursService } from '@api/quiet-hours.service';
import { RoleService } from '@api/role.service';
import { SettingsTransferService } from '@api/settings-transfer.service';
import { NotifyService } from '@api/stream.services';
import { SystemAlertSettingsService } from '@api/system-alert-settings.service';
import { SystemAlertsService } from '@api/system-alerts.service';
import { TwitchService } from '@api/twitch.service';
import { WelcomeService } from '@api/welcome.service';
import { decryptRecovery, encryptRecovery } from '@shared/crypto/recovery';
import { contrastRatio } from '@shared/helpers/color';
import { signalControl } from '@shared/helpers/form-control';
import { openOAuthInSystemBrowser } from '@shared/helpers/open-oauth-in-system-browser';
import { TranslatePipe } from '@shared/pipes/translate.pipe';
import {
	TuiButton,
	TuiCheckbox,
	TuiDialog,
	TuiDropdown,
	TuiIcon,
	TuiInput,
	tuiItemsHandlersProvider,
	TuiSelectLike,
	TuiSlider,
	TuiTextfield,
} from '@taiga-ui/core';
import {
	TuiBadge,
	TuiButtonCopy,
	TuiDataListWrapper,
	TuiInputColor,
	TuiInputFiles,
	TuiInputFilesDirective,
	TuiSegmented,
	TuiSwitch,
	TuiTabs,
	TuiTextarea,
} from '@taiga-ui/kit';
import { catchError, firstValueFrom, map, of, switchMap, timer } from 'rxjs';

type Section =
	| 'about'
	| 'general'
	| 'appearance'
	| 'twitch'
	| 'jury'
	| 'widgets'
	| 'telegram'
	| 'notifications'
	| 'systemAlerts'
	| 'accounts'
	| 'security'
	| 'accessibility'
	| 'integrations'
	| 'network';

const SELECT_LABELS: Record<string, { ru: string; en: string }> = {
	ru: { ru: 'Русский', en: 'Russian' },
	en: { ru: 'Английский', en: 'English' },
	msk: { ru: 'UTC+3 · Москва', en: 'UTC+3 · Moscow' },
	london: { ru: 'UTC+0 · Лондон', en: 'UTC+0 · London' },
	ny: { ru: 'UTC−5 · Нью-Йорк', en: 'UTC−5 · New York' },
	15: { ru: '15 секунд', en: '15 seconds' },
	30: { ru: '30 секунд', en: '30 seconds' },
	60: { ru: '60 секунд', en: '60 seconds' },
	5: { ru: '5 голосов', en: '5 votes' },
	10: { ru: '10 голосов', en: '10 votes' },
	25: { ru: '25 голосов', en: '25 votes' },
};

const SECTION_DEFS: { id: Section; labelKey: TranslationKey; icon: string }[] = [
	{ id: 'general', labelKey: 'settings.general', icon: '@tui.globe' },
	{ id: 'appearance', labelKey: 'settings.appearance', icon: '@tui.palette' },
	{ id: 'twitch', labelKey: 'settings.twitch', icon: 'twitch' },
	{ id: 'jury', labelKey: 'settings.jury', icon: '@tui.messages-square' },
	{ id: 'widgets', labelKey: 'settings.widgets', icon: '@tui.blocks' },
	{ id: 'telegram', labelKey: 'settings.telegram', icon: '@tui.send' },
	{ id: 'notifications', labelKey: 'settings.notifications', icon: '@tui.bell' },
	{ id: 'systemAlerts', labelKey: 'settings.systemAlerts', icon: '@tui.activity' },
	{ id: 'accounts', labelKey: 'settings.accounts', icon: '@tui.users' },
	{ id: 'security', labelKey: 'settings.security', icon: '@tui.lock' },
	{ id: 'integrations', labelKey: 'settings.integrations', icon: '@tui.plug' },
	{ id: 'accessibility', labelKey: 'settings.accessibility', icon: '@tui.accessibility' },
	{ id: 'network', labelKey: 'settings.network', icon: '@tui.wifi' },
	{ id: 'about', labelKey: 'settings.about', icon: '@tui.info' },
];

@Component({
	imports: [
		FormsModule,
		ReactiveFormsModule,
		RouterLink,
		TuiBadge,
		TuiButton,
		TuiCheckbox,
		TuiButtonCopy,
		TuiDataListWrapper,
		TuiDialog,
		TuiDropdown,
		TuiIcon,
		TuiInput,
		TuiInputColor,
		TuiInputFiles,
		TuiInputFilesDirective,
		TuiSegmented,
		TuiSelectLike,
		TuiSlider,
		TuiSwitch,
		TuiTabs,
		TuiTextarea,
		TuiTextfield,
		TranslatePipe,
	],
	selector: 'app-settings-page',
	providers: [
		tuiItemsHandlersProvider({
			stringify: signal((value: string) => {
				const language = typeof document !== 'undefined' && document.documentElement.lang === 'en' ? 'en' : 'ru';
				return SELECT_LABELS[value]?.[language] ?? value;
			}),
		}),
	],
	styleUrl: './settings-page.scss',
	templateUrl: './settings-page.html',
})
export default class SettingsPage {
	readonly i18n = inject(I18nService);
	readonly onboarding = inject(OnboardingService);
	readonly desktopUpdate = inject(DesktopUpdateService);
	readonly rollbackConfirmOpen = model(false);

	confirmRollback(): void {
		this.rollbackConfirmOpen.set(false);
		void this.desktopUpdate.rollback();
	}

	private readonly injector = inject(Injector);
	private readonly welcomeService = inject(WelcomeService);
	readonly desktop =
		navigator.userAgent.includes('NamelessStreamHataDesktop') || '__TAURI_INTERNALS__' in window;

	readonly section = signal<Section>('general');
	readonly language = this.i18n.language;
	readonly languageControl = signalControl(this.language, this.injector);

	readonly labels = computed(() => ({
		title: this.i18n.t('settings.title'),
		subtitle: this.i18n.t('settings.subtitle'),
		general: this.i18n.t('settings.general'),
		language: this.i18n.t('settings.language'),
		languageHint: this.i18n.t('settings.languageHint'),
		timezone: this.i18n.t('settings.timezone'),
		autoOpen: this.i18n.t('settings.autoOpen'),
		autoOpenHint: this.i18n.t('settings.autoOpenHint'),
		reset: this.i18n.t('settings.reset'),
		resetAll: this.i18n.t('settings.resetAll'),
		network: this.i18n.t('settings.network'),
		proxy: this.i18n.t('settings.proxy'),
		proxyHint: this.i18n.t('settings.proxyHint'),
		metrics: this.i18n.t('settings.metrics'),
	}));

	readonly sections = computed(() =>
		SECTION_DEFS.map((item) => ({ ...item, label: this.i18n.t(item.labelKey) })),
	);

	readonly activeIndex = computed(() =>
		Math.max(
			0,
			this.sections().findIndex((item) => item.id === this.section()),
		),
	);

	/* General */
	readonly timezone = signal('msk');
	readonly timezoneControl = signalControl(this.timezone, this.injector);
	readonly languageValues = computed(() => {
		this.i18n.language();
		return ['ru', 'en'];
	});

	readonly timezoneValues = computed(() => {
		this.i18n.language();
		return ['msk', 'london', 'ny'];
	});

	readonly durationValues = computed(() => {
		this.i18n.language();
		return ['15', '30', '60'];
	});

	readonly quorumValues = computed(() => {
		this.i18n.language();
		return ['5', '10', '25'];
	});

	readonly autoOpen = signal(true);
	readonly autoOpenControl = signalControl(this.autoOpen, this.injector);

	readonly appSettings = inject(AppSettingsService);
	readonly systemAlerts = inject(SystemAlertSettingsService);
	private readonly settingsTransfer = inject(SettingsTransferService);
	readonly autoClips = inject(AutoClipsService);
	readonly appLock = inject(AppLockService);
	readonly quietHours = inject(QuietHoursService);
	readonly notificationCenter = inject(NotificationCenterService);
	readonly notificationKinds = computed<{ id: NotificationKind; label: string }[]>(() => [
		{ id: 'message', label: this.i18n.t('settings.kindMessages') },
		{ id: 'monitor', label: this.i18n.t('settings.kindMonitoring') },
		{ id: 'clip', label: this.i18n.t('settings.kindClips') },
		{ id: 'suggestion', label: this.i18n.t('settings.kindGameRequests') },
		{ id: 'system', label: this.i18n.t('settings.kindSystem') },
	]);

	private readonly accountsService = inject(AccountsService);
	private readonly messagingIdentity = inject(MessagingIdentityService);
	private readonly messaging = inject(MessagingService);
	readonly recoveryPassword = signal('');
	readonly recoveryStatus = signal('');
	readonly recoveryBusy = signal(false);
	readonly accounts = signal<AccountInfo[]>([]);
	readonly accountStatus = signal('');
	readonly lockPin = signal('');
	readonly lockStatus = signal('');
	readonly autoClipTypes = computed(() => [
		{ id: 'raid', label: this.i18n.t('settings.clipRaids') },
		{ id: 'subscribe', label: this.i18n.t('settings.clipSubscriptions') },
		{ id: 'donation', label: this.i18n.t('settings.clipDonations') },
		{ id: 'cheer', label: this.i18n.t('settings.clipBits') },
	]);

	readonly role = inject(RoleService);
	private readonly systemAlertsRuntime = inject(SystemAlertsService);
	readonly alertTestStatus = signal('');
	readonly saved = signal(false);
	readonly backgroundImage = this.appSettings.backgroundImage;
	readonly backgroundFileControl = new FormControl<File | null>(null);
	readonly characterFileControl = new FormControl<File | null>(null);
	readonly welcomeEnabled = signal(true);
	readonly welcomeMessages = signal<string[]>([]);
	readonly welcomeText = signal('');
	readonly welcomeFileControl = new FormControl<File | null>(null);
	readonly welcomeSaved = signal(false);

	disableVirusMode(): void {
		void this.onboarding.disableVirusMode();
	}

	onBackgroundFile(file: File | null): void {
		if (!file || !file.type.startsWith('image/')) {
			return;
		}

		const reader = new FileReader();
		reader.onload = () => {
			const image = new Image();
			image.onload = () => {
				const max = 1920;
				const scale = Math.min(1, max / Math.max(image.width, image.height));
				const canvas = document.createElement('canvas');
				canvas.width = Math.round(image.width * scale);
				canvas.height = Math.round(image.height * scale);
				const context = canvas.getContext('2d');
				context?.drawImage(image, 0, 0, canvas.width, canvas.height);
				this.appSettings.backgroundImage.set(canvas.toDataURL('image/jpeg', 0.82));
			};
			image.src = String(reader.result);
		};
		reader.readAsDataURL(file);
	}

	clearBackground(): void {
		this.appSettings.backgroundImage.set('');
	}

	saveJury(): void {
		if (!this.juryLoaded) {
			return;
		}

		this.chatJury
			.saveSettings({
				enabled: this.juryEnabled(),
				duration_seconds: Number(this.duration()),
				min_confidence: this.threshold() / 100,
			})
			.subscribe({ error: () => undefined });
	}

	saveSettings(): void {
		this.appSettings.saveNow().subscribe(() => {
			this.saved.set(true);
			setTimeout(() => this.saved.set(false), 1800);
		});
	}

	readonly characterIndex = computed(() =>
		['warrant', 'cat', 'custom'].indexOf(this.appSettings.idleCharacter()),
	);

	setCharacter(index: number): void {
		const character = (['warrant', 'cat', 'custom'] as const)[index] ?? 'warrant';
		this.appSettings.idleCharacter.set(character);
	}

	onCharacterFile(file: File | null): void {
		if (!file || !file.type.startsWith('image/')) {
			return;
		}

		const reader = new FileReader();
		reader.onload = () => {
			this.appSettings.customCharacter.set(String(reader.result));
			this.appSettings.idleCharacter.set('custom');
		};
		reader.readAsDataURL(file);
	}

	summonCat(): void {
		window.dispatchEvent(new Event('streamhata-cat-summon'));
	}

	toggleIdleCat(): void {
		this.appSettings.idleCat.update((value) => !value);
	}

	toggleSidebarHeader(): void {
		this.appSettings.showSidebarHeader.update((value) => !value);
	}

	setSidebarHeader(value: boolean): void {
		this.appSettings.showSidebarHeader.set(value);
	}

	onVirusSwitch(): void {
		if (!this.onboarding.virusMode()) {
			return;
		}

		try {
			this.appSettings.saveNow().subscribe();
		} catch {
			// Settings are still persisted locally.
		}

		void this.onboarding.disableVirusMode();
	}

	/* Appearance */
	readonly theme = this.appSettings.theme;
	readonly density = this.appSettings.density;
	readonly fontScale = this.appSettings.fontScale;
	readonly accent = this.appSettings.accent;
	readonly accentDraft = signal(this.appSettings.accent());
	readonly donationError = signal('');
	readonly accentDraftControl = signalControl(this.accentDraft, this.injector);
	readonly searchHotkey = this.appSettings.searchHotkey;
	readonly searchHotkeyControl = signalControl(this.searchHotkey, this.injector);
	readonly searchHotkeyValues = ['both', 'ctrl+f', 'alt+k', 'ctrl+k'];
	readonly searchHotkeyLabels = computed(() => [
		this.i18n.t('settings.hotkeyBoth'),
		this.i18n.t('settings.hotkeyCtrlF'),
		this.i18n.t('settings.hotkeyAltK'),
		this.i18n.t('settings.hotkeyCtrlK'),
	]);

	readonly accentError = signal(false);
	readonly accentPresets = ['#FF2EA6', '#22E0FF', '#FFE14D', '#2EE6A8', '#7C5CFF', '#FF8A3D'];
	readonly accentDraftContrast = computed(() =>
		contrastRatio(this.accentDraft(), '#0F0817').toFixed(1),
	);

	readonly themeIndex = computed(() => ['dark', 'light', 'system'].indexOf(this.theme()));
	readonly densityIndex = computed(() => ['compact', 'default'].indexOf(this.density()));

	/* Jury */
	readonly threshold = signal(60);
	readonly juryEnabled = signal(true);
	readonly duration = signal('30');
	readonly durationControl = signalControl(this.duration, this.injector);
	readonly quorum = signal('10');
	readonly quorumControl = signalControl(this.quorum, this.injector);

	/* Widgets */
	readonly autoWidgets = signal(true);
	readonly autoWidgetsControl = signalControl(this.autoWidgets, this.injector);
	readonly showBrand = signal(true);
	readonly showBrandControl = signalControl(this.showBrand, this.injector);

	/* Notifications */
	readonly notifyVotes = signal(true);
	readonly notifyVotesControl = signalControl(this.notifyVotes, this.injector);
	readonly notifyEvents = signal(true);
	readonly notifyEventsControl = signalControl(this.notifyEvents, this.injector);
	readonly notifyWidgetErrors = signal(true);
	readonly notifyWidgetErrorsControl = signalControl(this.notifyWidgetErrors, this.injector);
	readonly digest = signal(true);
	readonly digestControl = signalControl(this.digest, this.injector);
	readonly emailChannel = signal(false);
	readonly emailChannelControl = signalControl(this.emailChannel, this.injector);
	readonly discordChannel = signal(false);
	readonly discordChannelControl = signalControl(this.discordChannel, this.injector);
	readonly notifyEnabled = signal(false);
	readonly notifyEnabledControl = signalControl(this.notifyEnabled, this.injector);
	readonly discordWebhook = signal('');
	readonly telegramToken = signal('');
	readonly telegramChatId = signal('');
	readonly notifySaved = signal(false);
	readonly notifyError = signal<string | null>(null);
	readonly proxyUrl = signal('');
	readonly proxyEnabled = signal(false);
	readonly proxyEnabledControl = signalControl(this.proxyEnabled, this.injector);
	readonly networkSaved = signal(false);
	readonly metricsSent = signal(false);

	private readonly destroyRef = inject(DestroyRef);
	private readonly notify = inject(NotifyService);
	private readonly network = inject(NetworkService);
	private readonly metricsService = inject(MetricsService);
	private readonly chatJury = inject(ChatJuryService);
	private juryLoaded = false;
	private readonly twitchService = inject(TwitchService);
	readonly twitch = toSignal(
		timer(0, 30000).pipe(
			switchMap(() => this.twitchService.login().pipe(catchError(() => of(null)))),
		),
		{ initialValue: null },
	);

	readonly twitchConnected = computed(() => Boolean(this.twitch()?.valid));
	readonly twitchName = computed(() => this.twitch()?.user?.displayName ?? this.i18n.t('settings.notConnectedShort'));
	readonly twitchFollowers = computed(() => this.twitch()?.state?.followers ?? 0);
	readonly twitchSubscribers = computed(() => this.twitch()?.state?.subscribers ?? 0);
	readonly metrics = toSignal(
		timer(0, 10000).pipe(
			switchMap(() => this.metricsService.get().pipe(catchError(() => of(null)))),
		),
		{ initialValue: null },
	);

	private currentNotify: NotifySettings | null = null;
	private notifyLoaded = false;

	constructor() {
		const requested = inject(ActivatedRoute).snapshot.queryParamMap.get('section');

		if (requested && SECTION_DEFS.some((item) => item.id === requested)) {
			this.section.set(requested as Section);
		}

		this.network
			.get()
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe({
				next: (settings) => {
					this.proxyUrl.set(settings.proxyUrl);
					this.proxyEnabled.set(settings.enabled);
				},
				error: () => undefined,
			});

		this.chatJury
			.getSettings()
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe({
				next: (settings) => {
					this.juryEnabled.set(settings.enabled);
					this.threshold.set(Math.round(settings.min_confidence * 100));
					this.duration.set(String(settings.duration_seconds));
					this.juryLoaded = true;
				},
				error: () => undefined,
			});

		this.notify
			.settings()
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe({
				next: (settings) => this.applyNotify(settings),
				error: () => undefined,
			});

		this.accentDraftControl.valueChanges
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe((value) => this.setAccent(value));

		this.digestControl.valueChanges
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe(() => this.saveNotify());

		this.durationControl.valueChanges
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe(() => this.saveJury());

		this.notifyEnabledControl.valueChanges
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe(() => this.saveNotify());

		this.backgroundFileControl.valueChanges
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe((file) => this.onBackgroundFile(file));

		this.characterFileControl.valueChanges
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe((file) => this.onCharacterFile(file));

		this.welcomeService
			.get()
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe({
				next: (config) => {
					this.welcomeEnabled.set(config.enabled);
					this.welcomeMessages.set(config.messages);
					this.welcomeText.set(config.messages.join('\n'));
				},
				error: () => undefined,
			});

		this.welcomeFileControl.valueChanges
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe((file) => this.onWelcomeFile(file));
	}

	onWelcomeDrop(event: DragEvent): void {
		event.preventDefault();
		const file = event.dataTransfer?.files?.[0];

		if (file) {
			this.welcomeFileControl.setValue(file);
		}
	}

	onWelcomeFile(file: File | null): void {
		if (!file) return;

		const reader = new FileReader();
		reader.onload = () => {
			const lines = String(reader.result ?? '')
				.split(/\r?\n/)
				.map((line) => line.trim())
				.filter(Boolean);
			if (!lines.length) return;
			const next = [...this.welcomeMessages(), ...lines];
			this.welcomeMessages.set(next);
			this.welcomeText.set(next.join('\n'));
		};
		reader.readAsText(file);
	}

	saveWelcome(): void {
		const messages = this.welcomeText()
			.split(/\r?\n/)
			.map((line) => line.trim())
			.filter(Boolean);
		this.welcomeService.save({ enabled: this.welcomeEnabled(), messages }).subscribe({
			next: (config) => {
				this.welcomeMessages.set(config.messages);
				this.welcomeText.set(config.messages.join('\n'));
				this.welcomeSaved.set(true);
				setTimeout(() => this.welcomeSaved.set(false), 1800);
			},
			error: () => undefined,
		});
	}

	private applyNotify(settings: NotifySettings): void {
		if (this.notifyLoaded) {
			return;
		}

		this.notifyLoaded = true;
		this.currentNotify = settings;
		this.notifyEnabled.set(settings.enabled);
		this.discordWebhook.set(settings.discordWebhook);
		this.telegramToken.set(settings.telegramToken);
		this.telegramChatId.set(settings.telegramChatId);
		this.digest.set(settings.digest);
	}

	saveNotify(): void {
		const current = this.currentNotify;

		if (!current) {
			return;
		}

		this.notify
			.save({
				...current,
				enabled: this.notifyEnabled(),
				discordWebhook: this.discordWebhook(),
				telegramToken: this.telegramToken(),
				telegramChatId: this.telegramChatId(),
				digest: this.digest(),
			})
			.subscribe((settings) => {
				this.currentNotify = settings;
				this.notifySaved.set(true);

				timer(1500)
					.pipe(takeUntilDestroyed(this.destroyRef))
					.subscribe(() => this.notifySaved.set(false));
			});
	}

	testNotify(): void {
		this.notifyError.set(null);
		this.notify.test().subscribe({
			next: () => this.flash(this.notifySaved),
			error: (response) =>
				this.notifyError.set(response.error?.error ?? this.i18n.t('settings.detail.errorSendMessage')),
		});
	}

	loadTelegramChats(): void {
		this.notifyError.set(null);
		this.notify.chats().subscribe({
			next: (response) => {
				if (response.chats.length === 1) {
					this.telegramChatId.set(String(response.chats[0].id));
				} else if (response.chats.length > 1) {
					this.telegramChatId.set(String(response.chats[0].id));
				} else {
					this.notifyError.set(this.i18n.t('settings.errorTelegramNoChats'));
				}
			},
			error: (response) =>
				this.notifyError.set(response.error?.error ?? this.i18n.t('settings.errorTelegramChats')),
		});
	}

	saveNetwork(): void {
		this.network
			.save({ proxyUrl: this.proxyUrl(), enabled: this.proxyEnabled() })
			.subscribe(() => this.flash(this.networkSaved));
	}

	testNetwork(): void {
		this.network.test().subscribe();
	}

	sendMetrics(): void {
		this.metricsService.sendTelegram().subscribe(() => this.flash(this.metricsSent));
	}

	private flash(flag: import('@angular/core').WritableSignal<boolean>): void {
		flag.set(true);

		timer(1500)
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe(() => flag.set(false));
	}

	/* Accessibility */
	readonly reducedMotion = this.appSettings.reducedMotion;
	readonly reducedMotionControl = signalControl(this.reducedMotion, this.injector);
	readonly highContrast = this.appSettings.highContrast;
	readonly highContrastControl = signalControl(this.highContrast, this.injector);
	readonly textSize = this.appSettings.textSize;
	readonly textSizeIndex = computed(() => ['s', 'm', 'l'].indexOf(this.textSize()));

	/* Интеграции */
	private readonly integrationsService = inject(IntegrationsService);
	private readonly donationsService = inject(DonationsService);
	readonly donationAlertsState = toSignal(
		timer(0, 5000).pipe(
			switchMap(() =>
				this.donationsService.getSnapshot().pipe(
					map(
						(snapshot) =>
							snapshot.providers.find((provider) => provider.name === 'donationalerts') ?? null,
					),
					catchError(() => of(null)),
				),
			),
		),
		{ initialValue: null },
	);

	readonly webhookProviders = ['kofi', 'donationto', 'donatestream', 'donatepay', 'generic'];

	readonly integrations = toSignal(
		timer(0, 5000).pipe(
			switchMap(() =>
				this.integrationsService.list().pipe(
					map((response) => response.integrations),
					catchError(() => of([])),
				),
			),
		),
		{ initialValue: [] },
	);

	private readonly integrationOverrides = signal<Record<string, boolean>>({});
	readonly integrationRows = computed(() =>
		this.integrations().map((integration) => ({
			...integration,
			enabled: this.integrationOverrides()[integration.id] ?? integration.enabled,
		})),
	);

	toggleIntegration(id: string, event: Event): void {
		this.integrationsService.setEnabled(id, this.check(event)).subscribe();
	}

	toggleIntegrationValue(id: string, enabled: boolean): void {
		this.integrationOverrides.update((state) => ({ ...state, [id]: enabled }));
		this.integrationsService.setEnabled(id, enabled).subscribe({
			next: (integration) => {
				this.integrationOverrides.update((state) => ({ ...state, [id]: integration.enabled }));
			},
			error: () => {
				this.integrationOverrides.update((state) => {
					const next = { ...state };
					delete next[id];

					return next;
				});
			},
		});
	}

	webhookUrl(provider: string): string {
		return this.integrationsService.webhookUrl(provider);
	}

	connectDonationAlerts(): void {
		this.donationError.set('');
		this.donationsService.getDonationAlertsAuthUrl().subscribe({
			next: ({ url }) => openOAuthInSystemBrowser(url),
			error: (response) =>
				this.donationError.set(response.error?.error ?? this.i18n.t('settings.errorDonationAlerts')),
		});
	}

	setAccent(value: string): void {
		if (!value) {
			return;
		}

		this.accentDraft.set(value);
		this.accentError.set(!this.appSettings.tryAccent(value));
	}

	fixAccent(): void {
		this.appSettings.applyNearestAccent(this.accentDraft());
		this.accentDraft.set(this.appSettings.accent());
		this.accentError.set(false);
	}

	setTheme(index: number): void {
		this.theme.set((['dark', 'light', 'system'] as const)[index] ?? 'dark');
	}

	setDensity(index: number): void {
		this.density.set(index === 0 ? 'compact' : 'default');
	}

	connectTwitch(): void {
		this.twitchService.connect();
	}

	disconnectTwitch(): void {
		this.twitchService.disconnect().subscribe(() => location.assign('/login'));
	}

	setTextSize(index: number): void {
		this.textSize.set((['s', 'm', 'l'] as const)[index] ?? 'm');
	}

	check(event: Event): boolean {
		return (event.target as HTMLInputElement).checked;
	}

	value(event: Event): string {
		return (event.target as HTMLSelectElement).value;
	}

	updateAlertThreshold(rule: SystemAlertRule, event: Event): void {
		const value = Number((event.target as HTMLInputElement).value);

		if (Number.isFinite(value)) {
			this.systemAlerts.update(rule.id, { threshold: value });
		}
	}

	async reloadAccounts(): Promise<void> {
		this.accounts.set(await this.accountsService.list());
	}

	addAccount(): void {
		this.twitchService.connect(`${location.origin}/app/settings`, true);
	}

	async switchAccount(login: string): Promise<void> {
		this.accountStatus.set(this.i18n.t('settings.statusSwitchingAccount'));
		await this.accountsService.switch(login);
	}

	async removeAccount(login: string): Promise<void> {
		await this.accountsService.remove(login);
		await this.reloadAccounts();
		this.accountStatus.set(this.i18n.t('settings.statusAccountRemoved'));
	}

	async saveRecovery(): Promise<void> {
		const password = this.recoveryPassword();

		if (password.length < 8) {
			this.recoveryStatus.set(this.i18n.t('settings.errorPasswordMin8'));
			return;
		}
		this.recoveryBusy.set(true);
		try {
			const identity = await this.messagingIdentity.ensure();

			if (!identity) {
				this.recoveryStatus.set(this.i18n.t('settings.errorDesktopOnly'));
				return;
			}
			await firstValueFrom(
				this.messaging.saveRecovery(await encryptRecovery(identity, password)),
			);
			this.recoveryStatus.set(this.i18n.t('settings.statusBackupSaved'));
		} catch {
			this.recoveryStatus.set(this.i18n.t('settings.errorBackupSave'));
		} finally {
			this.recoveryBusy.set(false);
		}
	}

	async restoreRecovery(): Promise<void> {
		const password = this.recoveryPassword();

		if (!password) {
			this.recoveryStatus.set(this.i18n.t('settings.errorBackupPasswordRequired'));
			return;
		}
		this.recoveryBusy.set(true);
		try {
			const blob = await firstValueFrom(
				this.messaging.recovery(),
			) as unknown as RecoveryBlob;
			const identity = await decryptRecovery(blob, password);

			await this.messagingIdentity.save(identity);
			this.recoveryStatus.set(this.i18n.t('settings.statusKeysRestored'));
		} catch {
			this.recoveryStatus.set(this.i18n.t('settings.errorBackupRestore'));
		} finally {
			this.recoveryBusy.set(false);
		}
	}

	setLockPin(): void {
		void this.appLock.setPin(this.lockPin()).then((ok) => {
			this.lockStatus.set(ok ? this.i18n.t('settings.statusPinSet') : this.i18n.t('settings.errorPinMin4'));
			if (ok) {
				this.lockPin.set('');
			}
		});
	}

	disableLock(): void {
		this.appLock.disable();
		this.lockStatus.set(this.i18n.t('settings.statusPinDisabled'));
	}

	lockNow(): void {
		this.appLock.lockNow();
	}

	exportSettings(): void {
		this.settingsTransfer.export();
	}

	importSettings(event: Event): void {
		const file = (event.target as HTMLInputElement).files?.[0];

		if (file) {
			void this.settingsTransfer.import(file).catch(() => undefined);
		}
	}

	testSystemNotification(): void {
		this.alertTestStatus.set(this.i18n.t('settings.statusSending'));
		void this.systemAlertsRuntime
			.testNotification()
			.then((ok) =>
				this.alertTestStatus.set(
					ok ? this.i18n.t('settings.statusNotificationSent') : this.i18n.t('settings.errorDesktopNotificationsOnly'),
				),
			)
			.catch((error) =>
				this.alertTestStatus.set(
					`${this.i18n.t('settings.detail.errorSendingPrefix')} ${error instanceof Error ? error.message : String(error)}`,
				),
			);
	}

	updateAlertMessage(rule: SystemAlertRule, event: Event): void {
		this.systemAlerts.update(rule.id, {
			message: (event.target as HTMLInputElement).value,
		});
	}

	selectSection(index: number): void {
		this.section.set(this.sections()[index]?.id ?? 'general');
	}
}
