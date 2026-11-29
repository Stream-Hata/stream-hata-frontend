import type { ApplicationConfig } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { provideTaiga, TUI_ICON_RESOLVER } from '@taiga-ui/core';

export const appConfig: ApplicationConfig = {
	providers: [
		provideHttpClient(),
		provideTaiga(),
		{
			provide: TUI_ICON_RESOLVER,
			useValue: (icon: string): string =>
				icon.startsWith('@tui.')
					? `assets/taiga-ui/icons/${icon.slice(5)}.svg`
					: `icons/svg/${icon}.svg`,
		},
		provideRouter([
			{ path: '', loadComponent: () => import('./pages/dashboard').then((page) => page.DashboardPage) },
			{ path: 'games', loadComponent: () => import('./pages/games').then((page) => page.GamesAdminPage) },
			{ path: 'games/:slug', loadComponent: () => import('./pages/game-edit').then((page) => page.GameEditPage) },
			{ path: 'synonyms', loadComponent: () => import('./pages/synonyms').then((page) => page.SynonymsPage) },
			{ path: 'users', loadComponent: () => import('./pages/users').then((page) => page.UsersPage) },
			{ path: 'users/:id', loadComponent: () => import('./pages/user-detail').then((page) => page.UserDetailPage) },
			{ path: 'plugins', loadComponent: () => import('./pages/plugins').then((page) => page.PluginsAdminPage) },
			{ path: 'feature-status', loadComponent: () => import('./pages/feature-status').then((page) => page.FeatureStatusAdminPage) },
			{ path: 'suggestions', loadComponent: () => import('./pages/suggestions').then((page) => page.SuggestionsAdminPage) },
			{ path: 'imports', loadComponent: () => import('./pages/imports').then((page) => page.ImportsPage) },
			{
				path: 'security',
				loadComponent: () => import('@admin-ui/security-admin-page/security-admin-page').then((page) => page.default),
			},
			{
				path: 'security/trust',
				loadComponent: () => import('@admin-ui/trust-admin-page/trust-admin-page').then((page) => page.default),
			},
			{ path: '**', redirectTo: '' },
		]),
	],
};
