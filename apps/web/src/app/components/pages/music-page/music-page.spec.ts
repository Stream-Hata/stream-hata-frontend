import { extractDroppedUrl } from './music-page';

describe('extractDroppedUrl', () => {
	it('extracts a URL from a browser URI-list payload', () => {
		const transfer = {
			getData: (type: string) => (type === 'text/uri-list' ? '# browser drag\nhttps://youtu.be/example' : ''),
		} as DataTransfer;

		expect(extractDroppedUrl(transfer)).toBe('https://youtu.be/example');
	});

	it('falls back to plain text and ignores non-URLs', () => {
		const transfer = {
			getData: (type: string) => (type === 'text/plain' ? 'not a URL' : ''),
		} as DataTransfer;

		expect(extractDroppedUrl(transfer)).toBe('');
	});
});
