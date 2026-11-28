import type { StreamEvent } from '@api/events.service';
import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { StreamEventsService } from '@api/events.service';
import { DOWNLOAD_URL } from '@shared/config';
import { openDesktopAppOrDownload } from '@shared/helpers/open-desktop-app';
import { TuiIcon, TuiLink } from '@taiga-ui/core';
import { TuiBadge } from '@taiga-ui/kit';
import { catchError, of } from 'rxjs';

const TYPE_LABELS: Record<string, string> = {
	custom: 'Событие',
	jury: 'Чат-жюри',
	achievement: 'Достижение',
	timer: 'Таймер',
	donation: 'Донат',
};

@Component({
	imports: [RouterLink, TuiBadge, TuiIcon, TuiLink],
	selector: 'app-public-events-page',
	template: `
		<div class="public-page">
			<header class="games-public-header">
				<div class="games-public-header-inner">
					<a class="games-public-brand" href="https://streamhata.rdpctd.dev/">Nameless StreamHata</a>
					<nav class="games-public-nav" aria-label="Основная навигация">
						<a routerLink="/games">Игры</a>
						<a routerLink="/events" aria-current="page">События</a>
						<a routerLink="/faq">FAQ</a>
					</nav>
					<a class="games-public-app-link" [href]="downloadUrl" (click)="openDesktopApp($event)">Открыть приложение</a>
				</div>
			</header>

			<div class="container">
				<section class="events-hero">
					<span class="eyebrow">Календарь</span>
					<h1 class="jk-display">События канала</h1>
					<p class="jk-body-sm jk-muted">
						Запланированные эфиры, турниры, голосования и активности сообщества.
					</p>
				</section>

				<div class="events-grid">
					@for (event of events().events; track event.id) {
						<article class="jk-card event-card">
							<div class="event-head">
								<span appearance="info" tuiBadge>{{ typeLabel(event.type) }}</span>
								<span class="jk-caption">{{ dateLabel(event.startsAt) }}</span>
							</div>
							<h2 class="jk-h4">{{ event.title }}</h2>
							<div class="event-foot">
								<span appearance="neutral" tuiBadge>{{ statusLabel(event.status) }}</span>
								<a routerLink="/app/events" tuiLink>Открыть в панели</a>
							</div>
						</article>
					} @empty {
						<div class="jk-card jk-empty">
							<tui-icon icon="@tui.calendar-x" />
							<span>Пока нет запланированных событий</span>
						</div>
					}
				</div>
			</div>
		</div>
	`,
	styles: `
		.games-public-header {
			position: sticky;
			top: 0;
			z-index: 100;
			border-bottom: 1px solid var(--border-divider);
			background: color-mix(in hsl, var(--surface-base) 90%, transparent);
			backdrop-filter: blur(18px);
		}

		.games-public-header-inner {
			display: flex;
			gap: var(--space-lg);
			align-items: center;
			justify-content: space-between;
			width: 100%;
			max-width: 1440px;
			min-height: 64px;
			margin: 0 auto;
			padding: var(--space-sm) var(--space-xl);
		}

		.games-public-brand,
		.games-public-app-link {
			color: var(--text-primary);
			font-weight: 700;
			text-decoration: none;
			white-space: nowrap;
		}

		.games-public-nav {
			display: flex;
			gap: var(--space-lg);
			align-items: center;
		}

		.games-public-nav a {
			color: var(--text-secondary);
			text-decoration: none;
		}

		.games-public-nav a:hover,
		.games-public-nav a[aria-current="page"] {
			color: var(--accent-primary);
		}

		.games-public-app-link {
			color: var(--accent-primary);
		}

		.events-hero {
			padding: 48px 0 24px;
		}

		.events-grid {
			display: grid;
			grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
			gap: 16px;
		}

		.event-card {
			display: flex;
			gap: 10px;
			flex-direction: column;
			padding: 20px;
		}

		.event-head,
		.event-foot {
			display: flex;
			justify-content: space-between;
			gap: 12px;
			align-items: center;
		}

		.event-head {
			color: var(--text-secondary);
		}

		@media (width <= 640px) {
			.games-public-header-inner {
				gap: var(--space-sm);
				flex-wrap: wrap;
				padding-inline: var(--space-md);
			}

			.games-public-nav {
				order: 3;
				justify-content: center;
				width: 100%;
			}

			.games-public-app-link {
				margin-left: auto;
			}
		}
	`,
})
export default class PublicEventsPage {
	private readonly service = inject(StreamEventsService);
	readonly downloadUrl = DOWNLOAD_URL;

	openDesktopApp(event: MouseEvent): void {
		event.preventDefault();
		openDesktopAppOrDownload(DOWNLOAD_URL);
	}

	readonly events = toSignal(
		this.service.list().pipe(catchError(() => of({ events: [] as StreamEvent[] }))),
		{ initialValue: { events: [] as StreamEvent[] } },
	);

	typeLabel(type: string): string {
		return TYPE_LABELS[type] ?? type;
	}

	statusLabel(status: string): string {
		const labels: Record<string, string> = {
			planned: 'Запланировано',
			active: 'Идёт сейчас',
			done: 'Завершено',
		};

		return labels[status] ?? status;
	}

	dateLabel(value?: string): string {
		if (!value) {
			return 'Дата уточняется';
		}

		const date = new Date(value);

		return Number.isNaN(date.getTime())
			? 'Дата уточняется'
			: date.toLocaleString('ru-RU', {
				day: 'numeric',
				month: 'long',
				hour: '2-digit',
				minute: '2-digit',
			});
	}
}
