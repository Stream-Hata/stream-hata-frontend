import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { appConfig } from './app/app.config';

if (location.pathname.includes('/overlay')) {
	document.documentElement.classList.add('overlay-mode');
	document.documentElement.style.background = 'transparent';
	document.documentElement.style.colorScheme = 'normal';

	document.body?.classList.add('overlay-mode');

	if (document.body) {
		document.body.style.background = 'transparent';
	}
}

const tauri = (window as unknown as {
	__TAURI_INTERNALS__?: {
		invoke?: (command: string, args?: Record<string, unknown>) => Promise<unknown>;
	};
}).__TAURI_INTERNALS__;
const desktop = Boolean(tauri?.invoke) || navigator.userAgent.includes('NamelessStreamHataDesktop');
const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;

async function bootstrap(): Promise<void> {
	if (desktop && navigation?.type === 'reload' && tauri?.invoke) {
		try {
			if (await tauri.invoke('resume_session') === true) {
				return;
			}
		} catch {
			// Continue loading the app; the normal login screen can handle an expired session.
		}
	}

	bootstrapApplication(App, appConfig).catch((err) => console.error(err));
}

void bootstrap();
