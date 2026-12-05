import { DestroyRef, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter, fromEvent } from 'rxjs';

interface Point {
	x: number;
	y: number;
}

interface GridState {
	origin: Point;
	target: Point;
	cursor: Point;
	startedAt: number;
	radius: number;
	maxRadius: number;
}

interface GridDistortion {
	x: number;
	y: number;
	startedAt: number;
	elapsed: number;
}

interface CardGrid {
	card: HTMLElement;
	overlay: HTMLDivElement;
	canvas: HTMLCanvasElement;
	context: CanvasRenderingContext2D | null;
	state: GridState;
	distortion?: GridDistortion;
	width: number;
	height: number;
	contentHeight: number;
	visible: boolean;
	hasStarted: boolean;
	pointerInside: boolean;
}

const GRID_SIZE = 32;
const PROPAGATION_SPEED = 0.9;
const CURSOR_SMOOTHING = 1;
const CLICK_DISTORTION_DURATION = 900;
const CLICK_DISTORTION_SPEED = 0.62;
const CLICK_DISTORTION_WAVELENGTH = 46;
const CLICK_DISTORTION_AMPLITUDE = 9;

@Injectable({ providedIn: 'root' })
export class NeonGridEffectService {
	private readonly destroyRef = inject(DestroyRef);
	private readonly grids = new Map<HTMLElement, CardGrid>();
	private readonly frames = new Map<HTMLElement, number>();
	private readonly activeCards = new Set<HTMLElement>();
	private scrollFrame = 0;
	private enabled = true;
	private reducedMotion = false;
	private selector = '.jk-card';
	private root: Document | HTMLElement | null = null;
	private installed = false;
	private mutationObserver?: MutationObserver;
	private resizeObserver?: ResizeObserver;
	private intersectionObserver?: IntersectionObserver;

	connect(root: Document | HTMLElement, selector = '.jk-card'): void {
		if (this.installed) return;
		this.installed = true;
		this.selector = selector;
		this.root = root;

		fromEvent<PointerEvent>(root, 'pointermove', { passive: true })
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe((event) => this.onPointerMove(event));

		fromEvent<PointerEvent>(root, 'pointerout', { passive: true })
			.pipe(filter((event) => !event.relatedTarget), takeUntilDestroyed(this.destroyRef))
			.subscribe(() => this.releaseActiveCards());

		fromEvent<MouseEvent>(root, 'click', { passive: true })
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe((event) => this.onClick(event));

		fromEvent(window, 'blur')
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe(() => this.releaseActiveCards());

		fromEvent(window, 'scroll', { capture: true, passive: true })
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe(() => this.onScroll());

		fromEvent(window, 'resize')
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe(() => this.positionOverlays());

		const mutationTarget = root instanceof Document ? root.documentElement : root;
		this.mutationObserver = new MutationObserver(() => {
			this.removeDetachedCards();
			this.discoverCards();
		});
		this.mutationObserver.observe(mutationTarget, { childList: true, subtree: true });

		if (typeof ResizeObserver !== 'undefined') {
			this.resizeObserver = new ResizeObserver(() => this.positionOverlays());
		}
		if (typeof IntersectionObserver !== 'undefined') {
			const observerRoot = root instanceof HTMLElement ? root : null;
			this.intersectionObserver = new IntersectionObserver((entries) => {
				for (const entry of entries) {
					const grid = this.grids.get(entry.target as HTMLElement);
					if (!grid) continue;
					const enteredViewport = entry.isIntersecting && !grid.visible;
					grid.visible = entry.isIntersecting;
					if (enteredViewport && this.enabled) {
						this.resizeGrid(grid);
						if (!grid.hasStarted) this.startPropagation(grid, grid.state.origin);
						else if (grid.state.radius < grid.state.maxRadius) this.animatePropagation(grid);
					} else if (!grid.visible) {
						this.cancelFrame(grid.card);
					}
				}
			}, { root: observerRoot, rootMargin: '80px' });
		}

		this.destroyRef.onDestroy(() => {
			this.mutationObserver?.disconnect();
			this.resizeObserver?.disconnect();
			this.intersectionObserver?.disconnect();
			this.clearAll();
		});
		this.discoverCards();
	}

