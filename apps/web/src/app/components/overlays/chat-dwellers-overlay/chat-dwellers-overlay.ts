import type { WidgetConfig } from '@api/widgets.service';
import type { LiveChatMessage } from '@shared/types/chat';
import type { ActiveChatter, Viewer, ViewerListResponse } from '@shared/types/viewer';
import type { ChatDweller } from './chat-dweller.model';
import { Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ChatLiveService } from '@api/chat-live.service';
import { TwitchService } from '@api/twitch.service';
import { WidgetConfigService } from '@api/widgets.service';
import { catchError, EMPTY, exhaustMap, of, timeout, timer } from 'rxjs';
import { ChatDwellerCharacter } from './chat-dweller-character';

type ChatCommandAction = 'jump' | 'hit' | 'dance' | 'wave' | 'spin';

const FALLBACK_COLORS = ['#ff4f9a', '#8b72ff', '#35c7ff', '#48d597', '#ffb84d', '#fb6f59'];
const BOT_LOGINS = new Set([
	'nightbot',
	'streamelements',
	'streamlabs',
	'moobot',
	'fossabot',
	'wizebot',
	'botrix',
	'sery_bot',
	'commanderroot',
	'soundalerts',
	'stay_hydrated_bot',
	'data_bot',
	'ohbot',
	'phantombot',
	'kickbot',
	'pretzelrocks',
	'creatisbot',
	'streamholics',
	'own3d',
	'own3dpro',
	'botisimo',
	'mixitupbot',
]);
const EMPTY_VIEWERS: ViewerListResponse = { total: 0, viewers: [] };

function hash(value: string): number {
	let result = 0;

	for (const character of value) {
		result = (result * 31 + character.charCodeAt(0)) >>> 0;
	}

	return result;
}

function fallbackColor(login: string): string {
	return FALLBACK_COLORS[hash(login) % FALLBACK_COLORS.length];
}

function validColor(value: string | undefined): value is string {
	return /^#[\da-f]{6}$/i.test(value?.trim() ?? '');
}

@Component({
	imports: [ChatDwellerCharacter],
	selector: 'app-chat-dwellers-overlay',
	styleUrl: './chat-dwellers-overlay.scss',
	templateUrl: './chat-dwellers-overlay.html',
})
export class ChatDwellersOverlay {
	private readonly chat = inject(ChatLiveService);
	private readonly twitch = inject(TwitchService);
	private readonly widgetConfig = inject(WidgetConfigService);
	private readonly destroyRef = inject(DestroyRef);
	private readonly seenMessageIds = new Set<string>();
	private readonly chatColors = new Map<string, string>();
	private initialized = false;
	private readonly broadcaster = signal<ActiveChatter | null>(null);
	private readonly now = signal(Date.now());

	readonly config = toSignal(
		this.widgetConfig.watch('chat-dwellers').pipe(catchError(() => of({ config: {} as WidgetConfig }))),
		{ initialValue: { config: {} as WidgetConfig } },
	);

	private readonly recentMessages = toSignal(
		timer(0, 1500).pipe(
			exhaustMap(() => this.chat.recent(100).pipe(
				timeout(10000),
				catchError(() => EMPTY),
			)),
		),
		{ initialValue: null },
	);

	private readonly viewerState = toSignal(
		timer(0, 15000).pipe(
			exhaustMap(() => this.twitch.getViewers().pipe(timeout(12000), catchError(() => EMPTY))),
		),
		{ initialValue: EMPTY_VIEWERS },
	);

	readonly dwellers = signal<ChatDweller[]>([]);
	readonly model = computed(() => this.config().config.dwellersModel ?? 'blob');
	readonly showNames = computed(() => this.config().config.dwellersShowNames !== false);
	readonly showStreamer = computed(() => this.config().config.dwellersShowStreamer !== false);
	readonly showMessages = computed(() => this.config().config.dwellersShowMessages !== false);
	readonly actionAnimations = computed(() => this.config().config.dwellersActionAnimations !== false);
	readonly bubbleAnimation = computed(() => this.config().config.dwellersBubbleAnimation ?? 'pop');
	readonly gameAbilities = computed(() => this.config().config.dwellersGameAbilities === true);
	readonly currentTime = this.now.asReadonly();
	readonly stageStyle = computed(() => ({
		'--name-color': this.config().config.dwellersNameTwitch
			? null
			: this.config().config.dwellersNameColor ?? '#f7f1ff',
		'--name-size': `${this.config().config.dwellersNameSize ?? 13}px`,
		'--name-weight': this.config().config.dwellersNameBold === false ? '400' : '700',
		'--name-bg': this.config().config.dwellersNameBackground ?? '#110e1b',
		'--name-opacity': `${this.config().config.dwellersNameOpacity ?? 78}%`,
		'--dweller-scale': String(this.config().config.scale ?? 1),
		'--dweller-accent': this.config().config.accentColor ?? '#ff2ea6',
	}));

