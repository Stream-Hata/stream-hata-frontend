import { chatEmoteOptions, filterChatEmotes, insertChatEmote } from './chat-emote-picker';

describe('chat emote picker behavior', () => {
	it('keeps all channel and global emotes instead of truncating the list', () => {
		const emotes = Object.fromEntries(Array.from({ length: 64 }, (_, index) => [`Emote${index}`, `url-${index}`]));

		const options = chatEmoteOptions(emotes);

		expect(options).toHaveLength(64);
		expect(options.some(({ name }) => name === 'Emote63')).toBe(true);
	});

	it('filters emotes by trimmed, case-insensitive name', () => {
		const options = chatEmoteOptions({ catJam: 'one', CatKiss: 'two', dog: 'three' });

		expect(filterChatEmotes(options, '  CAT ')).toEqual([
			{ name: 'catJam', url: 'one' },
			{ name: 'CatKiss', url: 'two' },
		]);
	});

	it('inserts at the caret and leaves a separator before following text', () => {
		expect(insertChatEmote('hello world', 5, 5, 'Kappa')).toEqual({
			draft: 'hello Kappa world',
			caret: 11,
		});
	});

	it('replaces the selected text and puts the caret after the inserted emote', () => {
		expect(insertChatEmote('say wrong now', 4, 9, 'Kappa')).toEqual({
			draft: 'say Kappa now',
			caret: 9,
		});
	});

	it('handles empty drafts and clamps stale selection offsets', () => {
		expect(insertChatEmote('', 5, 8, 'Kappa')).toEqual({ draft: 'Kappa ', caret: 6 });
	});
});