	setEnabled(enabled: boolean): void {
		if (this.enabled === enabled) return;
		this.enabled = enabled;
		if (enabled) this.discoverCards();
		else this.clearAll();
	}

	setReducedMotion(reducedMotion: boolean): void {
		if (this.reducedMotion === reducedMotion) return;
		this.reducedMotion = reducedMotion;
		for (const grid of this.grids.values()) {
			if (this.isReducedMotion()) {
				this.cancelFrame(grid.card);
				grid.distortion = undefined;
				grid.overlay.classList.remove('jk-neon-grid-overlay--distorting');
				grid.state.radius = grid.state.maxRadius;
				this.drawGrid(grid);
			} else if (grid.visible && this.enabled) {
				this.startPropagation(grid, grid.pointerInside ? grid.state.target : grid.state.origin);
			}
		}
	}

	private discoverCards(): void {
		if (!this.enabled || !this.root) return;
		if (this.root instanceof HTMLElement && this.root.matches(this.selector)) this.ensureCardGrid(this.root);
		this.root.querySelectorAll<HTMLElement>(this.selector).forEach((card) => this.ensureCardGrid(card));
	}

	private ensureCardGrid(card: HTMLElement): CardGrid {
		const existing = this.grids.get(card);
		if (existing) {
			this.positionOverlay(existing);
			return existing;
		}

		const overlay = document.createElement('div');
		overlay.className = 'jk-neon-grid-overlay';
		if (card.matches('.main-scroll')) overlay.classList.add('jk-neon-grid-overlay--page');
		const subtle = card.matches('.wheel-stage-card') || Boolean(card.querySelector('.wheel-stage-card'));
		if (subtle) overlay.classList.add('jk-neon-grid-overlay--subtle');
		overlay.setAttribute('aria-hidden', 'true');
		const canvas = document.createElement('canvas');
		overlay.append(canvas);
		card.append(overlay);

		const rect = card.getBoundingClientRect();
		const width = card.matches('.main-scroll') ? card.clientWidth : rect.width;
		const height = card.matches('.main-scroll') ? card.clientHeight : rect.height;
		const contentHeight = card.matches('.main-scroll') ? Math.max(card.scrollHeight, height) : height;
		const origin = { x: width, y: contentHeight / 2 };
		const grid: CardGrid = {
			card,
			overlay,
			canvas,
			context: canvas.getContext('2d'),
			state: {
				origin: { ...origin },
				target: { ...origin },
				cursor: { ...origin },
				startedAt: performance.now(),
				radius: 0,
				maxRadius: width + contentHeight,
			},
			distortion: undefined,
			width: 0,
			height: 0,
			contentHeight: 0,
			visible: !this.intersectionObserver,
			hasStarted: false,
			pointerInside: false,
		};
		this.grids.set(card, grid);
		this.resizeObserver?.observe(card);
		this.intersectionObserver?.observe(card);
		this.positionOverlay(grid);
		if (this.isReducedMotion()) {
			this.resizeGrid(grid);
			grid.state.radius = grid.state.maxRadius;
			this.drawGrid(grid);
		} else if (!this.intersectionObserver) {
			this.resizeGrid(grid);
			this.startPropagation(grid, origin);
		}
		return grid;
	}

	private onPointerMove(event: PointerEvent): void {
		if (event.pointerType === 'touch') {
			this.releaseActiveCards();
			return;
		}
		if (!this.enabled) return;
		if (document.body.classList.contains('overlay-mode')) {
			this.releaseActiveCards();
			return;
		}

		const hoveredCards = this.matchingAncestors(event.target);
		const hoveredSet = new Set(hoveredCards);
		for (const activeCard of this.activeCards) {
			if (!hoveredSet.has(activeCard)) this.releaseCard(activeCard);
		}
		for (const card of hoveredCards) this.updateCardPointer(card, event);
	}

