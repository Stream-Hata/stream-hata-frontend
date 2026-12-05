// @vitest-environment jsdom

import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NeonGridEffectService } from './neon-grid-effect.service';

describe('neon grid effect service', () => {
	let service: NeonGridEffectService;
	let getContext: ReturnType<typeof vi.spyOn>;
	let drawHead: ReturnType<typeof vi.fn>;
	let drawSegment: ReturnType<typeof vi.fn>;
	let clearCanvas: ReturnType<typeof vi.fn>;
	let previousMatchMedia: PropertyDescriptor | undefined;
	let previousIntersectionObserver: PropertyDescriptor | undefined;

	beforeEach(() => {
		const gradient = { addColorStop: vi.fn() };
		drawHead = vi.fn();
		drawSegment = vi.fn();
		clearCanvas = vi.fn();
		const context = {
			arc: drawHead,
			beginPath: vi.fn(),
			clearRect: clearCanvas,
			createLinearGradient: vi.fn(() => gradient),
			fill: vi.fn(),
			lineTo: drawSegment,
			moveTo: vi.fn(),
			restore: vi.fn(),
			save: vi.fn(),
			setTransform: vi.fn(),
			stroke: vi.fn(),
		};
		getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
		previousMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');
		previousIntersectionObserver = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
		Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn(() => ({ matches: true })) });
		Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: undefined });
		TestBed.configureTestingModule({ providers: [NeonGridEffectService] });
		service = TestBed.inject(NeonGridEffectService);
	});

	afterEach(() => {
		TestBed.resetTestingModule();
		getContext.mockRestore();
		if (previousMatchMedia) Object.defineProperty(window, 'matchMedia', previousMatchMedia);
		else Reflect.deleteProperty(window, 'matchMedia');
		if (previousIntersectionObserver) Object.defineProperty(window, 'IntersectionObserver', previousIntersectionObserver);
		else Reflect.deleteProperty(window, 'IntersectionObserver');
		vi.restoreAllMocks();
	});

	it('keeps the propagated page grid visible after the pointer leaves', () => {
		const page = document.createElement('div');
		page.className = 'main-scroll';
		page.getBoundingClientRect = vi.fn(() => ({
			x: 0,
			y: 0,
			top: 0,
			left: 0,
			right: 320,
			bottom: 180,
			width: 320,
			height: 180,
			toJSON: () => ({}),
		}));
		Object.defineProperties(page, {
			clientWidth: { configurable: true, value: 320 },
			clientHeight: { configurable: true, value: 180 },
			scrollHeight: { configurable: true, value: 180 },
		});
		const card = document.createElement('section');
		card.className = 'jk-card';
		const neighbor = document.createElement('section');
		neighbor.className = 'jk-card';
		page.append(card, neighbor);
		document.body.append(page);
		service.connect(document, '.main-scroll');
		const overlay = document.querySelector<HTMLElement>('.jk-neon-grid-overlay');
		expect(overlay).not.toBeNull();
		expect(overlay?.querySelector('canvas')).not.toBeNull();
		expect(getContext).toHaveBeenCalled();

		const move = new Event('pointermove', { bubbles: true }) as PointerEvent;
		Object.defineProperties(move, {
			clientX: { value: 56 },
			clientY: { value: 56 },
			pointerType: { value: 'mouse' },
		});
		card.dispatchEvent(move);
		expect(overlay?.classList.contains('jk-neon-grid-pointer-active')).toBe(true);
		expect(drawHead).toHaveBeenCalled();
		const drawsAfterEnter = clearCanvas.mock.calls.length;

		const moveToNeighbor = new Event('pointermove', { bubbles: true }) as PointerEvent;
		Object.defineProperties(moveToNeighbor, {
			clientX: { value: 260 },
			clientY: { value: 130 },
			pointerType: { value: 'mouse' },
		});
		neighbor.dispatchEvent(moveToNeighbor);
		expect(page.querySelectorAll('.jk-neon-grid-overlay')).toHaveLength(1);
		expect(clearCanvas).toHaveBeenCalledTimes(drawsAfterEnter + 1);

		const leave = new Event('pointerout', { bubbles: true }) as PointerEvent;
		Object.defineProperty(leave, 'relatedTarget', { value: null });
		card.dispatchEvent(leave);
		expect(overlay?.classList.contains('jk-neon-grid-pointer-active')).toBe(false);
		expect(document.querySelector('.jk-neon-grid-overlay')).toBe(overlay);
		expect(overlay?.querySelector('canvas')).not.toBeNull();
		page.remove();
	});

	it('uses a dimmer propagation treatment under the wheel', () => {
		const page = document.createElement('div');
		page.className = 'main-scroll';
		const wheel = document.createElement('section');
		wheel.className = 'jk-card wheel-stage-card';
		page.append(wheel);
		document.body.append(page);
		service.connect(document, '.main-scroll');
		expect(document.querySelector('.jk-neon-grid-overlay--subtle')).not.toBeNull();
		page.remove();
	});

	it('keeps the single page grid behind OBS preview cards', () => {
		const page = document.createElement('div');
		page.className = 'main-scroll';
		const card = document.createElement('section');
		card.className = 'jk-card';
		const preview = document.createElement('div');
		preview.className = 'obs-editor-canvas';
		card.append(preview);
		page.append(card);
		document.body.append(page);
		service.connect(document, '.main-scroll');
		expect(page.querySelectorAll('.jk-neon-grid-overlay')).toHaveLength(1);
		expect(card.querySelector('.jk-neon-grid-overlay')).toBeNull();
		page.remove();
	});

	it('removes the persistent page grid when disabled', () => {
		const page = document.createElement('div');
		page.className = 'main-scroll';
		document.body.append(page);
		service.connect(document, '.main-scroll');
		service.setEnabled(false);
		expect(document.querySelector('.jk-neon-grid-overlay')).toBeNull();
		page.remove();
	});

	it('cancels the animated grid when reduced motion is enabled', () => {
		Object.defineProperty(window, 'matchMedia', {
			configurable: true,
			value: vi.fn(() => ({ matches: false })),
		});
		const frame = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1);
		const cancelFrame = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
		const page = document.createElement('div');
		page.className = 'main-scroll';
		document.body.append(page);
		service.connect(document, '.main-scroll');
		const scheduledFrames = frame.mock.calls.length;

		service.setReducedMotion(true);

		expect(frame).toHaveBeenCalledTimes(scheduledFrames);
		expect(cancelFrame).toHaveBeenCalledWith(1);
		page.remove();
	});

	it('distorts the grid from the clicked point and restores it after the ripple fades', () => {
		Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn(() => ({ matches: false })) });
		const pendingFrames: FrameRequestCallback[] = [];
		vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
			pendingFrames.push(callback);
			return pendingFrames.length;
		});
		const page = document.createElement('div');
		page.className = 'main-scroll';
		page.getBoundingClientRect = vi.fn(() => ({
			x: 0,
			y: 0,
			top: 0,
			left: 0,
			right: 320,
			bottom: 180,
			width: 320,
			height: 180,
			toJSON: () => ({}),
		}));
		Object.defineProperties(page, {
			clientWidth: { configurable: true, value: 320 },
			clientHeight: { configurable: true, value: 180 },
			scrollHeight: { configurable: true, value: 180 },
		});
		document.body.append(page);
		service.connect(document, '.main-scroll');
		pendingFrames.shift()?.(performance.now() + 1_000);
		const segmentsBeforeClick = drawSegment.mock.calls.length;
		const headsBeforeClick = drawHead.mock.calls.length;

		page.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 72, clientY: 64 }));
		expect(document.querySelector('.jk-neon-grid-overlay--distorting')).not.toBeNull();
		pendingFrames.shift()?.(performance.now() + 16);

		const distortedSegments = drawSegment.mock.calls.slice(segmentsBeforeClick);
		expect(distortedSegments.length).toBeGreaterThan(0);
		expect(distortedSegments.some(([x, y]) => Number(x) % 1 !== 0 || Number(y) % 1 !== 0)).toBe(true);
		expect(drawHead).toHaveBeenCalledTimes(headsBeforeClick);
		expect(pendingFrames).toHaveLength(1);

		pendingFrames.shift()?.(performance.now() + 1_000);
		expect(document.querySelector('.jk-neon-grid-overlay--distorting')).toBeNull();
		expect(pendingFrames).toHaveLength(0);
		page.remove();
	});
});
