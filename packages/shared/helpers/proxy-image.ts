export function imageUrl(url: string | null | undefined): string {
	if (!url) {
		return '';
	}

	// Uploaded blog and user images are already served by this app. Keep their
	// same-origin paths direct instead of sending them through the catalog proxy.
	if (url.startsWith('/')) {
		return url;
	}

	return `rgg-sync/catalog/image?url=${encodeURIComponent(url)}`;
}
