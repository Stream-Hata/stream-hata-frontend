import type { WidgetConfig } from '@api/widgets.service';
import type { EmotesResponse, LiveChatMessage } from '@shared/types/chat';
import { Component, computed, effect, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ChatLiveService } from '@api/chat-live.service';
import { WidgetConfigService } from '@api/widgets.service';
import { buildChatSegments } from '@shared/helpers/chat-emotes';
import { TranslatePipe } from '@shared/pipes/translate.pipe';
import { TuiIcon } from '@taiga-ui/core';
import { catchError, map, of, scan, switchMap, timer } from 'rxjs';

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

const VISIBLE_MESSAGE_LIMIT = 10;
const CHAT_FONTS: Record<string, string> = {
	system: 'var(--font-ui, system-ui, sans-serif)',
	arial: 'Arial, sans-serif',
	serif: 'Georgia, serif',
	mono: 'ui-monospace, monospace',
};
const CHAT_CSS_SELECTORS = new Set(['.chat-card', '.chat-line', '.chat-author', '.chat-text', '.chat-mention', '.chat-emote', '.chat-badges']);

function sanitizeChatCss(value: string): string {
	if (value.length > 4000 || /url\s*\(|@|expression\s*\(|behavior\s*:|-moz-binding/i.test(value)) return '';
	const css = value.replace(/\/\*[\s\S]*?\*\//g, '').trim();
	const rule = /([^{}]+)\{([^{}]*)\}/g;
	const output: string[] = [];
	let cursor = 0;
	let match: RegExpExecArray | null;
	while (true) {
		match = rule.exec(css);
		if (!match) break;
		if (css.slice(cursor, match.index).trim()) return '';
		const selectors = match[1].split(',').map((selector) => selector.trim());
		if (!selectors.length || selectors.some((selector) => !CHAT_CSS_SELECTORS.has(selector))) return '';
		const declarations = match[2].trim();
		if (/[{}<>]/.test(declarations)) return '';
		output.push(`${selectors.map((selector) => `app-chat-overlay ${selector}`).join(',')}{${declarations}}`);
		cursor = rule.lastIndex;
	}
	if (css.slice(cursor).trim()) return '';
	return output.join('\n');
}

@Component({
	imports: [TuiIcon, TranslatePipe],
	selector: 'app-chat-overlay',
	styleUrl: './chat-overlay.scss',
	templateUrl: './chat-overlay.html',
})
export class ChatOverlay {
	private readonly service = inject(ChatLiveService);
	private readonly configService = inject(WidgetConfigService);
	readonly config = toSignal(
		this.configService.watch('chat').pipe(catchError(() => of({ config: {} as WidgetConfig }))),
		{ initialValue: { config: {} as WidgetConfig } },
	);

	readonly animated = computed(() => this.config().config.chatAnimation !== false);
	readonly animationStyle = computed(() => this.config().config.chatAnimationStyle ?? (this.animated() ? 'slide' : 'none'));
	readonly showTimestamps = computed(() => this.config().config.showTimestamps !== false);
	readonly channelMode = computed(() => this.config().config.chatChannelMode === 'original' ? 'original' : 'all');
	readonly cardStyle = computed(() => {
		const config = this.config().config;
		const padding = Math.min(48, Math.max(0, Number(config.chatPadding ?? 16)));
		const fontSize = Math.min(28, Math.max(10, Number(config.chatFontSize ?? 14)));
		const family = CHAT_FONTS[config.chatFontFamily ?? 'system'] ?? CHAT_FONTS['system'];
		return {
			'--chat-padding': `${padding}px`,
			'--chat-font-size': `${fontSize}px`,
			'--chat-font-family': family,
		};
	});

	private readonly messages = toSignal(
		timer(0, 2000).pipe(
			switchMap(() =>
				this.service.recent(50, this.channelMode()).pipe(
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

	private readonly badges = toSignal(
		timer(0, 60000).pipe(switchMap(() => this.service.badges().pipe(catchError(() => of(null))))),
		{ initialValue: null as { badges: Record<string, string> } | null },
	);

	private readonly emotes = toSignal(
		timer(0, 60000).pipe(switchMap(() => this.service.emotes().pipe(catchError(() => of(null))))),
		{ initialValue: null as EmotesResponse | null },
	);

	constructor() {
		effect(() => {
			const styleId = 'streamhata-chat-widget-custom-css';
			const css = sanitizeChatCss(this.config().config.chatCustomCss ?? '');
			let style = document.getElementById(styleId) as HTMLStyleElement | null;
			if (!css) {
				style?.remove();
				return;
			}
			if (!style) {
				style = document.createElement('style');
				style.id = styleId;
				document.head.append(style);
			}
			style.textContent = css;
		});
	}

	readonly rows = computed(() =>
		this.messages().slice(-VISIBLE_MESSAGE_LIMIT).map((message) => ({
			id: message.message_id,
			author: message.author.display_name || message.author.login,
			time: Number.isNaN(Date.parse(message.sent_at)) ? '' : new Date(message.sent_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
			color: /^#[0-9a-f]{6}$/i.test(message.color?.trim() ?? '') ? message.color!.trim() : null,
			badges: message.badges ?? [],
			authorId: message.author.id,
			segments: buildChatSegments(
				message,
				this.emotes()?.sevenTV.emotes ?? {},
				this.emotes()?.twitchTemplate ??
				'https://static-cdn.jtvnw.net/emoticons/v2/%s/default/dark/2.0',
			),
		})),
	);

	badgeUrl(setId: string, version: string): string | null {
		const resolved = this.badges()?.badges[`${setId}/${version}`];

		if (resolved) {
			return resolved;
		}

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
}
