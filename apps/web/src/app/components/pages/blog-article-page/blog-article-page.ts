import type { ElementRef } from '@angular/core';
import type { SafeHtml } from '@angular/platform-browser';
import type { BlogArticle, BlogLinkPreview } from '@api/blog.service';
import type { Subscription } from 'rxjs';
import { DatePipe } from '@angular/common';
import { Component, computed, DestroyRef, HostListener, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DomSanitizer } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { BlogService } from '@api/blog.service';
import { I18nService } from '@api/i18n.service';
import { imageUrl } from '@shared/helpers/proxy-image';
import { TuiButton, TuiHintDirective, TuiIcon } from '@taiga-ui/core';
import { TuiHintManual } from '@taiga-ui/core/portals/hint';
import { catchError, of } from 'rxjs';

@Component({
	imports: [DatePipe, RouterLink, TuiButton, TuiHintDirective, TuiHintManual, TuiIcon],
	selector: 'app-blog-article-page',
	styleUrl: './blog-article-page.scss',
	templateUrl: './blog-article-page.html',
})
export default class BlogArticlePage {
	readonly i18n = inject(I18nService);
	readonly imageUrl = imageUrl;
	private readonly blog = inject(BlogService);
	private readonly route = inject(ActivatedRoute);
	private readonly sanitizer = inject(DomSanitizer);
	private readonly destroyRef = inject(DestroyRef);

	readonly article = signal<BlogArticle | null>(null);
	readonly activeHeading = signal('');
	readonly lightbox = signal<{ images: string[]; index: number } | null>(null);
	readonly linkPreview = signal<{ href: string; domain: string; top: number; left: number; status: 'loading' | 'ready' | 'unavailable'; data?: BlogLinkPreview } | null>(null);
	private readonly sliderCleanups: (() => void)[] = [];
	private readonly linkPreviewCleanups: (() => void)[] = [];
	private linkPreviewRequest?: Subscription;
	private linkPreviewTimer?: ReturnType<typeof setTimeout>;
	private linkPreviewHideTimer?: ReturnType<typeof setTimeout>;
	readonly contentRef = viewChild<ElementRef<HTMLElement>>('articleContent');
	private observer?: IntersectionObserver;
	readonly loading = signal(true);
	readonly error = signal('');
	readonly coverSrc = computed(() => imageUrl(this.article()?.coverUrl));
	readonly reading = computed(() => {
		const content = this.article()?.content ?? '';
		const words = content
			.replace(/<[^>]*>/g, ' ')
			.trim()
			.split(/\s+/)
			.filter(Boolean)
			.length;

		return Math.max(1, Math.ceil(words / 180));
	});

	readonly rendered = computed(() => {
		const source = this.normalizeScreenshotGalleries(this.article()?.content ?? '');
		const toc: { id: string; text: string; level: number }[] = [];
		let index = 0;
		const html = source.replace(/<h([23])([^>]*)>([\s\S]*?)<\/h\1>/gi, (_match, level, attrs, inner) => {
			index += 1;
			const id = `article-heading-${index}`;
			const text = inner.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

			if (text) {
				toc.push({ id, text, level: Number(level) });
			}

			return `<h${level}${attrs} id="${id}">${inner}</h${level}>`;
		});

		return { html, toc };
	});

	readonly toc = computed(() => this.rendered().toc);
	readonly safeContent = computed<SafeHtml>(() =>
		this.sanitizer.bypassSecurityTrustHtml(this.rendered().html),
	);

	constructor() {
		const slug = this.route.snapshot.paramMap.get('slug') ?? '';
		this.load(slug);
		this.destroyRef.onDestroy(() => {
			this.observer?.disconnect();
			this.sliderCleanups.forEach((cleanup) => cleanup());
			this.linkPreviewCleanups.forEach((cleanup) => cleanup());
			this.clearLinkPreviewTimers();
			this.linkPreviewRequest?.unsubscribe();
		});
	}

	load(slug: string): void {
		if (!slug) {
			this.error.set(this.i18n.t('blog.notFound'));
			this.loading.set(false);

			return;
		}

		this.blog
			.get(slug)
			.pipe(
				catchError(() => of(null)),
				takeUntilDestroyed(this.destroyRef),
			)
			.subscribe((article) => {
				if (!article) {
					this.error.set(this.i18n.t('blog.notFound'));
				} else {
					this.article.set(article);
					document.title = `${article.title} · StreamHata`;
					setTimeout(() => {
						this.setupScrollSpy();
						this.setupScreenshotSliders();
						this.setupLinkPreviews();
					}, 50);
				}
				this.loading.set(false);
			});
	}

