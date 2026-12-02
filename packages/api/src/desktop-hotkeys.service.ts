import { inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AppSettingsService } from './app-settings.service';
import { MusicService } from './music.service';
import { ObsService } from './stream.services';
import { TwitchService } from './twitch.service';

@Injectable({ providedIn: 'root' })
export class DesktopHotkeysService {
	readonly capturing = signal<'pause' | 'next' | 'rewind' | 'undoRewind' | null>(null);
	readonly hotkeyError = signal('');
	readonly hotkeyErrorDetail = signal('');
	private readonly settings = inject(AppSettingsService);
	private readonly music = inject(MusicService);
	private readonly obs = inject(ObsService);
	private readonly twitch = inject(TwitchService);
	private started = false;
	private registeredMusicShortcuts: string[] = [];
	private shortcutQueue: Promise<void> = Promise.resolve();

	start(): void {
		if (this.started) {
			return;
		}
		this.started = true;
		void this.syncGlobalShortcuts();
		document.addEventListener('keydown', (event) => {
			const capture = this.capturing();
			if (capture) {
				event.preventDefault();
				event.stopPropagation();
				if (event.key === 'Escape') {
					this.capturing.set(null);
					void this.syncGlobalShortcuts();
					return;
				}
				const shortcut = this.encodeShortcut(event);
				if (shortcut) {
					const otherShortcuts = this.hotkeyEntries()
						.filter(([action]) => action !== capture)
						.map(([, setting]) => setting());
					if (otherShortcuts.includes(shortcut)) {
						this.hotkeyError.set('musicPage.shortcutConflict');
						return;
					}
					this.hotkeyError.set('');
					this.hotkeyEntries().find(([action]) => action === capture)?.[1].set(shortcut);
					this.capturing.set(null);
					void this.syncGlobalShortcuts();
				}
				return;
			}
			if (this.isEditableTarget(event.target)) return;
			const shortcut = this.encodeShortcut(event);
			if (shortcut && this.registeredMusicShortcuts.includes(shortcut)) return;
			if (!event.repeat && shortcut === this.settings.musicPauseHotkey()) {
				event.preventDefault();
				this.music.control('toggle').subscribe({ error: () => undefined });
				return;
			}
			if (!event.repeat && shortcut === this.settings.musicNextHotkey()) {
				event.preventDefault();
				this.music.control('next').subscribe({ error: () => undefined });
				return;
			}
			if (!event.repeat && shortcut === this.settings.musicRewindHotkey()) {
				event.preventDefault();
				this.music.control('rewind').subscribe({ error: () => undefined });
				return;
			}
			if (!event.repeat && shortcut === this.settings.musicUndoRewindHotkey()) {
				event.preventDefault();
				this.music.control('undo-rewind').subscribe({ error: () => undefined });
				return;
			}
			if (!event.ctrlKey || !event.altKey || event.repeat) {
				return;
			}
			const key = event.key.toLowerCase();
			if (key === 'c') {
				event.preventDefault();
				this.clip();
			} else if (key === 'u') {
				event.preventDefault();
				void this.mute();
			} else if (key === 's') {
				event.preventDefault();
				void this.nextScene();
			}
		});
	}

	capture(action: 'pause' | 'next' | 'rewind' | 'undoRewind'): void {
		this.hotkeyError.set('');
		this.hotkeyErrorDetail.set('');
		this.capturing.set(action);
		void this.releaseGlobalShortcuts();
	}

	shortcutLabel(shortcut: string): string {
		return shortcut
			.replaceAll('Super', 'Meta')
			.replaceAll('ArrowRight', '→')
			.replaceAll('ArrowLeft', '←')
			.replaceAll('ArrowUp', '↑')
			.replaceAll('ArrowDown', '↓')
			.replaceAll('Key', '')
			.replaceAll('Digit', '');
	}

	private encodeShortcut(event: KeyboardEvent): string | null {
		const key = event.code.replace(/^Key/, '').replace(/^Digit/, '');
		if (!key || key === 'ControlLeft' || key === 'ControlRight' || key === 'AltLeft' || key === 'AltRight' || key === 'ShiftLeft' || key === 'ShiftRight' || key === 'MetaLeft' || key === 'MetaRight') {
			return null;
		}
		const modifiers = [
			event.ctrlKey ? 'Ctrl' : '',
			event.altKey ? 'Alt' : '',
			event.shiftKey ? 'Shift' : '',
			event.metaKey ? 'Super' : '',
		].filter(Boolean);
		if (!modifiers.length) return null;
		return [...modifiers, key].join('+');
	}

	private syncGlobalShortcuts(): Promise<void> {
		const task = this.shortcutQueue.then(() => this.applyGlobalShortcuts());
		this.shortcutQueue = task.catch(() => undefined);
		return task;
	}

