import { inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AppSettingsService } from './app-settings.service';
import { MusicService } from './music.service';
import { ObsService } from './stream.services';
import { TwitchService } from './twitch.service';

@Injectable({ providedIn: 'root' })
export class DesktopHotkeysService {
	readonly capturing = signal<'pause' | 'next' | null>(null);
	readonly hotkeyError = signal('');
	private readonly settings = inject(AppSettingsService);
	private readonly music = inject(MusicService);
	private readonly obs = inject(ObsService);
	private readonly twitch = inject(TwitchService);
	private started = false;
	private globalHotkeysReady = false;
	private registeredMusicShortcuts: string[] = [];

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
					const other = capture === 'pause'
						? this.settings.musicNextHotkey()
						: this.settings.musicPauseHotkey();
					if (shortcut === other) {
						this.hotkeyError.set('musicPage.shortcutConflict');
						return;
					}
					this.hotkeyError.set('');
					(capture === 'pause' ? this.settings.musicPauseHotkey : this.settings.musicNextHotkey).set(shortcut);
					this.capturing.set(null);
					void this.syncGlobalShortcuts();
				}
				return;
			}
			if (this.globalHotkeysReady) return;
			if (this.isEditableTarget(event.target)) return;
			const shortcut = this.encodeShortcut(event);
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

	capture(action: 'pause' | 'next'): void {
		this.hotkeyError.set('');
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

	private async syncGlobalShortcuts(): Promise<void> {
		const internals = window as unknown as { __TAURI_INTERNALS__?: { invoke?: unknown } };
		const invoke = internals.__TAURI_INTERNALS__?.invoke;
		if (typeof invoke !== 'function') return;
		this.globalHotkeysReady = false;
		try {
			const plugin = await import('@tauri-apps/plugin-global-shortcut');
			await this.unregisterGlobalShortcuts(plugin);
			const actions = new Map([
				[this.settings.musicPauseHotkey(), 'toggle' as const],
				[this.settings.musicNextHotkey(), 'next' as const],
			]);
			const shortcuts = [...actions.keys()];
			await plugin.register(shortcuts, (event) => {
				if (event.state !== 'Pressed') return;
				const action = actions.get(event.shortcut);
				if (action) this.music.control(action).subscribe({ error: () => undefined });
			});
			this.registeredMusicShortcuts = shortcuts;
			this.globalHotkeysReady = true;
			this.hotkeyError.set('');
		} catch {
			this.hotkeyError.set('musicPage.shortcutRegistrationError');
		}
	}

	private async releaseGlobalShortcuts(): Promise<void> {
		try {
			const plugin = await import('@tauri-apps/plugin-global-shortcut');
			await this.unregisterGlobalShortcuts(plugin);
		} catch {
			this.hotkeyError.set('musicPage.shortcutRegistrationError');
		}
	}

	private async unregisterGlobalShortcuts(
		plugin: typeof import('@tauri-apps/plugin-global-shortcut'),
	): Promise<void> {
		if (this.registeredMusicShortcuts.length) {
			const shortcuts = this.registeredMusicShortcuts;
			this.registeredMusicShortcuts = [];
			this.globalHotkeysReady = false;
			await plugin.unregister(shortcuts);
		}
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