	scrollToHeading(event: MouseEvent, id: string): void {
		event.preventDefault();
		this.activeHeading.set(id);
		document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}

	private setupLinkPreviews(): void {
		const root = this.contentRef()?.nativeElement;
		if (!root) return;
		for (const link of root.querySelectorAll<HTMLAnchorElement>('a[href]')) {
			const onEnter = (): void => this.scheduleLinkPreview(link);
			const onLeave = (): void => this.scheduleLinkPreviewClose();
			link.addEventListener('mouseenter', onEnter);
			link.addEventListener('mouseleave', onLeave);
			link.addEventListener('focus', onEnter);
			link.addEventListener('blur', onLeave);
			this.linkPreviewCleanups.push(() => {
				link.removeEventListener('mouseenter', onEnter);
				link.removeEventListener('mouseleave', onLeave);
				link.removeEventListener('focus', onEnter);
				link.removeEventListener('blur', onLeave);
			});
		}
	}

	private scheduleLinkPreview(link: HTMLAnchorElement): void {
		this.clearLinkPreviewTimers();
		this.linkPreviewHideTimer = undefined;
		let target: URL;
		try {
			target = new URL(link.href);
		} catch {
			return;
		}
		if ((target.protocol !== 'https:' && target.protocol !== 'http:') || target.origin === location.origin) return;
		this.linkPreviewTimer = setTimeout(() => this.loadLinkPreview(link, target), 350);
	}

	private loadLinkPreview(link: HTMLAnchorElement, target: URL): void {
		const rect = link.getBoundingClientRect();
		this.linkPreview.set({ href: target.href, domain: target.hostname, top: rect.top, left: rect.left, status: 'loading' });
		this.linkPreviewRequest?.unsubscribe();
		this.linkPreviewRequest = this.blog.linkPreview(target.href).subscribe({
			next: (data) => {
				if (this.linkPreview()?.href === target.href) {
					this.linkPreview.update((preview) => preview ? { ...preview, status: 'ready', data } : null);
				}
			},
			error: () => {
				if (this.linkPreview()?.href === target.href) {
					this.linkPreview.update((preview) => preview ? { ...preview, status: 'unavailable' } : null);
				}
			},
		});
	}

	scheduleLinkPreviewClose(): void {
		if (this.linkPreviewTimer) clearTimeout(this.linkPreviewTimer);
		this.linkPreviewHideTimer = setTimeout(() => {
			this.linkPreviewRequest?.unsubscribe();
			this.linkPreview.set(null);
		}, 180);
	}

	private clearLinkPreviewTimers(): void {
		if (this.linkPreviewTimer) clearTimeout(this.linkPreviewTimer);
		if (this.linkPreviewHideTimer) clearTimeout(this.linkPreviewHideTimer);
		this.linkPreviewTimer = undefined;
		this.linkPreviewHideTimer = undefined;
	}

