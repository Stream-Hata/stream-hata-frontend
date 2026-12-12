export interface Viewer {
	userId: string;
	login: string;
	displayName: string;

	watchStreak: number;
	channelPointsAwarded: number;

	firstSeenAt: string;
	lastSeenAt: string;
}

export interface ViewerListResponse {
	total: number;
	viewers: Viewer[];
	activeChatters?: ActiveChatter[];
	currentGame?: string;
}

export interface ActiveChatter {
	userId: string;
	login: string;
	displayName: string;
	isStreamer: boolean;
}

export interface ViewerWatchStreakEvent {
	userId: string;
	login: string;
	displayName: string;

	streakCount: number;
	channelPointsAwarded: number;
}
