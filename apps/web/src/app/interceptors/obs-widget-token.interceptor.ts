import type { HttpInterceptorFn } from '@angular/common/http';

function isWidgetRead(path: string): boolean {
	return path === 'rgg-sync/music' ||
		path === 'rgg-sync/music/current' ||
		path === 'rgg-sync/music/search-audio' ||
		path === 'rgg-sync/dice' ||
		path === 'rgg-sync/game' ||
		path === 'rgg-sync/chat/recent' ||
		path === 'rgg-sync/viewers' ||
		path === 'rgg-sync/chat/badges' ||
		path === 'rgg-sync/emotes' ||
		path === 'rgg-sync/widgets' ||
		/^rgg-sync\/widgets\/[^/]+\/config$/.test(path);
}

export const obsWidgetTokenInterceptor: HttpInterceptorFn = (request, next) => {
	if (request.method !== 'GET' || typeof window === 'undefined') {
		return next(request);
	}

	const token = new URLSearchParams(window.location.hash.slice(1)).get('access_token');
	const path = new URL(request.url, window.location.origin).pathname.replace(/^\/+/, '');
	if (!token || !isWidgetRead(path)) {
		return next(request);
	}

	return next(request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }));
};
