import type { ChatDweller, DwellerAction } from './chat-dweller.model';
import { Component, computed, input } from '@angular/core';

@Component({
	selector: 'app-chat-dweller-character',
	styleUrl: './chat-dweller-character.scss',
	templateUrl: './chat-dweller-character.html',
})
export class ChatDwellerCharacter {
	readonly dweller = input.required<ChatDweller>();
	readonly color = input.required<string>();
	readonly size = input.required<number>();
	readonly level = input.required<number>();
	readonly model = input.required<'blob' | 'robot' | 'ghost'>();
	readonly currentTime = input.required<number>();
	readonly showNames = input.required<boolean>();
	readonly showMessages = input.required<boolean>();
	readonly actionAnimations = input.required<boolean>();
	readonly bubbleAnimation = input.required<'pop' | 'float' | 'fade' | 'none'>();

	readonly activeAction = computed<DwellerAction>(() => {
		const dweller = this.dweller();

		return this.currentTime() < dweller.actionUntil ? dweller.action : 'idle';
	});

	readonly style = computed(() => ({
		'--dweller-color': this.color(),
		'--dweller-size': String(this.size()),
		'left': `${String(this.dweller().position)}%`,
	}));
}