	private normalizeScreenshotGalleries(source: string): string {
		return source.replace(
			/(?:<p>)?&lt;div class=(?:&#34;|&quot;)blog-screenshots-slider(?:&#34;|&quot;)&gt;([\s\S]*?)&lt;\/div&gt;(?:<\/p>)?/gi,
			(match, escapedImages: string) => {
				const urls = Array.from(
					escapedImages.matchAll(
						/&lt;img\s+src=(?:&#34;|&quot;)(\/rgg-sync\/media\/file\/[\w.-]+)(?:&#34;|&quot;)[\s\S]*?&gt;/gi,
					),
					(image) => image[1],
				);
				if (!urls.length) return match;
				const images = urls.map((url) => `<img src="${url}" alt="Screenshot">`).join('');
				return `<p class="blog-screenshots-slider">${images}</p>`;
			},
		);
	}

	openLightbox(images: string[], index: number): void {
		this.lightbox.set({ images, index });
	}

	closeLightbox(): void {
		this.lightbox.set(null);
	}

	previousLightboxImage(): void {
		this.lightbox.update((viewer) =>
			viewer ? { ...viewer, index: (viewer.index - 1 + viewer.images.length) % viewer.images.length } : null,
		);
	}

	nextLightboxImage(): void {
		this.lightbox.update((viewer) =>
			viewer ? { ...viewer, index: (viewer.index + 1) % viewer.images.length } : null,
		);
	}

	@HostListener('window:scroll')
	onWindowScroll(): void {
		if (this.linkPreview()) this.scheduleLinkPreviewClose();
	}

	@HostListener('window:keydown', ['$event'])
	onLightboxKeydown(event: KeyboardEvent): void {
		if (!this.lightbox()) return;
		if (event.key === 'Escape') {
			event.preventDefault();
			this.closeLightbox();
		}
		if (event.key === 'ArrowLeft') {
			event.preventDefault();
			this.previousLightboxImage();
		}
		if (event.key === 'ArrowRight') {
			event.preventDefault();
			this.nextLightboxImage();
		}
	}

	private setupScreenshotSliders(): void {
		const root = this.contentRef()?.nativeElement;
		if (!root) return;
		for (const slider of root.querySelectorAll<HTMLElement>('.blog-screenshots-slider:not([data-ready])')) {
			slider.dataset['ready'] = 'true';
			const images = Array.from(slider.querySelectorAll<HTMLImageElement>(':scope > img'));
			if (!images.length) continue;
			const urls = images.map((image) => image.currentSrc || image.src);
			const track = document.createElement('div');
			track.className = 'blog-screenshots-track';
			track.tabIndex = 0;
			track.setAttribute('aria-label', this.i18n.t('blog.screenshots'));
			images.forEach((image, index) => {
				image.addEventListener('click', () => this.openLightbox(urls, index));
				image.addEventListener('keydown', (event) => {
					if (event.key === 'Enter' || event.key === ' ') {
						event.preventDefault();
						this.openLightbox(urls, index);
					}
				});
				image.tabIndex = 0;
				image.setAttribute('role', 'button');
				image.setAttribute('aria-label', `${this.i18n.t('blog.imageViewer')} ${index + 1} / ${images.length}`);
				const slide = document.createElement('div');
				slide.className = 'blog-screenshots-slide';
				slide.append(image);
				track.append(slide);
			});
			const previous = document.createElement('button');
			previous.type = 'button';
			previous.className = 'blog-screenshots-nav blog-screenshots-prev';
			previous.textContent = '‹';
			previous.setAttribute('aria-label', this.i18n.t('blog.previousScreenshot'));
			const next = document.createElement('button');
			next.type = 'button';
			next.className = 'blog-screenshots-nav blog-screenshots-next';
			next.textContent = '›';
			next.setAttribute('aria-label', this.i18n.t('blog.nextScreenshot'));
			const counter = document.createElement('span');
			counter.className = 'blog-screenshots-count';
			counter.setAttribute('aria-live', 'polite');
			previous.hidden = images.length < 2;
			next.hidden = images.length < 2;
			counter.hidden = images.length < 2;
			slider.replaceChildren(previous, track, next, counter);
			const updateButtons = (): void => {
				const max = track.scrollWidth - track.clientWidth;
				const index = Math.max(
					0,
					Math.min(images.length - 1, Math.round(track.scrollLeft / track.clientWidth)),
				);
				previous.disabled = index === 0;
				next.disabled = index >= images.length - 1 || max <= 1;
				counter.textContent = `${index + 1} / ${images.length}`;
			};
			const prevClick = (): void => track.scrollBy({ left: -track.clientWidth, behavior: 'smooth' });
			const nextClick = (): void => track.scrollBy({ left: track.clientWidth, behavior: 'smooth' });
			previous.addEventListener('click', prevClick);
			next.addEventListener('click', nextClick);
			track.addEventListener('scroll', updateButtons, { passive: true });
			window.addEventListener('resize', updateButtons);
			updateButtons();
			this.sliderCleanups.push(() => {
				previous.removeEventListener('click', prevClick);
				next.removeEventListener('click', nextClick);
				track.removeEventListener('scroll', updateButtons);
				window.removeEventListener('resize', updateButtons);
			});
		}
	}

	private setupScrollSpy(): void {
		if (typeof IntersectionObserver === 'undefined') {
			return;
		}

		this.observer?.disconnect();
		const root = this.contentRef()?.nativeElement;

		if (!root) {
			return;
		}

		const headings = Array.from(root.querySelectorAll<HTMLElement>('h2[id], h3[id]'));

		if (!headings.length) {
			return;
		}

		this.activeHeading.set(headings[0].id);
		this.observer = new IntersectionObserver(
			(entries) => {
				const visible = entries
					.filter((entry) => entry.isIntersecting)
					.sort((left, right) => left.boundingClientRect.top - right.boundingClientRect.top);

				if (visible[0]) {
					this.activeHeading.set((visible[0].target as HTMLElement).id);
				}
			},
			{ rootMargin: '-15% 0px -70% 0px', threshold: [0, 1] },
		);

		headings.forEach((heading) => this.observer?.observe(heading));
	}
}
