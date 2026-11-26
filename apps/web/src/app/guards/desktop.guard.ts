import type { CanActivateFn } from '@angular/router';
import type { TwitchResponse } from '@api/twitch.service';
import { HttpClient } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, firstValueFrom, of } from 'rxjs';

export const desktopGuard: CanActivateFn = async () => {
	const router = inject(Router);
	const desktop =
		navigator.userAgent.includes('NamelessStreamHataDesktop') ||
		'__TAURI_INTERNALS__' in window;

	if (!desktop) {
		return router.parseUrl('/games');
	}

	const profile = await firstValueFrom(
		inject(HttpClient)
			.get<TwitchResponse>('rgg-sync/twitch')
			.pipe(catchError(() => of(null))),
	);

	return profile?.valid ? true : router.parseUrl('/desktop-auth');
};

export const landingGuard: CanActivateFn = () => {
	const desktop =
		navigator.userAgent.includes('NamelessStreamHataDesktop') ||
		'__TAURI_INTERNALS__' in window;

	return desktop ? inject(Router).parseUrl('/app/dashboard') : true;
};