	private onClick(event: MouseEvent): void {
		if (!this.enabled || this.isReducedMotion() || document.body.classList.contains('overlay-mode')) return;
		for (const card of this.matchingAncestors(event.target)) {
			const grid = this.grids.get(card) ?? this.ensureCardGrid(card);
			this.positionOverlay(grid);
			const bounds = card.getBoundingClientRect();
			const x = Math.max(0, Math.min(grid.width, event.clientX - bounds.left));
			const y = Math.max(0, Math.min(
				grid.contentHeight,
				event.clientY - bounds.top + (card.matches('.main-scroll') ? card.scrollTop : 0),
			));
			grid.distortion = { x, y, startedAt: performance.now(), elapsed: 0 };
			grid.overlay.classList.add('jk-neon-grid-overlay--distorting');
			if (!this.frames.has(card)) this.animateClickDistortion(grid);
			else this.drawGrid(grid);
		}
	}

	private animateClickDistortion(grid: CardGrid): void {
		const tick = (timestamp: number): void => {
			const distortion = grid.distortion;
			if (!distortion) {
				this.frames.delete(grid.card);
				return;
			}
			if (grid.pointerInside) this.followCursor(grid);
			if (timestamp - distortion.startedAt >= CLICK_DISTORTION_DURATION) {
				grid.distortion = undefined;
				grid.overlay.classList.remove('jk-neon-grid-overlay--distorting');
				this.drawGrid(grid);
				this.frames.delete(grid.card);
				if (grid.pointerInside && this.pointerDistance(grid) > 0.5) this.followPointer(grid);
				else if (grid.state.radius < grid.state.maxRadius) this.animatePropagation(grid);
				return;
			}
			distortion.elapsed = timestamp - distortion.startedAt;
			this.drawGrid(grid);
			this.frames.set(grid.card, requestAnimationFrame(tick));
		};
		this.frames.set(grid.card, requestAnimationFrame(tick));
	}

	private matchingAncestors(target: EventTarget | null): HTMLElement[] {
		const cards: HTMLElement[] = [];
		let element = target instanceof Element ? target : null;
		while (element) {
			if (element instanceof HTMLElement && element.matches(this.selector)) cards.push(element);
			if (element === this.root) break;
			element = element.parentElement;
		}
		return cards.reverse();
	}

	private updateCardPointer(card: HTMLElement, event: PointerEvent): void {
		const grid = this.grids.get(card) ?? this.ensureCardGrid(card);
		const bounds = card.getBoundingClientRect();
		const targetPoint = {
			x: event.clientX - bounds.left,
			y: event.clientY - bounds.top + (card.matches('.main-scroll') ? card.scrollTop : 0),
		};
		if (!this.activeCards.has(card)) {
			this.activeCards.add(card);
			grid.pointerInside = true;
			grid.overlay.classList.add('jk-neon-grid-pointer-active');
			this.startPropagation(grid, targetPoint);
			return;
		}
		this.positionOverlay(grid);
		grid.state.target = targetPoint;
		if (!this.frames.has(card)) {
			this.followPointer(grid);
		}
	}

	private positionOverlays(): void {
		for (const grid of this.grids.values()) this.positionOverlay(grid);
	}

	private onScroll(): void {
		if (this.scrollFrame) return;
		this.scrollFrame = requestAnimationFrame(() => {
			this.scrollFrame = 0;
			this.paintScrolledGrids();
		});
	}

	private paintScrolledGrids(): void {
		for (const grid of this.grids.values()) {
			if (!grid.card.matches('.main-scroll')) {
				this.positionOverlay(grid);
				continue;
			}

			if (this.frames.has(grid.card)) {
				continue;
			}
			if (grid.pointerInside) {
				this.drawGrid(grid);
			}
			else if (grid.context) {
				const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
				grid.context.setTransform(ratio, 0, 0, ratio, 0, 0);
				grid.context.clearRect(0, 0, grid.width, grid.height);
			}
		}
	}

	private positionOverlay(grid: CardGrid): void {
		const bounds = grid.card.getBoundingClientRect();
		const pageLayer = grid.card.matches('.main-scroll');
		const width = pageLayer ? grid.card.clientWidth : bounds.width;
		const height = pageLayer ? grid.card.clientHeight : bounds.height;
		const contentHeight = pageLayer ? Math.max(grid.card.scrollHeight, height) : height;
		const subtle = grid.card.matches('.wheel-stage-card') || Boolean(grid.card.querySelector('.wheel-stage-card'));
		grid.overlay.classList.toggle('jk-neon-grid-overlay--subtle', subtle);
		grid.overlay.style.left = `${pageLayer ? 0 : bounds.left}px`;
		grid.overlay.style.top = `${pageLayer ? 0 : bounds.top}px`;
		grid.overlay.style.width = `${width}px`;
		grid.overlay.style.height = `${contentHeight}px`;
		grid.overlay.style.setProperty('--grid-viewport-height', `${height}px`);
		grid.overlay.style.borderRadius = getComputedStyle(grid.card).borderRadius;
		if (width !== grid.width || height !== grid.height || contentHeight !== grid.contentHeight) {
			this.resizeGrid(grid);
			if (grid.hasStarted && !this.frames.has(grid.card)) this.drawGrid(grid);
		}
	}

