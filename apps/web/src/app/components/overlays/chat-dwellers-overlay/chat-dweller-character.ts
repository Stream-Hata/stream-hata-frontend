import type { ChatDweller, DwellerAction } from './chat-dweller.model';
import { Component, computed, input } from '@angular/core';

@Component({
	host: {
		'[class.dweller-moving]': 'movement()',
		'[class.performing]': 'actionAnimations() && activeAction() !== "idle" && activeAction() !== "jump"',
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
	readonly showLevel = input(true);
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

	private readonly crossing = computed(() => Math.min(40, Math.max(4, this.movementSpeed())));
	private readonly phase = computed(() => {
		const id = this.dweller().id;
		const seed = Array.from(id).reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 0);

		return (seed * 0.61803398875) % 1;
	});

	private readonly travelPhase = computed(() => {
		const position = this.dweller().position / 100;

		return this.phase() < 0.5 ? position : 2 - position;
	});

	readonly style = computed(() => ({
		'--dweller-color': this.color(),
		'--dweller-size': String(this.size()),
		'--dweller-bottom': `${26 + this.dweller().row * 136}px`,
		'--dweller-move-duration': `${this.crossing()}s`,
		'--stride': `${Math.min(1, Math.max(0.36, this.crossing() / 22))}s`,
		'--phase': `-${this.phase() * 4}s`,
		'--dweller-motion-delay': `-${this.crossing() * this.travelPhase()}s`,
		'left': `${String(this.dweller().position)}%`,
	}));
}
