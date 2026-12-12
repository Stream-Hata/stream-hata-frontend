import type { ChatDweller, DwellerAction } from './chat-dweller.model';
import { Component, computed, input } from '@angular/core';

@Component({
	host: {
		'[class.dweller-moving]': 'movement()',
		'[style]': 'style()',
	},
	selector: 'app-chat-dweller-character',
	styleUrl: './chat-dweller-character.scss',
	templateUrl: './chat-dweller-character.html',
})
export class ChatDwellerCharacter {
	readonly dweller = input.required<ChatDweller>();
	readonly color = input.required<string>();
	readonly size = input.required<number>();
	readonly level = input.required<number>();
	readonly model = input.required<'blob' | 'robot' | 'ghost' | 'custom'>();
	readonly currentTime = input.required<number>();
	readonly showNames = input.required<boolean>();
	readonly showMessages = input.required<boolean>();
	readonly actionAnimations = input.required<boolean>();
	readonly bubbleAnimation = input.required<'pop' | 'float' | 'fade' | 'none'>();
	readonly spriteUrl = input('');
	readonly movement = input(true);
	readonly movementSpeed = input(14);

	readonly activeAction = computed<DwellerAction>(() => {
		const dweller = this.dweller();

		return this.currentTime() < dweller.actionUntil ? dweller.action : 'idle';
	});

	readonly style = computed(() => ({
		'--dweller-color': this.color(),
		'--dweller-size': String(this.size()),
		'--dweller-bottom': `${26 + this.dweller().row * 136}px`,
		'--dweller-move-duration': `${Math.min(40, Math.max(4, this.movementSpeed()))}s`,
		'--dweller-motion-delay': `-${(this.dweller().position / 100) * Math.min(40, Math.max(4, this.movementSpeed()))}s`,
		'left': `${String(this.dweller().position)}%`,
	}));
}
