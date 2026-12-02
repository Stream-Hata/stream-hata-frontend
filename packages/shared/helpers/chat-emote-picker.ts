export interface ChatEmoteOption {
	name: string;
	url: string;
}

export function chatEmoteOptions(emotes: Record<string, string>): ChatEmoteOption[] {
	return Object.entries(emotes)
		.map(([name, url]) => ({ name, url }))
		.sort((left, right) => left.name.localeCompare(right.name));
}

export function filterChatEmotes(emotes: readonly ChatEmoteOption[], query: string): ChatEmoteOption[] {
	const normalizedQuery = query.trim().toLowerCase();
	return normalizedQuery
		? emotes.filter((emote) => emote.name.toLowerCase().includes(normalizedQuery))
		: [...emotes];
}

export function insertChatEmote(
	draft: string,
	selectionStart: number,
	selectionEnd: number,
	name: string,
): { draft: string; caret: number } {
	const start = Math.max(0, Math.min(selectionStart, draft.length));
	const end = Math.max(start, Math.min(selectionEnd, draft.length));
	const before = draft.slice(0, start);
	const after = draft.slice(end);
	const leadingSpace = before && !/\s$/.test(before) ? ' ' : '';
	const trailingSpace = after && !/^\s/.test(after) ? ' ' : after ? '' : ' ';
	const insertion = `${leadingSpace}${name}${trailingSpace}`;
	return {
		draft: `${before}${insertion}${after}`,
		caret: before.length + insertion.length,
	};
}
