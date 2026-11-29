import type { ElementRef } from '@angular/core';
import { Component, computed, inject, input, model, signal, viewChild } from '@angular/core';
import { I18nService } from '@api/i18n.service';
import { imageUrl } from '@shared/helpers/proxy-image';
import { TuiButton, TuiIcon } from '@taiga-ui/core';

@Component({
	imports: [TuiButton, TuiIcon],
	selector: 'app-image-gallery',
	styleUrl: './image-gallery.scss',
	templateUrl: './image-gallery.html',
})
export class ImageGalleryComponent {
	readonly images = input<readonly string[]>([]);
	readonly galleryImages = input<readonly string[]>([]);
	readonly alt = input('');
	readonly startIndex = model(0);
	readonly viewerIndex = signal<number | null>(null);
	readonly slideDirection = signal<'next' | 'previous' | null>(null);
	readonly viewerSlideDirection = signal<'next' | 'previous' | null>(null);
	readonly track = viewChild<ElementRef<HTMLDivElement>>('track');
	readonly i18n = inject(I18nService);
	readonly visibleImages = computed(() => this.images().slice(this.startIndex(), this.startIndex() + 5));
	readonly viewerImages = computed(() => (this.galleryImages().length ? this.galleryImages() : this.images()));
	readonly viewerImage = computed(() => {
		const index = this.viewerIndex();
		return index === null ? '' : (this.viewerImages()[index] ?? '');
	});

	readonly canGoPrevious = computed(() => this.startIndex() > 0);
	readonly canGoNext = computed(() => this.startIndex() + 5 < this.images().length);
	readonly viewerPosition = computed(() => (this.viewerIndex() ?? 0) + 1);
	readonly getImageUrl = imageUrl;
	private slideTimer?: ReturnType<typeof setTimeout>;
	private viewerSlideStartTimer?: ReturnType<typeof setTimeout>;
	private viewerSlideEndTimer?: ReturnType<typeof setTimeout>;
	private viewerTouchStart: { x: number; y: number } | null = null;

	openAt(index: number): void {
		if (this.viewerImages().length) {
			this.clearViewerAnimation();
			this.viewerIndex.set(Math.max(0, Math.min(index, this.viewerImages().length - 1)));
		}
	}

	openImage(image: string): void {
		const index = this.viewerImages().indexOf(image);
		this.openAt(index >= 0 ? index : 0);
	}

	close(): void {
		this.clearViewerAnimation();
		this.viewerIndex.set(null);
	}

	previous(): void {
		const index = this.viewerIndex();
		const count = this.viewerImages().length;
		if (index !== null && count > 1) {
			this.animateViewer((index - 1 + count) % count, 'previous');
		}
	}

	next(): void {
		const index = this.viewerIndex();
		const count = this.viewerImages().length;
		if (index !== null && count > 1) {
			this.animateViewer((index + 1) % count, 'next');
		}
	}

	onViewerTouchStart(event: TouchEvent): void {
		const touch = event.touches.item(0);
		this.viewerTouchStart = touch ? { x: touch.clientX, y: touch.clientY } : null;
	}

	onViewerTouchEnd(event: TouchEvent): void {
		const direction = this.getSwipeDirection(this.viewerTouchStart, event.changedTouches.item(0));
		this.viewerTouchStart = null;
		if (direction === 'next') this.next();
		if (direction === 'previous') this.previous();
	}

	onTouchCancel(): void {
		this.viewerTouchStart = null;
	}

	onKeydown(event: KeyboardEvent): void {
		if (event.key === 'Escape') {
			event.preventDefault();
			this.close();
		} else if (event.key === 'ArrowLeft') {
			event.preventDefault();
			this.previous();
		} else if (event.key === 'ArrowRight') {
			event.preventDefault();
			this.next();
		}
	}

	previousSlide(): void {
		this.animateSlide('previous');
		this.startIndex.update((index) => Math.max(0, index - 1));
		this.scrollTrackToStart();
	}

	nextSlide(): void {
		this.animateSlide('next');
		this.startIndex.update((index) => Math.min(Math.max(0, this.images().length - 5), index + 1));
		this.scrollTrackToStart();
	}

	private scrollTrackToStart(): void {
		const track = this.track()?.nativeElement;
		if (!track) return;
		const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		track.scrollTo({ left: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
	}

	private getSwipeDirection(
		start: { x: number; y: number } | null,
		end: Touch | null,
	): 'next' | 'previous' | null {
		if (!start || !end) return null;
		const deltaX = end.clientX - start.x;
		const deltaY = end.clientY - start.y;
		if (Math.abs(deltaX) < 40 || Math.abs(deltaX) < Math.abs(deltaY) * 1.25) return null;
		return deltaX < 0 ? 'next' : 'previous';
	}

	private animateViewer(index: number, direction: 'next' | 'previous'): void {
		this.clearViewerAnimation();
		this.viewerIndex.set(index);
		this.viewerSlideStartTimer = setTimeout(() => {
			this.viewerSlideStartTimer = undefined;
			this.viewerSlideDirection.set(direction);
			this.viewerSlideEndTimer = setTimeout(() => {
				this.viewerSlideDirection.set(null);
				this.viewerSlideEndTimer = undefined;
			}, 240);
		}, 0);
	}

	private clearViewerAnimation(): void {
		if (this.viewerSlideStartTimer !== undefined) clearTimeout(this.viewerSlideStartTimer);
		if (this.viewerSlideEndTimer !== undefined) clearTimeout(this.viewerSlideEndTimer);
		this.viewerSlideStartTimer = undefined;
		this.viewerSlideEndTimer = undefined;
		this.viewerSlideDirection.set(null);
	}

	private animateSlide(direction: 'next' | 'previous'): void {
		this.slideDirection.set(null);
		if (this.slideTimer) clearTimeout(this.slideTimer);
		setTimeout(() => this.slideDirection.set(direction), 0);
		this.slideTimer = setTimeout(() => this.slideDirection.set(null), 260);
	}
}
