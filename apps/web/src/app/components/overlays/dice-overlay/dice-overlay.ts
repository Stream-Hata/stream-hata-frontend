import type { AfterViewInit, ElementRef, OnDestroy } from '@angular/core';
import type { WidgetConfig } from '@api/widgets.service';
import { HttpClient } from '@angular/common/http';
import { Component, computed, effect, inject, signal, ViewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { WidgetConfigService } from '@api/widgets.service';
import { catchError, of, switchMap, timer } from 'rxjs';
import { DiceScene } from './dice-scene';

interface DiceState {
	formula: string;
	result: number;
	rolls: number[];
	viewer: string;
	rolledAt: string;
}

const EMPTY: DiceState = { formula: '1d6', result: 6, rolls: [6], viewer: '', rolledAt: '' };

@Component({
	selector: 'app-dice-overlay',
	styleUrl: './dice-overlay.scss',
	templateUrl: './dice-overlay.html',
})
export class DiceOverlay implements AfterViewInit, OnDestroy {
	@ViewChild('diceHost') private diceHost?: ElementRef<HTMLElement>;
	private readonly http = inject(HttpClient);
	private readonly configService = inject(WidgetConfigService);
	private readonly previewSides = Number(new URLSearchParams(location.search).get('preview') ?? 0);
	private scene?: DiceScene;
	private lastRolledAt = '';
	private hideTimer: ReturnType<typeof setTimeout> | null = null;
	readonly ready = signal(false);
	readonly visible = signal(false);
	readonly rolling = signal(false);

	readonly state = toSignal(
		timer(0, 700).pipe(
			switchMap(() =>
				this.http
					.get<DiceState>('rgg-sync/dice', { params: { t: Date.now() } })
					.pipe(catchError(() => of(EMPTY))),
			),
		),
		{ initialValue: EMPTY },
	);

	readonly result = computed(() => this.state().result || 6);
	readonly formula = computed(() => this.state().formula || '1d6');
	readonly viewer = computed(() => this.state().viewer || '');
	readonly config = toSignal(
		this.configService.watch('dice').pipe(catchError(() => of({ config: {} as WidgetConfig }))),
		{ initialValue: { config: {} as WidgetConfig } },
	);

	readonly title = computed(() => this.config().config.gameTitle?.trim() || 'DICE');
	readonly edgeColor = computed(() => this.config().config.diceEdgeColor || '#f5eaff');
	readonly edgeWidth = computed(() => this.config().config.diceEdgeWidth ?? 1);
	readonly edgeOpacity = computed(() => this.config().config.diceEdgeOpacity ?? 0.7);
	readonly sceneBackground = computed(() => {
		const value = this.config().config.gameSceneBackground?.trim();
		if (!value) return 'none';
		try {
			const url = new URL(value, location.origin);
			if (url.protocol !== 'https:' && url.origin !== location.origin) return 'none';
			return `url("${url.href.replace(/["\\\n\r]/g, '')}")`;
		} catch {
			return 'none';
		}
	});

	readonly textPosition = computed(() => this.config().config.gameTextPosition ?? 'top');
	readonly textAlign = computed(() => this.config().config.gameTextAlign ?? 'center');
	readonly outcome = computed(() => {
		const template = this.config().config.gameOutcome?.trim() || '@{user} выбивает {result}';

		return template
			.replaceAll('{user}', this.viewer() || '—')
			.replaceAll('{nick}', this.viewer() || '—')
			.replaceAll('{result}', String(this.result()))
			.replaceAll('{number}', String(this.result()))
			.replaceAll('{formula}', this.formula())
			.replaceAll('$' + '{nick}', this.viewer() || '—')
			.replaceAll('$' + '{number}', String(this.result()));
	});

	readonly rolls = computed(() => this.state().rolls ?? []);
	readonly sides = computed(() => {
		const match = this.formula().match(/(\d*)d(\d+)/i);

		return match ? Math.max(1, Number(match[2])) : 6;
	});

	constructor() {
		effect(() => {
			if (this.previewSides > 0) {
				return;
			}

			const sides = this.sides();
			const rolledAt = this.state().rolledAt;
			const result = this.result();

			if (!this.ready()) {
				return;
			}

			this.scene?.setSides(sides);

			if (!rolledAt || rolledAt.startsWith('0001-') || rolledAt === this.lastRolledAt) {
				return;
			}

			this.lastRolledAt = rolledAt;
			this.visible.set(true);
			this.rolling.set(true);
			this.scene?.roll(result);
			setTimeout(() => this.rolling.set(false), 950);

			if (this.hideTimer) {
				clearTimeout(this.hideTimer);
			}
			this.hideTimer = setTimeout(() => this.visible.set(false), 8000);
		});

		effect(() => {
			this.ready();
			this.edgeColor();
			this.edgeWidth();
			this.edgeOpacity();
			this.scene?.setEdgeStyle(this.edgeColor(), this.edgeWidth(), this.edgeOpacity());
		});
	}

	ngAfterViewInit(): void {
		if (!this.diceHost) {
			return;
		}

		const accent = getComputedStyle(this.diceHost.nativeElement).getPropertyValue('--accent-primary').trim() || '#ff2ea6';
		try {
			this.scene = new DiceScene(this.diceHost.nativeElement, accent);
			this.scene.setEdgeStyle(this.edgeColor(), this.edgeWidth(), this.edgeOpacity());
		} catch (error) {
			console.error('[Dice] WebGL unavailable', error);
		}
		if (this.previewSides > 0) {
			this.scene?.setSides(this.previewSides);
			this.scene?.roll(Math.min(3, this.previewSides));
			this.visible.set(true);
		}
		this.ready.set(true);
	}

	ngOnDestroy(): void {
		if (this.hideTimer) {
			clearTimeout(this.hideTimer);
		}
		this.scene?.destroy();
	}
}
