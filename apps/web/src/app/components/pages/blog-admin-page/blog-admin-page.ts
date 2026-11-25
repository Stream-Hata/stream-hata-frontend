import type { Component, computed, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import type { BlogArticle, BlogStatus } from '@api/blog.service';
import type { TuiEditorToolType } from '@taiga-ui/editor';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { BlogService } from '@api/blog.service';
import { I18nService } from '@api/i18n.service';
import { RoleService } from '@api/role.service';
import { imageUrl } from '@shared/helpers/proxy-image';
import { TuiButton, TuiInput, TuiTextfield } from '@taiga-ui/core';
import { provideTuiEditor, TuiEditor, TuiEditorTool } from '@taiga-ui/editor';
import { catchError, forkJoin, of } from 'rxjs';

const EDITOR_TOOLS: readonly TuiEditorToolType[] = [
	TuiEditorTool.Bold,
	TuiEditorTool.Italic,
	TuiEditorTool.Underline,
	TuiEditorTool.Strikethrough,
	TuiEditorTool.Link,
	TuiEditorTool.Anchor,
	TuiEditorTool.List,
	TuiEditorTool.Quote,
	TuiEditorTool.Code,
	TuiEditorTool.Size,
	TuiEditorTool.Align,
	TuiEditorTool.Color,
	TuiEditorTool.Hilite,
	TuiEditorTool.HR,
	TuiEditorTool.Attach,
	TuiEditorTool.Table,
	TuiEditorTool.CellColor,
	TuiEditorTool.MergeCells,
	TuiEditorTool.SplitCells,
	TuiEditorTool.RowsColumnsManaging,
	TuiEditorTool.Sub,
	TuiEditorTool.Sup,
	TuiEditorTool.Details,
	TuiEditorTool.Group,
	TuiEditorTool.Tex,
	TuiEditorTool.Undo,
	TuiEditorTool.Clear,
];

@Component({
	imports: [
		DatePipe,
		ReactiveFormsModule,
		RouterLink,
		TuiButton,
		TuiEditor,
		TuiInput,
		TuiTextfield,
	],
	providers: [provideTuiEditor()],
	selector: 'app-blog-admin-page',
	styleUrl: './blog-admin-page.scss',
	templateUrl: './blog-admin-page.html',
})
export default class BlogAdminPage {
	readonly i18n = inject(I18nService);
	readonly role = inject(RoleService);
	readonly tools = EDITOR_TOOLS;
	readonly articleEditor = viewChild(TuiEditor);
	readonly editorHost = viewChild<ElementRef<HTMLElement>>('editorHost');
	private readonly blog = inject(BlogService);
	private readonly destroyRef = inject(DestroyRef);
	private toolbarHintObserver?: MutationObserver;

	readonly items = signal<BlogArticle[]>([]);
	readonly loading = signal(true);
	readonly saving = signal(false);
	readonly uploading = signal(false);
	readonly error = signal('');
	readonly saved = signal('');
	readonly pendingDelete = signal<BlogArticle | null>(null);
	readonly editing = signal<BlogArticle | null>(null);
	readonly creating = signal(false);
	readonly statusFilter = signal<BlogStatus | ''>('');
	readonly draftStatus = signal<BlogStatus>('draft');
	readonly editingId = computed(() => this.editing()?.id ?? 0);
	readonly statusLabels = computed<Record<BlogStatus, string>>(() => ({
		draft: this.i18n.t('blog.draft'),
		published: this.i18n.t('blog.published'),
	}));

	readonly titleControl = new FormControl('', { nonNullable: true });
	readonly slugControl = new FormControl('', { nonNullable: true });
	readonly excerptControl = new FormControl('', { nonNullable: true });
	readonly coverControl = new FormControl('', { nonNullable: true });
	readonly contentControl = new FormControl('', { nonNullable: true });
	readonly coverValue = toSignal(this.coverControl.valueChanges, { initialValue: this.coverControl.value });
	readonly coverPreview = computed(() => {
		const value = this.coverValue().trim();

		return value.startsWith('/') ? value : value ? imageUrl(value) : '';
	});

	constructor() {
		this.load();
		this.destroyRef.onDestroy(() => this.toolbarHintObserver?.disconnect());
	}

	load(): void {
		this.loading.set(true);
		this.blog
			.adminList({ status: this.statusFilter(), limit: 100 })
			.pipe(
				catchError(() => of(null)),
				takeUntilDestroyed(this.destroyRef),
			)
			.subscribe((response) => {
				if (response) {
					this.items.set(response.items);
				} else {
					this.error.set(this.i18n.t('blog.error'));
				}
				this.loading.set(false);
			});
	}

	filter(status: BlogStatus | ''): void {
		this.statusFilter.set(status);
		this.load();
	}

	newArticle(): void {
		setTimeout(() => this.installToolbarHints(), 50);
		this.creating.set(true);
		this.editing.set(null);
		this.draftStatus.set('draft');
		this.titleControl.setValue('');
		this.slugControl.setValue('');
		this.excerptControl.setValue('');
		this.coverControl.setValue('');
		this.contentControl.setValue('');
		this.error.set('');
		this.saved.set('');
	}

	edit(article: BlogArticle): void {
		this.blog
			.adminGet(article.id)
			.pipe(
				catchError(() => of(null)),
				takeUntilDestroyed(this.destroyRef),
			)
			.subscribe((full) => {
				if (!full) {
					this.error.set(this.i18n.t('blog.error'));

					return;
				}

				this.creating.set(false);
				this.editing.set(full);
				this.draftStatus.set(full.status);
				this.titleControl.setValue(full.title);
				this.slugControl.setValue(full.slug);
				this.excerptControl.setValue(full.excerpt);
				this.coverControl.setValue(full.coverUrl);
				this.contentControl.setValue(full.content ?? '');
				this.error.set('');
				this.saved.set('');
				setTimeout(() => this.installToolbarHints(), 50);
				window.scrollTo({ top: 0, behavior: 'smooth' });
			});
	}

	cancel(): void {
		this.creating.set(false);
		this.editing.set(null);
	}

	save(status: BlogStatus): void {
		const title = this.titleControl.value.trim();

		if (!title || this.saving()) {
			return;
		}

		this.saving.set(true);
		this.error.set('');
		this.saved.set('');

		const input = {
			title,
			slug: this.slugControl.value.trim(),
			excerpt: this.excerptControl.value.trim(),
			content: this.contentControl.value,
			coverUrl: this.coverControl.value.trim(),
			status,
		};
		const request = this.editing()
			? this.blog.update(this.editing()?.id ?? 0, input)
			: this.blog.create(input);

		request
			.pipe(
				catchError(() => of(null)),
				takeUntilDestroyed(this.destroyRef),
			)
			.subscribe((article) => {
				this.saving.set(false);
				if (!article) {
					this.error.set(this.i18n.t('blog.error'));

					return;
				}

				this.creating.set(false);
				this.editing.set(article);
				this.draftStatus.set(article.status);
				this.slugControl.setValue(article.slug);
				this.saved.set(this.i18n.t('blog.saved'));
				this.load();
			});
	}

	uploadCover(event: Event): void {
		const input = event.target as HTMLInputElement;
		const file = input.files?.[0];

		input.value = '';

		if (!file) {
			return;
		}

		this.uploading.set(true);
		this.error.set('');
		this.blog
			.upload(file)
			.pipe(
				catchError(() => of(null)),
				takeUntilDestroyed(this.destroyRef),
			)
			.subscribe((result) => {
				this.uploading.set(false);
				if (!result) {
					this.error.set(this.i18n.t('blog.error'));

					return;
				}

				this.coverControl.setValue(result.url);
			});
	}

	pickScreenshots(input: HTMLInputElement): void {
		this.articleEditor()?.editorService.takeSelectionSnapshot();
		input.click();
	}

	insertScreenshots(event: Event): void {
		const input = event.target as HTMLInputElement;
		const files = Array.from(input.files ?? []);

		input.value = '';
		if (!files.length) {
			return;
		}

		this.uploading.set(true);
		this.error.set('');
		forkJoin(files.map((file) => this.blog.upload(file)))
			.pipe(
				catchError(() => of(null)),
				takeUntilDestroyed(this.destroyRef),
			)
			.subscribe((uploads) => {
				this.uploading.set(false);
				if (!uploads) {
					this.error.set(this.i18n.t('blog.error'));
					return;
				}

				this.insertScreenshotGallery(uploads.map(({ url }) => url));
			});
	}

	private insertScreenshotGallery(urls: string[]): void {
		const editor = this.articleEditor()?.editorService;
		const tiptap = editor?.getOriginTiptapEditor();
		if (!editor || !tiptap) {
			this.error.set(this.i18n.t('blog.error'));
			return;
		}

		const selection = editor.getSelectionSnapshot();
		if (selection) {
			tiptap.commands.setTextSelection({
				from: Math.min(selection.anchor, selection.head),
				to: Math.max(selection.anchor, selection.head),
			});
		}

		const slides = urls.map((url) => `<img src="${this.escapeAttribute(url)}" alt="Screenshot">`).join('');
		const gallery = `<div class="blog-screenshots-slider">${slides}</div>`;
		tiptap.chain().focus().insertContent(gallery).run();

		let html = tiptap.getHTML();
		if (!html.includes('blog-screenshots-slider') || !urls.every((url) => html.includes(url))) {
			html = `${this.contentControl.value}${gallery}`;
			editor.setValue(html);
		}
		this.contentControl.setValue(html);
		this.error.set('');
	}

	private installToolbarHints(): void {
		const host = this.editorHost()?.nativeElement;
		if (!host) return;
		const applyTitles = (): void => {
			for (const button of host.querySelectorAll<HTMLButtonElement>('tui-toolbar-host button')) {
				const automationId = button.getAttribute('automation-id') ?? '';
				const directive = button.getAttributeNames().find((name) => /^tui[a-z].*tool$/i.test(name)) ?? '';
				const raw = automationId.replace(/^toolbar__/, '').replace(/-button$/, '') || directive.replace(/^tui/i, '').replace(/tool$/i, '');
				const key = raw.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
				const label = this.toolbarHint(key);
				if (label) {
					button.title = label;
					if (!button.getAttribute('aria-label')) button.setAttribute('aria-label', label);
				}
			}
		};
		this.toolbarHintObserver?.disconnect();
		this.toolbarHintObserver = new MutationObserver(applyTitles);
		this.toolbarHintObserver.observe(host, { childList: true, subtree: true });
		applyTitles();
	}

	private toolbarHint(key: string): string {
		const labels: Record<string, [string, string]> = {
			'bold': ['Жирный', 'Bold'],
			'italic': ['Курсив', 'Italic'],
			'underline': ['Подчёркивание', 'Underline'],
			'strikethrough': ['Зачёркивание', 'Strikethrough'],
			'font-style': ['Стиль текста', 'Text style'],
			'fontSize': ['Размер шрифта', 'Font size'],
			'fontsize': ['Размер шрифта', 'Font size'],
			'font-size': ['Размер шрифта', 'Font size'],
			'size': ['Размер шрифта', 'Font size'],
			'align': ['Выравнивание', 'Alignment'],
			'link': ['Вставить ссылку', 'Insert link'],
			'anchor': ['Якорь', 'Anchor'],
			'orderedlist': ['Нумерованный список', 'Ordered list'],
			'ordered-list': ['Нумерованный список', 'Ordered list'],
			'un-ordered-list': ['Маркированный список', 'Bulleted list'],
			'unordered-list': ['Маркированный список', 'Bulleted list'],
			'ordering-list': ['Список', 'List'],
			'quote': ['Цитата', 'Quote'],
			'task-list': ['Список задач', 'Task list'],
			'code': ['Код', 'Code'],
			'tex': ['Формула', 'Formula'],
			'hr': ['Горизонтальная линия', 'Horizontal line'],
			'attach': ['Прикрепить файл', 'Attach file'],
			'undo': ['Отменить', 'Undo'],
			'redo': ['Повторить', 'Redo'],
			'clear': ['Очистить форматирование', 'Clear formatting'],
			'color': ['Цвет текста', 'Text color'],
			'hilite': ['Цвет выделения', 'Highlight color'],
			'subscript': ['Нижний индекс', 'Subscript'],
			'superscript': ['Верхний индекс', 'Superscript'],
			'insert-table': ['Вставить таблицу', 'Insert table'],
			'add-row-table': ['Строки и столбцы', 'Rows and columns'],
			'rowscolumnsmanaging': ['Строки и столбцы', 'Rows and columns'],
			'merge-cell': ['Объединить ячейки', 'Merge cells'],
			'split-cell': ['Разделить ячейки', 'Split cells'],
			'group-add': ['Вставить группу', 'Insert group'],
			'group-remove': ['Удалить группу', 'Remove group'],
		};
		const known = labels[key];
		return known ? known[this.i18n.language() === 'en' ? 1 : 0] : key.replace(/[-_]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
	}

	private escapeAttribute(value: string): string {
		return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
	}

	remove(article: BlogArticle): void {
		this.pendingDelete.set(article);
	}

	confirmDelete(): void {
		const article = this.pendingDelete();

		if (!article) {
			return;
		}

		this.pendingDelete.set(null);
		this.blog
			.remove(article.id)
			.pipe(
				catchError(() => of(null)),
				takeUntilDestroyed(this.destroyRef),
			)
			.subscribe((result) => {
				if (!result) {
					this.error.set(this.i18n.t('blog.error'));

					return;
				}

				if (this.editing()?.id === article.id) {
					this.cancel();
				}
				this.load();
			});
	}
}
