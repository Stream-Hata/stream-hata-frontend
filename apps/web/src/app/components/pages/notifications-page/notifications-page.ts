import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AlertsService } from '@api/alerts.service';
import { I18nService } from '@api/i18n.service';
import { NotificationCenterService } from '@api/notification-center.service';
import { TranslatePipe } from '@shared/pipes/translate.pipe';
import { TuiButton, TuiIcon } from '@taiga-ui/core';

interface Notice {
	id: string;
	icon: string;
	tone: string;
	title: string;
	time: string;
	unread: boolean;
}

const DATE_FORMAT: Intl.DateTimeFormatOptions = {
	day: 'numeric',
	month: 'short',
	hour: '2-digit',
	minute: '2-digit',
};

const TYPE_META: Record<string, { icon: string; tone: string; labelKey: string }> = {
	follow: { icon: '@tui.user-plus', tone: 'cyan', labelKey: 'notifications.follow' },
	subscribe: { icon: '@tui.star', tone: 'magenta', labelKey: 'notifications.subscribe' },
	gift: { icon: '@tui.gift', tone: 'yellow', labelKey: 'notifications.gift' },
	resub: { icon: '@tui.refresh-cw', tone: 'magenta', labelKey: 'notifications.resub' },
	cheer: { icon: '@tui.zap', tone: 'green', labelKey: 'notifications.cheer' },
	raid: { icon: '@tui.users', tone: 'cyan', labelKey: 'notifications.raid' },
	hype_train: { icon: '@tui.train-front', tone: 'yellow', labelKey: 'notifications.hypeTrain' },
	goal: { icon: '@tui.target', tone: 'purple', labelKey: 'notifications.goal' },
	stream_online: { icon: '@tui.radio', tone: 'green', labelKey: 'notifications.streamOnline' },
	login: { icon: '@tui.log-in', tone: 'green', labelKey: 'notifications.login' },
	streak: { icon: '@tui.flame', tone: 'yellow', labelKey: 'notifications.streak' },
	system: { icon: '@tui.bell', tone: 'purple', labelKey: 'notifications.system' },
	stream_offline: { icon: '@tui.radio', tone: 'neutral', labelKey: 'notifications.streamOffline' },
};

function formatTime(value: string, locale: string): string {
	const date = new Date(value);

	return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString(locale === 'en' ? 'en-US' : 'ru-RU', DATE_FORMAT);
}

@Component({
	imports: [RouterLink, TuiButton, TuiIcon, TranslatePipe],
	selector: 'app-notifications-page',
	styleUrl: './notifications-page.scss',
	templateUrl: './notifications-page.html',
})
export default class NotificationsPage {
	private readonly i18n = inject(I18nService);
	private readonly alertsService = inject(AlertsService);
	private readonly center = inject(NotificationCenterService);
	private readonly alerts = this.alertsService.state;

	readonly notices = computed<Notice[]>(() =>
		(this.alerts()?.events ?? []).map((event) => {
			const meta = TYPE_META[event.type] ?? {
				icon: '@tui.bell',
				tone: 'purple',
				labelKey: 'notifications.event',
			};

			return {
				id: event.id,
				icon: meta.icon,
				tone: meta.tone,
				title: `${this.i18n.t(meta.labelKey as never)}${event.username ? ` · ${event.username}` : ''}`,
				time: formatTime(event.createdAt, this.i18n.language()),
				unread: !this.alertsService.isRead(event.id),
			};
		}),
	);

	readonly systemNotices = computed(() => this.center.items());
	readonly hasUnread = computed(
		() => this.alertsService.unreadCount() > 0 || this.center.unread() > 0,
	);

	markAllRead(): void {
		this.alertsService.markAllRead();
		this.center.markAllRead();
	}

	clearSystem(): void {
		this.center.clear();
	}

	formatNoticeTime(value: string): string {
		return formatTime(value, this.i18n.language());
	}
}
