import type { ElementRef } from '@angular/core';
import type { EmotesResponse, LiveChatMessage } from '@shared/types/chat';
import type { ChatUserProfile } from '../../chat/user-profile-dialog/user-profile-dialog';
import { Component, computed, effect, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { ChatLiveService } from '@api/chat-live.service';
import { PointsService } from '@api/engagement.services';
import { I18nService } from '@api/i18n.service';
import { ModerationService } from '@api/moderation.service';
import { TwitchService } from '@api/twitch.service';
import { chatEmoteOptions, filterChatEmotes, insertChatEmote } from '@shared/helpers/chat-emote-picker';
import { buildChatSegments } from '@shared/helpers/chat-emotes';
import { TranslatePipe } from '@shared/pipes/translate.pipe';
import { TuiButton, TuiDialogService, TuiIcon, TuiInput, TuiTextfield } from '@taiga-ui/core';
import { TuiSwitch } from '@taiga-ui/kit';
import { catchError, firstValueFrom, map, of, scan, switchMap, timer } from 'rxjs';
import { UserProfileDialog } from '../../chat/user-profile-dialog/user-profile-dialog';
import { FeatureStatusNotice } from '../../ui/feature-status-notice';
import { UnstableBadge } from '../../ui/unstable-badge/unstable-badge';

interface ChatMessageStyle {
	layout: 'classic' | 'bubble';
	density: 'comfortable' | 'compact';
	fontSize: 'small' | 'normal' | 'large';
	showTimestamps: boolean;
	showBadges: boolean;
	highlightMentions: boolean;
}

const CHAT_STYLE_KEY = 'streamhata.chat-message-style.v1';
const DEFAULT_CHAT_STYLE: ChatMessageStyle = {
	layout: 'classic',
	density: 'comfortable',
	fontSize: 'normal',
	showTimestamps: true,
	showBadges: true,
	highlightMentions: true,
};

function readChatMessageStyle(): ChatMessageStyle {
	try {
		const saved = localStorage.getItem(CHAT_STYLE_KEY);
		if (!saved) return DEFAULT_CHAT_STYLE;
		const value = JSON.parse(saved) as Partial<ChatMessageStyle>;
		return {
			layout: value.layout === 'bubble' ? 'bubble' : 'classic',
			density: value.density === 'compact' ? 'compact' : 'comfortable',
			fontSize: value.fontSize === 'small' || value.fontSize === 'large' ? value.fontSize : 'normal',
			showTimestamps: value.showTimestamps !== false,
			showBadges: value.showBadges !== false,
			highlightMentions: value.highlightMentions !== false,
		};
	} catch {
		return DEFAULT_CHAT_STYLE;
	}
}

const BADGE_IMAGES: Record<string, string> = {
	broadcaster: '5527c58c-fb7d-422d-b71b-f309dcb85cc1',
	moderator: '3267646d-33f0-4b17-b3df-f923a41db1d0',
	vip: 'b817aba4-fad8-49e2-b88a-7cc744dfa6ec',
	subscriber: '5d9f2208-5dd8-11e7-8513-2ff4adfae661',
	premium: 'bbbe0db0-a598-423e-86d0-f9fb98ca1933',
	partner: 'd12a2e27-16f6-41d0-ab77-b780518f00a3',
	staff: 'd97c37bd-a6f5-4c38-8f57-4e4bef88af34',
};

const BADGE_LABELS: Record<string, string> = {
	broadcaster: 'Стример',
	moderator: 'Модератор',
	vip: 'VIP',
	subscriber: 'Подписчик',
	premium: 'Prime',
	partner: 'Партнёр Twitch',
	staff: 'Сотрудник Twitch',
};

@Component({
	imports: [TuiButton, TuiIcon, TuiInput, TuiSwitch, TuiTextfield, TranslatePipe, UnstableBadge, FeatureStatusNotice],
	selector: 'app-chat-page',
	styleUrl: './chat-page.scss',
	templateUrl: './chat-page.html',
})
export default class ChatPage {
	private readonly service = inject(ChatLiveService);
	private readonly dialogs = inject(TuiDialogService);
	private readonly twitch = inject(TwitchService);
	readonly i18n = inject(I18nService);
	private readonly points = inject(PointsService);
	private readonly moderation = inject(ModerationService);
	private readonly route = inject(ActivatedRoute);

	readonly draft = signal('');
	readonly target = signal(this.route.snapshot.queryParamMap.get('target') ?? '');
	readonly sending = signal(false);
	readonly sendError = signal('');
	readonly autoTranslation = signal(false);
	readonly messageStyle = signal<ChatMessageStyle>(readChatMessageStyle());
	readonly appearanceOpen = signal(false);
	readonly translationSaving = signal(false);

	readonly messages = toSignal(
		timer(0, 2000).pipe(
			switchMap(() =>
				this.service.recent(100).pipe(
					map((response) => response.messages),
					catchError(() => of(null)),
				),
			),
			scan(
				(previous, messages) => messages ?? previous,
				[] as LiveChatMessage[],
			),
		),
		{ initialValue: [] as LiveChatMessage[] },
	);

	readonly emotes = toSignal(
		timer(0, 60000).pipe(switchMap(() => this.service.emotes().pipe(catchError(() => of(null))))),
		{ initialValue: null as EmotesResponse | null },
	);

	readonly emoteCount = computed(() => Object.keys(this.emotes()?.sevenTV.emotes ?? {}).length);

	readonly emoteQuery = signal('');
	readonly emoteStrip = computed(() => chatEmoteOptions(this.emotes()?.sevenTV.emotes ?? {}));
	readonly filteredEmotes = computed(() => filterChatEmotes(this.emoteStrip(), this.emoteQuery()));

	private readonly scroller = viewChild<ElementRef<HTMLDivElement>>('scroller');
	private readonly messageInput = viewChild<ElementRef<HTMLInputElement>>('messageInput');

	constructor() {
		this.service.translationSetting().subscribe({
			next: ({ enabled }) => this.autoTranslation.set(enabled),
			error: () => this.autoTranslation.set(false),
		});
		effect(() => {
			this.messages();

			const element = this.scroller()?.nativeElement;

			if (!element) {
				return;
			}

			queueMicrotask(() => {
				element.scrollTop = element.scrollHeight;
			});
		});
	}

	setAutoTranslation(event: Event): void {
		const enabled = (event.target as HTMLInputElement).checked;
		const previous = this.autoTranslation();
		this.autoTranslation.set(enabled);
		this.translationSaving.set(true);
		this.service.setTranslationEnabled(enabled).subscribe({
			next: ({ enabled: saved }) => {
				this.autoTranslation.set(saved);
				this.translationSaving.set(false);
			},
			error: () => {
				this.autoTranslation.set(previous);
				this.translationSaving.set(false);
			},
		});
	}

	toggleAppearance(): void {
		this.appearanceOpen.update((open) => !open);
	}

	setMessageStyle<K extends keyof ChatMessageStyle>(key: K, value: ChatMessageStyle[K]): void {
		this.messageStyle.update((current) => {
			const next = { ...current, [key]: value };
			try {
				localStorage.setItem(CHAT_STYLE_KEY, JSON.stringify(next));
			} catch {
				// Keep the current session usable when browser storage is unavailable.
			}
			return next;
		});
	}

	insertEmote(name: string): void {
		const input = this.messageInput()?.nativeElement;
		const result = insertChatEmote(
			this.draft(),
			input?.selectionStart ?? this.draft().length,
			input?.selectionEnd ?? this.draft().length,
			name,
		);
		this.draft.set(result.draft);
		queueMicrotask(() => {
			const messageInput = this.messageInput()?.nativeElement;
			messageInput?.focus();
			messageInput?.setSelectionRange(result.caret, result.caret);
		});
	}

	send(): void {
		const text = this.draft().trim();

		if (!text || this.sending()) {
			return;
		}
		this.sending.set(true);
		this.sendError.set('');
		this.service.send(text, this.target().trim()).subscribe({
			next: () => {
				this.draft.set('');
				this.sending.set(false);
			},
			error: (error) => {
				this.sendError.set(error?.error ?? 'Не удалось отправить сообщение в Twitch-чат');
				this.sending.set(false);
			},
		});
	}

	segments(message: LiveChatMessage) {
		return buildChatSegments(
			message,
			this.emotes()?.sevenTV.emotes ?? {},
			this.emotes()?.twitchTemplate ??
			'https://static-cdn.jtvnw.net/emoticons/v2/%s/default/dark/2.0',
		);
	}

	async openProfile(message: LiveChatMessage): Promise<void> {
		const [viewers, points, moderation] = await Promise.all([
			firstValueFrom(this.twitch.getViewers().pipe(catchError(() => of({ total: 0, viewers: [] })))),
			firstValueFrom(this.points.getState().pipe(catchError(() => of(null)))),
			firstValueFrom(this.moderation.getState().pipe(catchError(() => of(null)))),
		]);

		const viewer = viewers.viewers.find((item) => item.userId === message.author.id);
		const wallet = points?.top.find((item) => item.userId === message.author.id);
		const authorMessages = this.messages().filter((item) => item.author.id === message.author.id);
		const lastMessage = authorMessages[authorMessages.length - 1];
		const logs = (moderation?.log ?? []).filter(
			(entry) => entry.user === (message.author.display_name || message.author.login),
		);

		const profile: ChatUserProfile = {
			userId: message.author.id,
			login: message.author.login,
			displayName: message.author.display_name || message.author.login,
			streak: viewer?.watchStreak ?? 0,
			firstSeenAt: viewer?.firstSeenAt ?? '',
			lastSeenAt: viewer?.lastSeenAt ?? '',
			balance: wallet?.balance ?? 0,
			messages: authorMessages.length,
			lastMessage: lastMessage?.text ?? '',
			lastMessageId: lastMessage?.message_id ?? '',
			logs,
		};

		this.dialogs
			.open(UserProfileDialog, { label: 'Профиль зрителя', size: 'm', data: profile })
			.subscribe();
	}

	isBroadcaster(message: LiveChatMessage): boolean {
		return message.author.id === message.broadcaster.id;
	}

	authorColor(message: LiveChatMessage): string | null {
		const color = message.color?.trim() ?? '';

		return /^#[0-9a-f]{6}$/i.test(color) ? color : null;
	}

	badgeUrl(setId: string): string | null {
		const image = BADGE_IMAGES[setId];

		return image ? `https://static-cdn.jtvnw.net/badges/v1/${image}/2` : null;
	}

	badgeIcon(setId: string): string {
		if (setId === 'broadcaster') return '@tui.crown';
		if (setId === 'moderator') return '@tui.shield';
		if (setId === 'vip') return '@tui.gem';
		if (setId.startsWith('subscriber')) return '@tui.star';
		if (setId === 'premium') return '@tui.zap';
		if (setId === 'partner') return '@tui.badge-check';
		if (setId === 'staff') return '@tui.wrench';

		return '@tui.badge';
	}

	badgeLabel(setId: string): string {
		return BADGE_LABELS[setId] ?? setId;
	}

	badgeClass(setId: string): string {
		if (setId.startsWith('subscriber')) return 'badge-subscriber';
		if (setId in BADGE_LABELS) return `badge-${setId}`;
		return 'badge-other';
	}

	badgeColor(setId: string): string {
		const colors: Record<string, string> = {
			broadcaster: '#ff5577',
			moderator: '#35c981',
			vip: '#d45bff',
			subscriber: '#b899ff',
			premium: '#a875ff',
			partner: '#54b8ff',
			staff: '#ffc34d',
		};

		return colors[setId] ?? (setId.startsWith('subscriber') ? colors['subscriber'] : '#a8b2c7');
	}

	time(value: string): string {
		const date = new Date(value);

		return Number.isNaN(date.getTime())
			? ''
			: date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
	}
}