	constructor() {
		effect(() => {
			const chatters = this.viewerState().activeChatters;
			const streamer = this.broadcaster();
			const showStreamer = this.showStreamer();

			untracked(() => {
				const roster = chatters ?? this.dwellers().map((item) => ({
					userId: item.id,
					login: item.login,
					displayName: item.name,
					isStreamer: item.isStreamer,
				}));
				const participants = streamer
					? [streamer, ...roster.filter((item) => item.userId !== streamer.userId)]
					: roster;

				this.syncActiveChatters(participants, showStreamer);
			});
		});

		effect(() => {
			const response = this.recentMessages();

			if (response) {
				untracked(() => this.receiveMessages(response.messages ?? []));
			}
		});

		timer(0, 250)
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe(() => {
				const now = Date.now();
				this.now.set(now);
			});
	}

	colorFor(dweller: ChatDweller): string {
		if (this.config().config.dwellersUseTwitchColors === false) {
			return fallbackColor(dweller.login);
		}

		return validColor(dweller.color) ? dweller.color : fallbackColor(dweller.login);
	}

	sizeFor(dweller: ChatDweller): number {
		const viewer = this.findViewer(dweller);
		const config = this.config().config;
		const minimum = 0.72;
		const maximum = 1.55;
		const value = config.dwellersSizeMode === 'points'
			? minimum + Math.log10((viewer?.channelPointsAwarded ?? 0) + 1) * 0.16
			: minimum + Math.min(viewer?.watchStreak ?? 0, 24) * 0.032;

		return Math.min(maximum, value);
	}

	levelFor(dweller: ChatDweller): number {
		const viewer = this.findViewer(dweller);

		return this.config().config.dwellersSizeMode === 'points'
			? viewer?.channelPointsAwarded ?? 0
			: viewer?.watchStreak ?? 0;
	}

	private receiveMessages(messages: LiveChatMessage[]): void {
		const now = Date.now();

		for (const message of messages) {
			const channel = message.broadcaster;
			if (channel?.id && !this.broadcaster()) {
				this.broadcaster.set({
					userId: channel.id,
					login: channel.login,
					displayName: channel.display_name || channel.login,
					isStreamer: true,
				});
			}

			const key = message.message_id || JSON.stringify([message.author.id, message.sent_at, message.text]);
			if (this.seenMessageIds.has(key)) {
				continue;
			}

			this.seenMessageIds.add(key);
			if (this.seenMessageIds.size > 500) {
				const oldest = this.seenMessageIds.values().next().value;
				if (oldest !== undefined) this.seenMessageIds.delete(oldest);
			}

			if (!this.initialized) {
				if (message.color) this.chatColors.set(message.author.id, message.color);
				const age = now - Date.parse(message.sent_at);
				if (!(age >= -5000 && age <= 10000)) continue;
			}

			this.handleMessage(message, this.initialized);
		}

		if (!this.initialized) this.applyKnownColors();
		this.initialized = true;
	}

	private handleMessage(message: LiveChatMessage, allowActions: boolean): void {
		if (message.event_type || !message.author.id || !message.text.trim()) {
			return;
		}

		const login = message.author.login || message.author.id;
		if (BOT_LOGINS.has(login.toLowerCase())) {
			return;
		}
		const previous = this.dwellers();
		if (message.color) {
			this.chatColors.set(message.author.id, message.color);
		}
		const existing = previous.find((item) => item.id === message.author.id);
		const position = existing?.position ?? 50;
		const now = Date.now();
		const action = this.parseAction(message.text);
		const config = this.config().config;
		const bubbleDelayMs = Math.min(30, Math.max(0, config.dwellersBubbleDelaySeconds ?? 0)) * 1000;
		const messageDurationMs = Math.max(2, config.dwellersMessageSeconds ?? 7) * 1000;
		const isStreamer = Boolean(message.author.id === message.broadcaster?.id || existing?.isStreamer);
		if (isStreamer && !this.showStreamer()) {
			return;
		}
		const next: ChatDweller = {
			id: message.author.id,
			login,
			name: message.author.display_name || login,
			isStreamer,
			color: message.color ?? this.chatColors.get(message.author.id) ?? existing?.color ?? '',
			message: action.command ? '' : message.text,
			messageVisibleAt: now + bubbleDelayMs,
			messageUntil: now + bubbleDelayMs + messageDurationMs,
			lastSeen: now,
			position,
			row: existing?.row ?? 0,
			action: 'idle',
			actionUntil: 0,
		};
		this.dwellers.set(existing
			? previous.map((item) => item.id === next.id ? next : item)
			: this.layoutDwellers([...previous, next]));

		if (allowActions && action.kind !== 'idle') {
			const actionDelayMs = Math.min(30, Math.max(0, config.dwellersActionDelaySeconds ?? 0)) * 1000;
			timer(actionDelayMs)
				.pipe(takeUntilDestroyed(this.destroyRef))
				.subscribe(() => this.applyAction(message.author.id, action.kind, action.target));
		}
	}