	private resizeGrid(grid: CardGrid): void {
		const bounds = grid.card.getBoundingClientRect();
		grid.width = grid.card.matches('.main-scroll') ? grid.card.clientWidth : bounds.width;
		grid.height = grid.card.matches('.main-scroll') ? grid.card.clientHeight : bounds.height;
		grid.contentHeight = grid.card.matches('.main-scroll') ? Math.max(grid.card.scrollHeight, grid.height) : grid.height;
		const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
		grid.canvas.width = Math.max(1, Math.ceil(grid.width * ratio));
		grid.canvas.height = Math.max(1, Math.ceil(grid.height * ratio));
		grid.state.maxRadius = grid.width + grid.contentHeight;
		grid.state.origin = {
			x: Math.min(grid.state.origin.x, bounds.width),
			y: Math.min(grid.state.origin.y, grid.contentHeight),
		};
		grid.state.target = {
			x: Math.min(grid.state.target.x, grid.width),
			y: Math.min(grid.state.target.y, grid.contentHeight),
		};
		grid.state.cursor = {
			x: Math.min(grid.state.cursor.x, grid.width),
			y: Math.min(grid.state.cursor.y, grid.contentHeight),
		};
	}

	private startPropagation(grid: CardGrid, origin: Point): void {
		this.cancelFrame(grid.card);
		grid.state.origin = { ...origin };
		grid.state.target = { ...origin };
		grid.state.cursor = { ...origin };
		grid.state.startedAt = performance.now();
		grid.state.radius = 0;
		grid.hasStarted = true;
		this.drawGrid(grid);
		if (this.isReducedMotion()) {
			grid.state.radius = grid.state.maxRadius;
			this.drawGrid(grid);
			return;
		}
		this.animatePropagation(grid);
	}

	private animatePropagation(grid: CardGrid): void {
		const tick = (timestamp: number): void => {
			if (grid.pointerInside) this.followCursor(grid);
			if (grid.distortion) grid.distortion.elapsed = timestamp - grid.distortion.startedAt;
			grid.state.radius = Math.min(grid.state.maxRadius, (timestamp - grid.state.startedAt) * PROPAGATION_SPEED);
			this.drawGrid(grid);
			if (grid.state.radius < grid.state.maxRadius) {
				this.frames.set(grid.card, requestAnimationFrame(tick));
			}
			else {
				this.frames.delete(grid.card);
				if (this.pointerDistance(grid) > 0.5) this.followPointer(grid);
				else if (grid.distortion) this.animateClickDistortion(grid);
			}
		};
		this.frames.set(grid.card, requestAnimationFrame(tick));
	}

	private followPointer(grid: CardGrid): void {
		if (this.isReducedMotion()) {
			grid.state.cursor = { ...grid.state.target };
			this.drawGrid(grid);
			return;
		}
		if (this.frames.has(grid.card)) return;
		const tick = (timestamp: number): void => {
			this.followCursor(grid);
			if (grid.distortion) grid.distortion.elapsed = timestamp - grid.distortion.startedAt;
			this.drawGrid(grid);
			if (this.pointerDistance(grid) > 0.5) {
				this.frames.set(grid.card, requestAnimationFrame(tick));
			}
			else {
				this.frames.delete(grid.card);
				if (grid.distortion) this.animateClickDistortion(grid);
			}
		};
		this.frames.set(grid.card, requestAnimationFrame(tick));
	}

	private followCursor(grid: CardGrid): void {
		grid.state.cursor.x += (grid.state.target.x - grid.state.cursor.x) * CURSOR_SMOOTHING;
		grid.state.cursor.y += (grid.state.target.y - grid.state.cursor.y) * CURSOR_SMOOTHING;
	}

