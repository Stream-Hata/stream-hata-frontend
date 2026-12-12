export type DwellerAction = 'idle' | 'jump' | 'attack' | 'hit' | 'dance' | 'wave' | 'spin';

export interface ChatDweller {
	id: string;
	login: string;
	name: string;
	isStreamer: boolean;
	color: string;
	message: string;
	messageVisibleAt: number;
	messageUntil: number;
	lastSeen: number;
	position: number;
	row: number;
	action: DwellerAction;
	actionUntil: number;
}
