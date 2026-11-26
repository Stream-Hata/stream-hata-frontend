const APP_LAUNCH_TIMEOUT_MS = 1800;

export function openDesktopAppOrDownload(downloadUrl: string, appPath = '/app/dashboard'): void {
	if ('__TAURI_INTERNALS__' in window) {
		window.location.assign(new URL(appPath, window.location.origin));
		return;
	}

	const appUrl = new URL(appPath, window.location.origin).href;
	const fallbackTimer = window.setTimeout(
		() => window.location.assign(downloadUrl),
		APP_LAUNCH_TIMEOUT_MS,
	);
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState === 'hidden') window.clearTimeout(fallbackTimer);
	});
	window.addEventListener('blur', () => window.clearTimeout(fallbackTimer), { once: true });
	window.location.assign(`streamhata://open?url=${encodeURIComponent(appUrl)}`);
}
