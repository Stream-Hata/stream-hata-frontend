import type { UrlMatcher, UrlMatchResult } from '@angular/router';
import { UrlSegment } from '@angular/router';

const RESERVED = new Set(['ru', 'www', 'blog', 'api', 'status', 'cdn', 'streamhata']);

export const streamerSiteHostMatcher: UrlMatcher = (segments): UrlMatchResult | null => {
	if (segments.length || typeof window === 'undefined') return null;

	const match = /^([a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?)\.streamhata\.rdpctd\.dev$/i.exec(
		window.location.hostname,
	);
	const slug = match?.[1]?.toLowerCase();
	if (!slug || slug.includes('--') || RESERVED.has(slug)) return null;

	return { consumed: [], posParams: { slug: new UrlSegment(slug, {}) } };
};