	private async applyGlobalShortcuts(): Promise<void> {
		const internals = window as unknown as { __TAURI_INTERNALS__?: { invoke?: unknown } };
		if (typeof internals.__TAURI_INTERNALS__?.invoke !== 'function') return;
		this.hotkeyError.set('');
		this.hotkeyErrorDetail.set('');
		try {
			const plugin = await import('@tauri-apps/plugin-global-shortcut');
			await this.unregisterGlobalShortcuts(plugin);
			const entries = this.hotkeyEntries();
			if (new Set(entries.map(([, setting]) => setting())).size !== entries.length) {
				this.hotkeyError.set('musicPage.shortcutConflict');
				return;
			}
			const commandByAction = { pause: 'toggle', next: 'next', rewind: 'rewind', undoRewind: 'undo-rewind' } as const;
			const actions = new Map(entries.map(([action, setting]) => [setting(), commandByAction[action]]));
			const failures: string[] = [];
			for (const [shortcut, action] of actions) {
				try {
					await plugin.register(shortcut, (event) => {
						if (event.state === 'Pressed') {
							this.music.control(action).subscribe({ error: () => undefined });
						}
					});
					this.registeredMusicShortcuts.push(shortcut);
				} catch (error: unknown) {
					failures.push(`${shortcut}: ${this.registrationErrorMessage(error)}`);
				}
			}
			if (failures.length) {
				this.hotkeyError.set('musicPage.shortcutRegistrationError');
				this.hotkeyErrorDetail.set(failures.join('\n'));
			}
		} catch (error: unknown) {
			this.hotkeyError.set('musicPage.shortcutRegistrationError');
			this.hotkeyErrorDetail.set(this.registrationErrorMessage(error));
		}
	}

	private hotkeyEntries() {
		return [
			['pause', this.settings.musicPauseHotkey],
			['next', this.settings.musicNextHotkey],
			['rewind', this.settings.musicRewindHotkey],
			['undoRewind', this.settings.musicUndoRewindHotkey],
		] as const;
	}

	private registrationErrorMessage(error: unknown): string {
		return error instanceof Error ? error.message : String(error);
	}

	private releaseGlobalShortcuts(): Promise<void> {
		const task = this.shortcutQueue.then(() => this.applyReleaseGlobalShortcuts());
		this.shortcutQueue = task.catch(() => undefined);
		return task;
	}

	private async applyReleaseGlobalShortcuts(): Promise<void> {
		try {
			const plugin = await import('@tauri-apps/plugin-global-shortcut');
			await this.unregisterGlobalShortcuts(plugin);
		} catch (error: unknown) {
			this.hotkeyError.set('musicPage.shortcutRegistrationError');
			this.hotkeyErrorDetail.set(this.registrationErrorMessage(error));
		}
	}

	private async unregisterGlobalShortcuts(
		plugin: typeof import('@tauri-apps/plugin-global-shortcut'),
	): Promise<void> {
		await plugin.unregisterAll();
		this.registeredMusicShortcuts = [];
	}

	private isEditableTarget(target: EventTarget | null): boolean {
		return target instanceof HTMLElement && (
			target.isContentEditable ||
			target.matches('input, textarea, select, [role="textbox"]')
		);
	}

	private clip(): void {
		this.twitch.createClip().subscribe({
			next: ({ editUrl }) => this.notify('Клип создан', editUrl),
			error: () => this.notify('Не удалось создать клип', 'Проверьте авторизацию Twitch.'),
		});
	}

	private async mute(): Promise<void> {
		try {
			const status = await firstValueFrom(this.obs.status());
			const input = status.inputs.find((name) => /mic|микро/i.test(name)) ?? status.inputs[0];
			if (!input) {
				return;
			}
			const result = await firstValueFrom(this.obs.mute(input));
			this.notify(result.muted ? 'Микрофон выключен' : 'Микрофон включён', input);
		} catch {
			this.notify('Не удалось переключить микрофон', 'OBS не подключён.');
		}
	}

	private async nextScene(): Promise<void> {
		try {
			const status = await firstValueFrom(this.obs.status());
			const index = status.scenes.indexOf(status.currentScene);
			const next = status.scenes[(index + 1) % status.scenes.length];
			if (!next) {
				return;
			}
			await firstValueFrom(this.obs.scene(next));
			this.notify('Сцена переключена', next);
		} catch {
			this.notify('Не удалось переключить сцену', 'OBS не подключён.');
		}
	}

	private notify(title: string, body: string): void {
		const invoke = (
			window as unknown as {
				__TAURI_INTERNALS__?: {
					invoke?: (command: string, args?: Record<string, unknown>) => Promise<unknown>;
				};
			}
		).__TAURI_INTERNALS__?.invoke;
		void invoke?.('system_alert', { title, body });
	}
}
