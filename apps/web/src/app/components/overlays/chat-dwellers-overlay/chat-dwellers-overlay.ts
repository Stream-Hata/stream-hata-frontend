import type { WidgetConfig } from '@api/widgets.service';
import type { LiveChatMessage } from '@shared/types/chat';
import type { Viewer } from '@shared/types/viewer';
import type { ChatDweller } from './chat-dweller.model';
import { Component, computed, DestroyRef, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ChatLiveService } from '@api/chat-live.service';
import { TwitchService } from '@api/twitch.service';
import { WidgetConfigService } from '@api/widgets.service';
import { catchError, of, switchMap, timer } from 'rxjs';
import { ChatDwellerCharacter } from './chat-dweller-character';

type ChatCommandAction = 'jump' | 'hit' | 'dance' | 'wave' | 'spin';

const FALLBACK_COLORS = ['#ff4f9a', '#8b72ff', '#35c7ff', '#48d597', '#ffb84d', '#fb6f59'];
const EMPTY_VIEWERS = { total: 0, viewers: [] as Viewer[] };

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
	private initialized = false;
	private readonly now = signal(Date.now());

	readonly config = toSignal(
		this.widgetConfig.watch('chat-dwellers').pipe(catchError(() => of({ config: {} as WidgetConfig }))),
		{ initialValue: { config: {} as WidgetConfig } },
	);

	private readonly recentMessages = toSignal(
		timer(0, 1500).pipe(
			switchMap(() => this.chat.recent(100).pipe(
				catchError(() => of(null)),
			)),
		),
		{ initialValue: null as { messages: LiveChatMessage[] } | null },
	);

	private readonly viewerState = toSignal(
		timer(0, 15000).pipe(
			switchMap(() => this.twitch.getViewers().pipe(catchError(() => of(EMPTY_VIEWERS)))),
		),
		{ initialValue: EMPTY_VIEWERS },
	);

	readonly dwellers = signal<ChatDweller[]>([]);
	readonly model = computed(() => this.config().config.dwellersModel ?? 'blob');
	readonly showNames = computed(() => this.config().config.dwellersShowNames !== false);
	readonly showMessages = computed(() => this.config().config.dwellersShowMessages !== false);
	readonly actionAnimations = computed(() => this.config().config.dwellersActionAnimations !== false);
	readonly bubbleAnimation = computed(() => this.config().config.dwellersBubbleAnimation ?? 'pop');
	readonly currentTime = this.now.asReadonly();
	readonly stageStyle = computed(() => ({
		'--dweller-scale': String(this.config().config.scale ?? 1),
		'--dweller-accent': this.config().config.accentColor ?? '#ff2ea6',
	}));

	constructor() {
		effect(() => {
			const response = this.recentMessages();

			if (!response) {
				return;
			}

			if (!this.initialized) {
				for (const message of response.messages) {
					this.seenMessageIds.add(message.message_id);
				}
				this.initialized = true;

				return;
			}

			for (const message of response.messages) {
				if (this.seenMessageIds.has(message.message_id)) {
					continue;
				}

				this.seenMessageIds.add(message.message_id);
				this.handleMessage(message);
			}

			if (this.seenMessageIds.size > 500) {
				this.seenMessageIds.clear();
				for (const message of response.messages) {
					this.seenMessageIds.add(message.message_id);
				}
			}
		});

		timer(0, 250)
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe(() => {
				const now = Date.now();
				this.now.set(now);
				const inactiveMs = Math.max(1, this.config().config.dwellersIdleMinutes ?? 10) * 60_000;
				this.dwellers.update((items) => items.filter((item) => now - item.lastSeen < inactiveMs));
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

	private handleMessage(message: LiveChatMessage): void {
		if (message.event_type || !message.author.id || !message.text.trim()) {
			return;
		}

		const login = message.author.login || message.author.id;
		const previous = this.dwellers();
		const existing = previous.find((item) => item.id === message.author.id);
		const position = existing?.position ?? this.nextPosition(login, previous);
		const now = Date.now();
		const action = this.parseAction(message.text);
		const config = this.config().config;
		const bubbleDelayMs = Math.min(30, Math.max(0, config.dwellersBubbleDelaySeconds ?? 0)) * 1000;
		const messageDurationMs = Math.max(2, config.dwellersMessageSeconds ?? 7) * 1000;
		const maxCharacters = Math.min(30, Math.max(4, config.dwellersMaxCharacters ?? 16));
		const next: ChatDweller = {
			id: message.author.id,
			login,
			name: message.author.display_name || login,
			color: message.color ?? existing?.color ?? '',
			message: message.text,
			messageVisibleAt: now + bubbleDelayMs,
			messageUntil: now + bubbleDelayMs + messageDurationMs,
			lastSeen: now,
			position,
			action: 'idle',
			actionUntil: 0,
		};
		let dwellers = previous.filter((item) => item.id !== next.id);
		dwellers.push(next);
		dwellers = dwellers
			.sort((first, second) => second.lastSeen - first.lastSeen)
			.slice(0, maxCharacters)
			.sort((first, second) => first.position - second.position);
		this.dwellers.set(dwellers);

		if (action.kind !== 'idle') {
			const actionDelayMs = Math.min(30, Math.max(0, config.dwellersActionDelaySeconds ?? 0)) * 1000;
			timer(actionDelayMs)
				.pipe(takeUntilDestroyed(this.destroyRef))
				.subscribe(() => this.applyAction(message.author.id, action.kind, action.target));
		}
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

	private parseAction(text: string): { kind: ChatDweller['action']; target?: string } {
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
				return { kind: action };
			}

			const target = /^[\s@]*([\p{L}\d_]+)/u.exec(suffix)?.[1];

			return target ? { kind: 'hit', target: target.toLowerCase() } : { kind: 'idle' };
		}

		return { kind: 'idle' };
	}

	private findViewer(dweller: ChatDweller): Viewer | undefined {
		return this.viewerState().viewers.find((viewer) =>
			viewer.userId === dweller.id || viewer.login.toLowerCase() === dweller.login.toLowerCase(),
		);
	}

	private nextPosition(login: string, dwellers: ChatDweller[]): number {
		const slots = 24;
		const occupied = new Set(dwellers.map((item) => item.position));
		const start = hash(login) % slots;

		for (let offset = 0; offset < slots; offset++) {
			const slot = (start + offset) % slots;
			const position = 4 + (slot * 92) / (slots - 1);

			if (!occupied.has(position)) {
				return position;
			}
		}

		return 50;
	}
}
