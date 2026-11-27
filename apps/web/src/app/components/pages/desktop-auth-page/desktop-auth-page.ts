import type { TwitchResponse } from '@api/twitch.service';
import { HttpClient } from '@angular/common/http';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TwitchService } from '@api/twitch.service';
import { TranslatePipe } from '@shared/pipes/translate.pipe';
import { TuiButton } from '@taiga-ui/core';
import { catchError, of, switchMap, timer } from 'rxjs';
import AuthLayout from '../../layout/auth-layout/auth-layout';

@Component({
	imports: [AuthLayout, TuiButton, TranslatePipe],
	selector: 'app-desktop-auth-page',
	styleUrl: './desktop-auth-page.scss',
	templateUrl: './desktop-auth-page.html',
})
export default class DesktopAuthPage {
	private readonly twitch = inject(TwitchService);
	private readonly http = inject(HttpClient);
	private readonly port = new URLSearchParams(location.search).get('port');
	private readonly scheme = new URLSearchParams(location.search).get('scheme') ?? 'streamhata';
	private readonly force = new URLSearchParams(location.search).get('force') === '1';
	readonly switching = signal(false);
	readonly status = signal('Проверяем сессию…');
	readonly error = signal('');
	readonly profile = toSignal(
		timer(0, 30000).pipe(
			switchMap(() => this.twitch.login().pipe(catchError(() => of(null as TwitchResponse | null)))),
		),
		{ initialValue: null as TwitchResponse | null },
	);

	readonly loggedIn = computed(() => Boolean(this.profile()?.valid));

	constructor() {
		if (sessionStorage.getItem('nsh.desktop-auth.switching') === '1') {
			sessionStorage.removeItem('nsh.desktop-auth.switching');
			this.switching.set(true);
		}
		effect(() => {
			const profile = this.profile();

			if (profile?.valid && (!this.force || this.switching())) {
				this.issueCode();
			} else if (profile?.valid) {
				this.status.set('Вы уже вошли. Нажмите кнопку, чтобы выбрать другой Twitch-аккаунт.');
			} else if (profile) {
				this.status.set('Войдите через Twitch, чтобы открыть приложение.');
			}
		});
	}

	connect(): void {
		const params = new URLSearchParams({ port: this.port ?? '' });

		if (this.force) {
			params.set('force', '1');
			sessionStorage.setItem('nsh.desktop-auth.switching', '1');
		}
		if (this.scheme !== 'streamhata') {
			params.set('scheme', this.scheme);
		}
		const query = params.toString().replace(/^port=&?/, '');
		const returnTo = `${location.origin}/desktop-auth${query ? `?${query}` : ''}`;
		this.twitch.connect(returnTo, this.force);
	}

	private issueCode(): void {
		if (this.status() === 'Передаём приложению…') {
			return;
		}

		this.status.set('Передаём приложению…');
		this.http.post('rgg-sync/twitch/reconnect', {}).subscribe({ error: () => undefined });
		this.http.post<{ code: string }>('rgg-sync/desktop/code', {}).subscribe({
			next: ({ code }) => {
				const target = this.port
					? `http://127.0.0.1:${this.port}/callback?code=${encodeURIComponent(code)}`
					: `${this.scheme}://auth?code=${encodeURIComponent(code)}`;
				location.assign(target);
			},
			error: () => {
				this.error.set('Не удалось создать код входа. Попробуйте ещё раз.');
				this.status.set('Ошибка авторизации');
			},
		});
	}
}