	private pointerDistance(grid: CardGrid): number {
		return Math.hypot(grid.state.target.x - grid.state.cursor.x, grid.state.target.y - grid.state.cursor.y);
	}

	private drawGrid(grid: CardGrid): void {
		const context = grid.context;
		if (!context) return;
		const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
		const { width, height, state } = grid;
		const subtle = grid.overlay.classList.contains('jk-neon-grid-overlay--subtle');
		const accent = this.accentColor(grid.card);
		context.setTransform(ratio, 0, 0, ratio, 0, 0);
		context.clearRect(0, 0, width, height);
		context.lineWidth = 1.25;
		context.shadowColor = accent;
		context.shadowBlur = subtle ? 3 : 9;
		const origin = {
			x: state.origin.x,
			y: state.origin.y - (grid.card.matches('.main-scroll') ? grid.card.scrollTop : 0),
		};
		this.syncReveal(grid);
		this.drawWaveFront(context, width, height, origin, state.radius, subtle, accent);
		if (grid.distortion) this.drawDistortedGrid(grid, context, width, height, subtle, accent);
		if (grid.pointerInside) {
			const cursor = {
				x: state.cursor.x,
				y: state.cursor.y - (grid.card.matches('.main-scroll') ? grid.card.scrollTop : 0),
			};
			this.drawPointerHighlight(grid, context, cursor, accent);
		}
		context.shadowBlur = 0;
	}

	private drawDistortedGrid(
		grid: CardGrid,
		context: CanvasRenderingContext2D,
		width: number,
		height: number,
		subtle: boolean,
		accent: string,
	): void {
		const distortion = grid.distortion;
		if (!distortion) return;
		const elapsed = distortion.elapsed;
		const offsetY = grid.card.matches('.main-scroll') ? grid.card.scrollTop : 0;
		const center = { x: distortion.x, y: distortion.y - offsetY };
		const opacity = subtle ? 0.3 : 0.48;
		context.lineWidth = subtle ? 1 : 1.15;
		context.strokeStyle = `color-mix(in srgb, ${accent} ${opacity * 100}%, transparent)`;
		context.shadowColor = accent;
		context.shadowBlur = subtle ? 2 : 5;
		const point = (x: number, y: number): Point => {
			const dx = x - center.x;
			const dy = y - center.y;
			const distance = Math.hypot(dx, dy);
			if (!distance) return { x, y };
			const phase = (distance - elapsed * CLICK_DISTORTION_SPEED) / CLICK_DISTORTION_WAVELENGTH;
			const envelope = Math.exp(-distance / 480) * Math.exp(-elapsed / 650);
			const displacement = Math.sin(phase * Math.PI * 2) * CLICK_DISTORTION_AMPLITUDE * envelope;
			return { x: x + (dx / distance) * displacement, y: y + (dy / distance) * displacement };
		};
		const drawLine = (horizontal: boolean, fixed: number): void => {
			const length = horizontal ? width : height;
			const sampleStep = 8;
			context.beginPath();
			for (let offset = 0; offset <= length; offset += sampleStep) {
				const position = point(horizontal ? offset : fixed, horizontal ? fixed : offset);
				if (offset === 0) context.moveTo(position.x, position.y);
				else context.lineTo(position.x, position.y);
			}
			const end = point(horizontal ? length : fixed, horizontal ? fixed : length);
			context.lineTo(end.x, end.y);
			context.stroke();
		};
		const firstVisibleRow = grid.card.matches('.main-scroll') ? (GRID_SIZE - (grid.card.scrollTop % GRID_SIZE)) % GRID_SIZE : 0;
		for (let y = firstVisibleRow; y <= height; y += GRID_SIZE) drawLine(true, y);
		for (let x = 0; x <= width; x += GRID_SIZE) drawLine(false, x);
	}

	private syncReveal(grid: CardGrid): void {
		if (!grid.card.matches('.main-scroll')) return;
		grid.overlay.style.setProperty('--grid-origin-x', `${grid.state.origin.x}px`);
		grid.overlay.style.setProperty('--grid-origin-y', `${grid.state.origin.y}px`);
		grid.overlay.style.setProperty('--grid-radius', `${grid.state.radius}px`);
	}

