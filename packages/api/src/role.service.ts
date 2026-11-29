import type {
	AccessMembership,
	AccessRole,
	AccessRoles,
} from '@api/access.service';
import { computed, inject, Injectable, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AccessService } from '@api/access.service';
import { TwitchService } from '@api/twitch.service';
import { catchError, of, switchMap, tap, timer } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class RoleService {
	private readonly access = inject(AccessService);
	private readonly twitch = inject(TwitchService);
	readonly rolesLoaded = signal(false);
	readonly profileLoaded = signal(false);

	readonly roles = toSignal(
		timer(0, 30000).pipe(
			switchMap(() => this.access.get().pipe(catchError(() => of(null)))),
			tap(() => this.rolesLoaded.set(true)),
		),
		{ initialValue: null as AccessRoles | null },
	);

	readonly membership = toSignal(
		timer(0, 30000).pipe(
			switchMap(() => this.access.membership().pipe(catchError(() => of(null)))),
		),
		{ initialValue: null as AccessMembership | null },
	);

	readonly profile = toSignal(
		timer(0, 30000).pipe(
			switchMap(() => this.twitch.login().pipe(catchError(() => of(null)))),
			tap(() => this.profileLoaded.set(true)),
		),
		{ initialValue: null },
	);

	readonly login = computed(() => {
		const user = this.profile()?.user;

		return (user?.username || user?.displayName || '').trim().toLowerCase();
	});

	readonly role = computed<AccessRole>(() => {
		const login = this.login();
		const roles = this.roles();

		if (!login || !roles) {
			return 'viewer';
		}

		if (roles.owners.includes(login)) {
			return 'owner';
		}

		if (roles.admins.includes(login)) {
			return 'admin';
		}

		if (roles.moderators.includes(login)) {
			return 'moderator';
		}

		if (roles.vips.includes(login)) {
			return 'vip';
		}

		return 'streamer';
	});

	readonly isAdmin = computed(() => this.role() === 'owner' || this.role() === 'admin');
	readonly isGroupAdmin = computed(() => this.membership()?.groupAdmin === true);
	readonly canViewSecurity = computed(() => this.isAdmin() || this.isGroupAdmin());
}
