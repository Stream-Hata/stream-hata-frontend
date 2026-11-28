import type { TelegramButton, TelegramCommand } from '@shared/types/automation';
import type { NotifySettings } from '@shared/types/stream';
import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CommandsService } from '@api/commands.service';
import { I18nService } from '@api/i18n.service';
import { NotifyService } from '@api/stream.services';
import { TwitchService } from '@api/twitch.service';
import { TranslatePipe } from '@shared/pipes/translate.pipe';
import {
	TuiTable,
	TuiTableTbody,
	TuiTableTd,
	TuiTableTh,
	TuiTableThead,
} from '@taiga-ui/addon-table';
import { TuiButton, TuiInput, TuiTextfield } from '@taiga-ui/core';
import { TuiSwitch } from '@taiga-ui/kit';

@Component({
	imports: [
		RouterLink,
		TuiButton,
		TuiInput,
		TuiSwitch,
		TuiTable,
		TuiTableTbody,
		TuiTableTd,
		TuiTableTh,
		TuiTableThead,
		TuiTextfield,
		TranslatePipe,
	],
	selector: 'app-telegram-bot-page',
	styleUrl: './telegram-bot-page.scss',
	templateUrl: './telegram-bot-page.html',
})
export default class TelegramBotPage {
	readonly i18n = inject(I18nService);
	private readonly commandsService = inject(CommandsService);
	private readonly notify = inject(NotifyService);
	private readonly twitch = inject(TwitchService);
	readonly twitchName = signal('');

	readonly settings = signal<NotifySettings | null>(null);
	readonly commands = signal<TelegramCommand[]>([]);
	readonly chats = signal<{ id: number; title?: string; username?: string }[]>([]);
	readonly newChatId = signal('');
	readonly status = signal('');
	readonly editingId = signal<string | null>(null);
	readonly command = signal('/start');
	readonly response = signal('');
	readonly enabled = signal(true);
	readonly buttons = signal<TelegramButton[]>([]);

	constructor() {
		this.load();
	}

	load(): void {
		this.notify.settings().subscribe((settings) => {
			this.settings.set(settings);
			if (!settings.telegramChatIds?.length && settings.telegramChatId) {
				this.settings.set({ ...settings, telegramChatIds: [settings.telegramChatId] });
			}
		});
		this.reloadCommands();
		this.twitch.login().subscribe((profile) => this.twitchName.set(profile?.user?.username ?? ''));
	}

	reloadCommands(): void {
		this.commandsService.telegramCommands().subscribe(({ commands }) => {
			this.commands.set(commands ?? []);
		});
	}

	updateSettings(field: keyof NotifySettings, value: string | boolean): void {
		const current = this.settings();

		if (current) {
			this.settings.set({ ...current, [field]: value });
		}
	}

	addChatID(id = this.newChatId()): void {
		const value = id.trim();
		const current = this.settings();

		if (!value || !current) {
			return;
		}

		const ids = [...(current.telegramChatIds ?? []), value].filter(
			(item, index, list) => list.indexOf(item) === index,
		);
		this.settings.set({ ...current, telegramChatId: ids[0] ?? '', telegramChatIds: ids });
		this.newChatId.set('');
	}

	addActiveChats(): void {
		this.notify.chats().subscribe({
			next: ({ chats }) => {
				this.chats.set(chats);
				for (const chat of chats) {
					this.addChatID(chat.id.toString());
				}
			},
			error: () => this.status.set(this.i18n.t('telegramBotPage.activeChatsError')),
		});
	}

	removeChatID(id: string): void {
		const current = this.settings();

		if (!current) {
			return;
		}

		const ids = (current.telegramChatIds ?? []).filter((item) => item !== id);
		this.settings.set({ ...current, telegramChatId: ids[0] ?? '', telegramChatIds: ids });
	}

	saveSettings(): void {
		const current = this.settings();

		if (!current) {
			return;
		}

		current.telegramOwnerLogin = this.twitchName();
		this.notify.save(current).subscribe({
			next: (settings) => {
				this.settings.set(settings);
				this.status.set(this.i18n.t('telegramBotPage.settingsSaved'));
			},
			error: () => this.status.set(this.i18n.t('telegramBotPage.settingsError')),
		});
	}

	loadChats(): void {
		this.notify.chats().subscribe({
			next: ({ chats }) => this.chats.set(chats),
			error: () => this.status.set(this.i18n.t('telegramBotPage.chatsError')),
		});
	}

	test(): void {
		this.notify.test().subscribe({
			next: () => this.status.set(this.i18n.t('telegramBotPage.testSent')),
			error: () => this.status.set(this.i18n.t('telegramBotPage.testError')),
		});
	}

	edit(item: TelegramCommand): void {
		this.editingId.set(item.id);
		this.command.set(item.command);
		this.response.set(item.response);
		this.enabled.set(item.enabled);
		this.buttons.set([...(item.buttons ?? [])]);
	}

	reset(): void {
		this.editingId.set(null);
		this.command.set('/start');
		this.response.set('');
		this.enabled.set(true);
		this.buttons.set([]);
	}

	addButton(): void {
		this.buttons.update((items) => [...items, { text: '', url: '' }]);
	}

	updateButton(index: number, field: keyof TelegramButton, event: Event): void {
		const value = (event.target as HTMLInputElement).value;

		this.buttons.update((items) =>
			items.map((item, itemIndex) => (itemIndex === index ? { ...item, [field]: value } : item)),
		);
	}

	removeButton(index: number): void {
		this.buttons.update((items) => items.filter((_, itemIndex) => itemIndex !== index));
	}

	save(): void {
		if (!this.command().trim()) {
			this.status.set(this.i18n.t('telegramBotPage.commandRequired'));
			return;
		}

		this.commandsService
			.saveTelegramCommand({
				id: this.editingId() ?? undefined,
				command: this.command().trim(),
				response: this.response(),
				enabled: this.enabled(),
				buttons: this.buttons().filter((item) => item.text.trim() && item.url?.trim()),
			})
			.subscribe({
				next: () => {
					this.status.set(this.i18n.t('telegramBotPage.commandSaved'));
					this.reset();
					this.reloadCommands();
					this.twitch.login().subscribe((profile) => this.twitchName.set(profile?.user?.username ?? ''));
				},
				error: () => this.status.set(this.i18n.t('telegramBotPage.commandError')),
			});
	}

	remove(id: string): void {
		this.commandsService.removeTelegramCommand(id).subscribe(() => this.reloadCommands());
	}
}