	private drawWaveFront(
		context: CanvasRenderingContext2D,
		width: number,
		height: number,
		origin: Point,
		radius: number,
		subtle: boolean,
		accent: string,
	): void {
		const alpha = (subtle ? 0.78 : 1) * 0.68;
		const drawCrossing = (x: number, y: number, dx: number, dy: number): void => {
			const endX = Math.min(width, x + dx * GRID_SIZE);
			const endY = Math.min(height, y + dy * GRID_SIZE);
			const startDistance = Math.abs(x - origin.x) + Math.abs(y - origin.y);
			const endDistance = Math.abs(endX - origin.x) + Math.abs(endY - origin.y);
			const lowDistance = Math.min(startDistance, endDistance);
			const highDistance = Math.max(startDistance, endDistance);
			if (radius < lowDistance || radius > highDistance || highDistance === lowDistance) return;

			const progress = (radius - lowDistance) / (highDistance - lowDistance);
			const startsAtLowDistance = startDistance <= endDistance;
			const startX = startsAtLowDistance ? x : endX;
			const startY = startsAtLowDistance ? y : endY;
			const finishX = startsAtLowDistance ? endX : x;
			const finishY = startsAtLowDistance ? endY : y;
			const headX = startX + (finishX - startX) * progress;
			const headY = startY + (finishY - startY) * progress;
			context.strokeStyle = this.beamGradient(context, startX, startY, headX, headY, alpha, accent);
			context.beginPath();
			context.moveTo(startX, startY);
			context.lineTo(headX, headY);
			context.stroke();
			this.drawBeamHead(context, headX, headY, alpha, subtle, accent);
		};

		// Trace only the diamond-shaped wavefront. CSS keeps the complete grid visible underneath.
		for (let x = 0; x <= width; x += GRID_SIZE) {
			const remaining = radius - Math.abs(x - origin.x);
			if (remaining < 0) continue;
			for (const direction of [-1, 1]) {
				const targetY = origin.y + remaining * direction;
				if (targetY >= 0 && targetY <= height) {
					drawCrossing(x, Math.floor(targetY / GRID_SIZE) * GRID_SIZE, 0, 1);
				}
			}
		}

		for (let y = 0; y <= height; y += GRID_SIZE) {
			const remaining = radius - Math.abs(y - origin.y);
			if (remaining < 0) continue;
			for (const direction of [-1, 1]) {
				const targetX = origin.x + remaining * direction;
				if (targetX >= 0 && targetX <= width) {
					drawCrossing(Math.floor(targetX / GRID_SIZE) * GRID_SIZE, y, 1, 0);
				}
			}
		}
	}

