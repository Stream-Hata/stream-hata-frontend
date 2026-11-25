export function openOAuthInSystemBrowser(url: string): void {
	const target = new URL(url, window.location.origin);
	if (target.protocol !== 'https:' && target.protocol !== 'http:') {
		throw new Error('OAuth URL must use HTTP or HTTPS');
	}

	if ('__TAURI_INTERNALS__' in window) {
		window.location.assign(`streamhata://external?url=${encodeURIComponent(target.href)}`);
		return;
	}

	window.location.assign(target.href);
}
