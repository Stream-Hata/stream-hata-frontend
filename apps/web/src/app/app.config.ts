import type { ApplicationConfig } from '@angular/core';
import type { TuiStringHandler } from '@taiga-ui/cdk';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { ErrorHandler, inject, provideBrowserGlobalErrorListeners } from '@angular/core';
import { PreloadAllModules, provideRouter, withPreloading, withViewTransitions } from '@angular/router';

import { AppErrorHandler } from '@api/app-error-handler';
import { I18nService } from '@api/i18n.service';
import { provideTaiga, TUI_ICON_RESOLVER } from '@taiga-ui/core';
import { TUI_LANGUAGE } from '@taiga-ui/i18n';
import { routes } from './app.routes';
import { obsWidgetTokenInterceptor } from './interceptors/obs-widget-token.interceptor';

export const appConfig: ApplicationConfig = {
	providers: [
		provideBrowserGlobalErrorListeners(),
		{ provide: ErrorHandler, useClass: AppErrorHandler },
		provideRouter(
			routes,
			withPreloading(PreloadAllModules),
			withViewTransitions({
				skipInitialTransition: true,
				onViewTransitionCreated: ({ transition }) => {
					const isDesktop =
						navigator.userAgent.includes('NamelessStreamHataDesktop') ||
						'__TAURI_INTERNALS__' in window;
					if (isDesktop) transition.skipTransition();
				},
			}),
		),
		provideTaiga(),
		provideHttpClient(withInterceptors([obsWidgetTokenInterceptor])),
		{
			provide: TUI_LANGUAGE,
			useFactory: () => inject(I18nService).taigaLanguage,
		},
		{
			provide: TUI_ICON_RESOLVER,
			useValue: ((icon: string): string =>
				icon.startsWith('@tui.')
					? `assets/taiga-ui/icons/${icon.slice(5)}.svg`
					: `icons/svg/${icon}.svg`) satisfies TuiStringHandler<string>,
		},
	],
};
