import type { WheelAppearance } from '@shared/types/automation';
import type { WheelSector } from './wheel-spinner-geometry';
import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, effect, ElementRef, inject, input, output, signal, untracked } from '@angular/core';
import { TranslatePipe } from '@shared/pipes/translate.pipe';
import { wheelTargetRotation } from './wheel-spinner-geometry';

export interface WheelSpinRequest {
	key: string;
	sectorId: string;
	durationMs: number;
}

@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [DecimalPipe, TranslatePipe],
	selector: 'app-wheel-spinner',
	styleUrl: './wheel-spinner.scss',
	templateUrl: './wheel-spinner.html',
})
export class WheelSpinner {
	readonly sectors = input.required<WheelSector[]>();
	readonly appearance = input.required<WheelAppearance>();
	readonly fontFamily = input<string | null>(null);
	readonly centerImageUrl = input('');
	readonly refreshing = input(false);
	readonly spinRequest = input<WheelSpinRequest | null>(null);
	readonly spinFinished = output<string>();
	readonly hoveredIndex = signal<number | null>(null);
	readonly hoveredSector = signal<WheelSector | null>(null);
	readonly spinning = signal(false);
	readonly settled = signal(false);

	private readonly host = inject(ElementRef<HTMLElement>);
	private readonly destroyRef = inject(DestroyRef);
	private activeAnimation: Animation | null = null;
	private lastRequestKey = '';
	private rotation = 0;

	constructor() {
		effect(() => {
			const request = this.spinRequest();

			if (!request) {
				this.activeAnimation?.cancel();
				this.activeAnimation = null;
				this.lastRequestKey = '';
				this.spinning.set(false);
				this.settled.set(false);

				return;
			}

			if (request.key === this.lastRequestKey) {
				return;
			}

			this.lastRequestKey = request.key;
			untracked(() => this.animateSpin(request));
		});

		this.destroyRef.onDestroy(() => this.activeAnimation?.cancel());
	}

	setHovered(index: number | null): void {
		this.hoveredIndex.set(index);
		this.hoveredSector.set(index === null ? null : (this.sectors()[index] ?? null));
	}

	private animateSpin(request: WheelSpinRequest): void {
		const rotor = this.host.nativeElement.querySelector('.wheel-rotor') as HTMLElement | null;
		const sector = this.sectors().find((item) => item.id === request.sectorId);

		if (!rotor || !sector || typeof rotor.animate !== 'function') {
			this.spinFinished.emit(request.key);

			return;
		}

		this.rotation = this.readCurrentRotation(rotor);
		this.activeAnimation?.cancel();
		this.host.nativeElement.style.setProperty('--wheel-rest-angle', `${this.rotation}deg`);
		rotor.style.transform = `rotate(${this.rotation}deg)`;

		const startAngle = this.rotation;
		const turns = Math.max(1, Math.min(7, Math.floor(request.durationMs / 750)));
		const targetAngle = wheelTargetRotation(startAngle, sector.mid, turns);
		this.spinning.set(true);
		const animation = rotor.animate(
			[{ transform: `rotate(${startAngle}deg)` }, { transform: `rotate(${targetAngle}deg)` }],
			{
				duration: Math.max(600, request.durationMs),
				easing: 'cubic-bezier(0.18, 0.02, 0.18, 1)',
				fill: 'forwards',
			},
		);
		this.activeAnimation = animation;
		animation.onfinish = () => {
			if (this.activeAnimation !== animation) {
				return;
			}

			this.rotation = ((targetAngle % 360) + 360) % 360;
			this.host.nativeElement.style.setProperty('--wheel-rest-angle', `${this.rotation}deg`);
			rotor.style.transform = `rotate(${this.rotation}deg)`;
			animation.cancel();
			this.activeAnimation = null;
			this.settled.set(true);
			this.spinning.set(false);
			this.spinFinished.emit(request.key);
		};
	}

	private readCurrentRotation(rotor: HTMLElement): number {
		const transform = rotor.ownerDocument.defaultView?.getComputedStyle(rotor).transform;
		const values = transform?.match(/^matrix\(([^)]+)\)$/)?.[1]?.split(',').map(Number);

		if (!values || values.length < 2 || !Number.isFinite(values[0]) || !Number.isFinite(values[1])) {
			return this.rotation;
		}

		return (Math.atan2(values[1], values[0]) * 180 / Math.PI + 360) % 360;
	}
}