	private drawPointerHighlight(
		grid: CardGrid,
		context: CanvasRenderingContext2D,
		pointer: Point,
		accent: string,
	): void {
		const { x: pointerX, y: pointerY } = pointer;
		const { width, height } = grid;
		const subtle = grid.overlay.classList.contains('jk-neon-grid-overlay--subtle');
		const reach = GRID_SIZE * 3.5;
		const minX = Math.max(0, Math.floor((pointerX - reach - GRID_SIZE) / GRID_SIZE) * GRID_SIZE);
		const maxX = Math.min(width, Math.ceil((pointerX + reach + GRID_SIZE) / GRID_SIZE) * GRID_SIZE);
		const minY = Math.max(0, Math.floor((pointerY - reach - GRID_SIZE) / GRID_SIZE) * GRID_SIZE);
		const maxY = Math.min(height, Math.ceil((pointerY + reach + GRID_SIZE) / GRID_SIZE) * GRID_SIZE);
		context.lineWidth = subtle ? 1.35 : 1.7;
		context.shadowColor = accent;
		context.shadowBlur = subtle ? 5 : 14;

		const strokes: Point[][] = Array.from({ length: 5 }, () => []);
		const heads: Point[] = [];
		for (let x = minX; x <= maxX; x += GRID_SIZE) {
			for (let y = minY; y <= maxY; y += GRID_SIZE) {
				for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
					const endX = Math.min(width, x + dx * GRID_SIZE);
					const endY = Math.min(height, y + dy * GRID_SIZE);
					const closestX = Math.max(x, Math.min(endX, pointerX));
					const closestY = Math.max(y, Math.min(endY, pointerY));
					const distance = Math.abs(pointerX - closestX) + Math.abs(pointerY - closestY);
					if (distance > reach) continue;

					const intensity = Math.exp(-distance / (GRID_SIZE * 2));
					const bucket = Math.max(0, Math.min(4, Math.floor(intensity * 5)));
					strokes[bucket].push({ x, y }, { x: endX, y: endY });
					if (distance < GRID_SIZE * 0.6) {
						heads.push({ x: closestX, y: closestY });
					}
				}
			}
		}
		for (let bucket = 0; bucket < strokes.length; bucket++) {
			const segments = strokes[bucket];
			if (!segments.length) continue;
			context.globalAlpha = (bucket + 1) / strokes.length * (subtle ? 0.28 : 0.7);
			context.strokeStyle = accent;
			context.beginPath();
			for (let index = 0; index < segments.length; index += 2) {
				context.moveTo(segments[index].x, segments[index].y);
				context.lineTo(segments[index + 1].x, segments[index + 1].y);
			}
			context.stroke();
		}
		context.globalAlpha = 1;
		for (const head of heads) this.drawBeamHead(context, head.x, head.y, subtle ? 0.28 : 0.7, subtle, accent);
	}

	private beamGradient(
		context: CanvasRenderingContext2D,
		x1: number,
		y1: number,
		x2: number,
		y2: number,
		alpha: number,
		accent: string,
	): CanvasGradient {
		const gradient = context.createLinearGradient(x1, y1, x2, y2);
		gradient.addColorStop(0, `color-mix(in srgb, ${accent} 0%, transparent)`);
		gradient.addColorStop(0.7, `color-mix(in srgb, ${accent} ${alpha * 65}%, transparent)`);
		gradient.addColorStop(1, `color-mix(in srgb, white ${alpha * 100}%, transparent)`);
		return gradient;
	}

	private drawBeamHead(
		context: CanvasRenderingContext2D,
		x: number,
		y: number,
		alpha: number,
		subtle: boolean,
		accent: string,
	): void {
		context.save();
		context.fillStyle = `color-mix(in srgb, white ${Math.min(100, (alpha + 0.18) * 100)}%, transparent)`;
		context.shadowColor = accent;
		context.shadowBlur = subtle ? 5 : 12;
		context.beginPath();
		context.arc(x, y, subtle ? 1.25 : 1.8, 0, Math.PI * 2);
		context.fill();
		context.restore();
	}

	private accentColor(element: HTMLElement): string {
		return getComputedStyle(element).getPropertyValue('--accent-primary').trim() || 'rgb(150, 90, 255)';
	}

	private isReducedMotion(): boolean {
		return this.reducedMotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	}

	private releaseCard(card: HTMLElement): void {
		if (!this.activeCards.delete(card)) return;
		const grid = this.grids.get(card);
		if (!grid) return;
		grid.pointerInside = false;
		grid.overlay.classList.remove('jk-neon-grid-pointer-active');
		this.startPropagation(grid, { x: grid.width, y: grid.contentHeight / 2 });
	}

	private releaseActiveCards(): void {
		for (const card of [...this.activeCards]) this.releaseCard(card);
	}

	private cancelFrame(card: HTMLElement): void {
		const frame = this.frames.get(card);
		if (frame !== undefined) cancelAnimationFrame(frame);
		this.frames.delete(card);
	}

	private removeDetachedCards(): void {
		for (const [card, grid] of this.grids) {
			if (!card.isConnected) {
				this.activeCards.delete(card);
				this.cancelFrame(card);
				this.resizeObserver?.unobserve(card);
				this.intersectionObserver?.unobserve(card);
				grid.overlay.remove();
				this.grids.delete(card);
			}
		}
	}

	private clearAll(): void {
		if (this.scrollFrame) cancelAnimationFrame(this.scrollFrame);
		this.scrollFrame = 0;
		this.activeCards.clear();
		for (const [card, grid] of this.grids) {
			this.cancelFrame(card);
			this.resizeObserver?.unobserve(card);
			this.intersectionObserver?.unobserve(card);
			grid.overlay.remove();
		}
		this.grids.clear();
	}
}
