import type { ElementRef } from '@angular/core';
import type { TranslationKey } from '@api/i18n.service';
import type { StreamerSite, StreamerSiteDesign } from '@api/streamer-site.service';
import type { TuiEditorToolType } from '@taiga-ui/editor';
import { Component, DestroyRef, effect, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { I18nService } from '@api/i18n.service';
import { StreamScheduleService } from '@api/stream-schedule.service';
import { StreamerSiteService } from '@api/streamer-site.service';
import { openOAuthInSystemBrowser } from '@shared/helpers/open-oauth-in-system-browser';
import { TuiButton, TuiIcon, TuiInput, TuiTextfield } from '@taiga-ui/core';
import { provideTuiEditor, TuiEditor, TuiEditorTool } from '@taiga-ui/editor';
import { TuiBadge, TuiInputColor, TuiInputFiles, TuiInputFilesDirective, TuiSwitch, TuiTextarea } from '@taiga-ui/kit';
import { catchError, finalize, forkJoin, of, timeout } from 'rxjs';
import { FeatureStatusNotice } from '../../ui/feature-status-notice';
import { UnstableBadge } from '../../ui/unstable-badge/unstable-badge';

const THEME_PRESETS = [
	{ id: 'midnight', labelKey: 'siteBuilder.themeMidnight', accentColor: '#9147ff', backgroundColor: '#120d1c' },
	{ id: 'neon', labelKey: 'siteBuilder.themeNeon', accentColor: '#22e0ff', backgroundColor: '#090b17' },
	{ id: 'paper', labelKey: 'siteBuilder.themePaper', accentColor: '#7c3aed', backgroundColor: '#f7f3fb' },
] as const;

const DEFAULT_DESIGN: StreamerSiteDesign = {
	preset: 'midnight',
	accentColor: '#9147ff',
	backgroundColor: '#120d1c',
	backgroundImage: '',
	themeSwitcher: false,
};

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
	TuiEditorTool.Img,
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

const TOOL_HINTS: Record<string, TranslationKey> = {
	'bold': 'siteBuilder.toolBold',
	'italic': 'siteBuilder.toolItalic',
	'underline': 'siteBuilder.toolUnderline',
	'strikethrough': 'siteBuilder.toolStrike',
	'font-style': 'siteBuilder.toolTextStyle',
	'fontsize': 'siteBuilder.toolFontSize',
	'font-size': 'siteBuilder.toolFontSize',
	'size': 'siteBuilder.toolFontSize',
	'align': 'siteBuilder.toolAlign',
	'link': 'siteBuilder.toolLink',
	'anchor': 'siteBuilder.toolAnchor',
	'orderedlist': 'siteBuilder.toolOrderedList',
	'ordered-list': 'siteBuilder.toolOrderedList',
	'un-ordered-list': 'siteBuilder.toolUnorderedList',
	'unorderedlist': 'siteBuilder.toolUnorderedList',
	'quote': 'siteBuilder.toolQuote',
	'code': 'siteBuilder.toolCode',
	'tex': 'siteBuilder.toolTex',
	'hr': 'siteBuilder.toolHr',
	'attach': 'siteBuilder.toolAttach',
	'undo': 'siteBuilder.toolUndo',
	'redo': 'siteBuilder.toolRedo',
	'clear': 'siteBuilder.toolClear',
	'color': 'siteBuilder.toolColor',
	'hilite': 'siteBuilder.toolHilite',
	'image': 'siteBuilder.toolImage',
	'img': 'siteBuilder.toolImage',
	'subscript': 'siteBuilder.toolSub',
	'superscript': 'siteBuilder.toolSup',
	'insert-table': 'siteBuilder.toolTable',
	'add-row-table': 'siteBuilder.toolRows',
	'rowscolumnsmanaging': 'siteBuilder.toolRows',
	'merge-cell': 'siteBuilder.toolMerge',
	'split-cell': 'siteBuilder.toolSplit',
	'group-add': 'siteBuilder.toolGroupAdd',
	'group-remove': 'siteBuilder.toolGroupRemove',
	'cell-color': 'siteBuilder.toolCellColor',
	'hilite-color': 'siteBuilder.toolHilite',
};

@Component({
	imports: [
		ReactiveFormsModule,
		TuiBadge,
		UnstableBadge,
		FeatureStatusNotice,
		TuiButton,
		TuiEditor,
		TuiIcon,
		TuiInput,
		TuiInputColor,
		TuiInputFiles,
		TuiInputFilesDirective,
		TuiSwitch,
		TuiTextarea,
		TuiTextfield,
	],
	providers: [provideTuiEditor()],
	selector: 'app-site-builder-page',
	styleUrl: './site-builder-page.scss',
	templateUrl: './site-builder-page.html',
})
export default class SiteBuilderPage {
	readonly tools = EDITOR_TOOLS;
	readonly editor = viewChild(TuiEditor);
	readonly editorHost = viewChild<ElementRef<HTMLElement>>('editorHost');
	readonly site = signal<StreamerSite | null>(null);
	readonly design = signal<StreamerSiteDesign>(DEFAULT_DESIGN);
	readonly themePresets = THEME_PRESETS;
	readonly sourceMode = signal(false);
	readonly loading = signal(true);
	readonly saving = signal(false);
	readonly uploading = signal(false);
	readonly published = signal(false);
	readonly error = signal('');
	readonly saved = signal(false);
	readonly schedule = inject(StreamScheduleService);
	readonly i18n = inject(I18nService);
	private readonly sites = inject(StreamerSiteService);
	private readonly destroyRef = inject(DestroyRef);
	private toolbarHintObserver?: MutationObserver;
	private loadWatchdog: ReturnType<typeof setTimeout> | undefined;

	readonly title = new FormControl('', { nonNullable: true });
	readonly slug = new FormControl('', { nonNullable: true });
	readonly description = new FormControl('', { nonNullable: true });
	readonly content = new FormControl('', { nonNullable: true });
	readonly accentColor = new FormControl(DEFAULT_DESIGN.accentColor, { nonNullable: true });
	readonly backgroundColor = new FormControl(DEFAULT_DESIGN.backgroundColor, { nonNullable: true });
	readonly backgroundImage = new FormControl<File | null>(null);

	constructor() {
		this.load();
		effect(() => {
			this.i18n.language();
			this.installToolbarHints();
		});
		this.destroyRef.onDestroy(() => {
			this.toolbarHintObserver?.disconnect();
			if (this.loadWatchdog) clearTimeout(this.loadWatchdog);
		});
	}

	load(): void {
		if (this.loadWatchdog) clearTimeout(this.loadWatchdog);
		this.loading.set(true);
		this.error.set('');
		this.loadWatchdog = setTimeout(() => {
			if (this.loading()) {
				this.loading.set(false);
				this.error.set(this.i18n.t('siteBuilder.errorLoad'));
			}
		}, 12_000);
		this.sites
			.current()
			.pipe(
				timeout({ first: 10_000 }),
				catchError(() => of(null)),
				takeUntilDestroyed(this.destroyRef),
				finalize(() => {
					if (this.loadWatchdog) clearTimeout(this.loadWatchdog);
					this.loadWatchdog = undefined;
					this.loading.set(false);
				}),
			)
			.subscribe((site) => {
				if (!site) {
					this.error.set(this.i18n.t('siteBuilder.errorLoad'));
				} else {
					this.site.set(site);
					this.title.setValue(site.title);
					this.slug.setValue(site.slug);
					this.description.setValue(site.description);
					this.content.setValue(site.content);
					this.published.set(site.published);
					this.design.set(site.design ?? DEFAULT_DESIGN);
					this.accentColor.setValue((site.design ?? DEFAULT_DESIGN).accentColor);
					this.backgroundColor.setValue((site.design ?? DEFAULT_DESIGN).backgroundColor);
				}
				setTimeout(() => this.installToolbarHints(), 60);
			});
	}

	publicUrl(): string {
		const slug = this.slug.value.trim();
		return slug ? `${window.location.origin}/site/${encodeURIComponent(slug)}` : '';
	}

	previewUrl(): string {
		const url = this.publicUrl();
		return url ? `${url}?preview=1` : '';
	}

	openPreview(event: MouseEvent): void {
		const url = this.previewUrl();
		if (!url) return;
		if ('__TAURI_INTERNALS__' in window) {
			event.preventDefault();
			openOAuthInSystemBrowser(url);
		}
	}

	save(): void {
		const title = this.title.value.trim();
		const slug = this.slug.value.trim().toLowerCase();
		if (!title || !slug) {
			this.error.set(this.i18n.t('siteBuilder.errorRequired'));
			return;
		}
		this.saving.set(true);
		this.error.set('');
		this.saved.set(false);
		this.sites
			.save({
				slug,
				title,
				description: this.description.value.trim(),
				content: this.content.value,
				published: this.published(),
				schedule: this.schedule.schedule(),
				design: this.design(),
			})
			.pipe(catchError((response) => {
				this.error.set(this.i18n.t(response?.error?.error === 'site address is already in use'
					? 'siteBuilder.errorTaken'
					: 'siteBuilder.errorSave'));
				return of(null);
			}), takeUntilDestroyed(this.destroyRef))
			.subscribe((site) => {
				this.saving.set(false);
				if (site) {
					this.site.set(site);
					this.saved.set(true);
				}
			});
	}

	selectTheme(preset: StreamerSiteDesign['preset']): void {
		const theme = THEME_PRESETS.find((item) => item.id === preset);
		this.design.update((current) => ({
			...current,
			preset,
			accentColor: theme?.accentColor ?? current.accentColor,
			backgroundColor: theme?.backgroundColor ?? current.backgroundColor,
		}));
		this.accentColor.setValue(theme?.accentColor ?? this.accentColor.value);
		this.backgroundColor.setValue(theme?.backgroundColor ?? this.backgroundColor.value);
	}

	setAccentColor(accentColor: string): void {
		this.design.update((current) => ({ ...current, preset: 'custom', accentColor }));
	}

	setBackgroundColor(backgroundColor: string): void {
		this.design.update((current) => ({ ...current, preset: 'custom', backgroundColor }));
	}

	toggleThemeSwitcher(event: Event): void {
		const themeSwitcher = (event.target as HTMLInputElement).checked;
		this.design.update((current) => ({ ...current, themeSwitcher }));
	}

	setBackgroundImage(event: Event): void {
		const input = event.target as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		this.backgroundImage.setValue(null, { emitEvent: false });
		if (!file) return;
		this.uploading.set(true);
		this.sites
			.upload(file)
			.pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroyRef))
			.subscribe((result) => {
				this.uploading.set(false);
				if (!result) {
					this.error.set(this.i18n.t('siteBuilder.errorBackground'));
					return;
				}
				this.design.update((current) => ({ ...current, backgroundImage: result.url }));
				this.error.set('');
			});
	}

	clearBackgroundImage(): void {
		this.design.update((current) => ({ ...current, backgroundImage: '' }));
	}

	preserveEditorSelection(): void {
		this.editor()?.editorService?.takeSelectionSnapshot();
	}

	pickImages(input: HTMLInputElement): void {
		this.preserveEditorSelection();
		input.click();
	}

	insertImages(event: Event): void {
		const input = event.target as HTMLInputElement;
		const files = Array.from(input.files ?? []);
		input.value = '';
		if (!files.length) return;

		this.uploading.set(true);
		this.error.set('');
		forkJoin(files.map((file) => this.sites.upload(file)))
			.pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroyRef))
			.subscribe((result) => {
				this.uploading.set(false);
				if (!result) {
					this.error.set(this.i18n.t('siteBuilder.errorImage'));
					return;
				}
				const images = result.map(({ url }) => `<img src="${this.escapeAttribute(url)}" alt="${this.escapeAttribute(this.i18n.t('siteBuilder.imageAlt'))}">`).join('');
				const block = files.length > 1
					? `<p class="blog-screenshots-slider">${images}</p>`
					: images;
				this.insertHtml(block);
			});
	}

	insertSchedule(): void {
		this.insertHtml('<p data-site-block="schedule">[[STREAMHATA_SCHEDULE_BLOCK]]</p>');
	}

	private insertHtml(html: string): void {
		const service = this.editor()?.editorService;
		const tiptap = service?.getOriginTiptapEditor();
		if (!service || !tiptap) {
			this.error.set(this.i18n.t('siteBuilder.errorEditor'));
			return;
		}
		const selection = service.getSelectionSnapshot();
		if (selection) {
			tiptap.commands.setTextSelection({
				from: Math.min(selection.anchor, selection.head),
				to: Math.max(selection.anchor, selection.head),
			});
		}
		tiptap.chain().focus().insertContent(html).run();
		const value = tiptap.getHTML();
		service.setValue(value);
		this.content.setValue(value);
		this.error.set('');
	}

	private escapeAttribute(value: string): string {
		return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
	}

	private escapeText(value: string): string {
		return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
	}

	private installToolbarHints(): void {
		const host = this.editorHost()?.nativeElement.querySelector<HTMLElement>('tui-editor');
		if (!host) return;
		const applyTitles = (): void => {
			for (const button of host.querySelectorAll<HTMLButtonElement>('tui-toolbar-host button')) {
				const automationId = button.getAttribute('automation-id') ?? '';
				const directive = button.getAttributeNames().find((name) => /^tui[a-z].*tool$/i.test(name)) ?? '';
				const raw = automationId.replace(/^toolbar__/, '').replace(/-button$/, '') || directive.replace(/^tui/i, '').replace(/tool$/i, '');
				const key = raw.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
				const label = TOOL_HINTS[key]
					? this.i18n.t(TOOL_HINTS[key])
					: key.replace(/[-_]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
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
}