	private syncActiveChatters(chatters: ActiveChatter[], showStreamer: boolean): void {
		const existing = new Map(this.dwellers().map((dweller) => [dweller.id, dweller]));
		const visible = chatters.filter((chatter) =>
			!BOT_LOGINS.has(chatter.login.toLowerCase()) && (showStreamer || !chatter.isStreamer),
		);
		const next: ChatDweller[] = visible.map((chatter) => {
			const previous = existing.get(chatter.userId);

			return {
				id: chatter.userId,
				login: chatter.login,
				name: chatter.displayName || chatter.login,
				isStreamer: chatter.isStreamer,
				color: this.chatColors.get(chatter.userId) ?? previous?.color ?? '',
				message: previous?.message ?? '',
				messageVisibleAt: previous?.messageVisibleAt ?? 0,
				messageUntil: previous?.messageUntil ?? 0,
				lastSeen: previous?.lastSeen ?? 0,
				position: previous?.position ?? 50,
				row: previous?.row ?? 0,
				action: previous?.action ?? 'idle',
				actionUntil: previous?.actionUntil ?? 0,
			};
		});

		// Twitch may report a join after the first message.
		const ids = new Set(next.map((item) => item.id));
		for (const item of existing.values()) {
			if (!ids.has(item.id) && (showStreamer || !item.isStreamer) && Date.now() - item.lastSeen < 75000) {
				next.push(item);
			}
		}

		this.dwellers.set(this.layoutDwellers(next));
	}

	private applyKnownColors(): void {
		this.dwellers.update((dwellers) => dwellers.map((dweller) => ({
			...dweller,
			color: this.chatColors.get(dweller.id) ?? dweller.color,
		})));
	}

	private layoutDwellers(dwellers: ChatDweller[]): ChatDweller[] {
		const columns = 12;
		const lastRowSize = dwellers.length % columns || columns;

		return dwellers.map((dweller, index) => ({
			...dweller,
			position: ((index % columns) + 0.5) * 100 /
				(index >= dwellers.length - lastRowSize ? lastRowSize : columns),
			row: Math.floor(index / columns),
		}));
	}

	private applyAction(authorId: string, action: ChatDweller['action'], targetLogin?: string): void {
		const until = Date.now() + 1100;
		this.dwellers.update((items) => {
			const target = action === 'hit' && targetLogin
				? items.find((item) => item.id !== authorId &&
					(item.login.toLowerCase() === targetLogin || item.name.toLowerCase() === targetLogin))
				: undefined;

			return items.map((item) => {
				if (item.id === authorId && action === 'hit' && target) {
					return { ...item, action: 'attack', actionUntil: until };
				}

				if (item.id === authorId && action !== 'hit') {
					return { ...item, action, actionUntil: until };
				}

				if (target && item.id === target.id) {
					return { ...item, action: 'hit', actionUntil: until };
				}

				return item;
			});
		});
	}

	private parseAction(text: string): { kind: ChatDweller['action']; command?: boolean; target?: string } {
		const normalized = text.trim();
		const commands = this.config().config.dwellersCommands ?? '!jump=jump\n!hit=hit\n!dance=dance\n!wave=wave';

		for (const line of commands.split('\n')) {
			const [rawCommand, rawAction] = line.split('=', 2);
			const command = rawCommand?.trim();
			const action = rawAction?.trim().toLowerCase() as ChatCommandAction | undefined;

			if (!command?.startsWith('!') || !action || !['jump', 'hit', 'dance', 'wave', 'spin'].includes(action)) {
				continue;
			}

			const suffix = normalized.slice(command.length).trim();
			if (normalized.toLowerCase() !== command.toLowerCase() &&
				!normalized.toLowerCase().startsWith(`${command.toLowerCase()} `)) {
				continue;
			}

			if (action !== 'hit') {
				return { kind: action, command: true };
			}

			const target = /^[\s@]*([\p{L}\d_]+)/u.exec(suffix)?.[1];

			return { kind: target ? 'hit' : 'idle', command: true, target: target?.toLowerCase() };
		}

		if (this.gameAbilities()) {
			const game = this.viewerState().currentGame?.trim().toLowerCase();
			const rules = this.config().config.dwellersGameAbilityRules ?? '';

			for (const line of rules.split('\n')) {
				const [rawGame, rawAction] = line.split('=', 2);
				const gameMatch = rawGame?.trim().toLowerCase();
				const action = rawAction?.trim().toLowerCase() as ChatCommandAction | undefined;

				if (game && gameMatch && game.includes(gameMatch) && action &&
					['jump', 'dance', 'wave', 'spin'].includes(action)) {
					return { kind: action };
				}
			}
		}

		return { kind: 'idle' };
	}

	private findViewer(dweller: ChatDweller): Viewer | undefined {
		return this.viewerState().viewers.find((viewer) =>
			viewer.userId === dweller.id || viewer.login.toLowerCase() === dweller.login.toLowerCase(),
		);
	}
}
