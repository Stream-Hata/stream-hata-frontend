import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, of, switchMap, timer } from 'rxjs';
import { TwitchService } from './twitch.service';

export interface StreamScheduleSettings {
	enabled: boolean;
	daysOfWeek: number[];
	startTime: string;
	reminderMinutes: number;
}

const DEFAULT_SCHEDULE: StreamScheduleSettings = {
	enabled: false,
	daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
	startTime: '18:00',
	reminderMinutes: 60,
};

const WEEKDAYS = [
	{ value: 1, label: 'Пн' },
	{ value: 2, label: 'Вт' },
	{ value: 3, label: 'Ср' },
	{ value: 4, label: 'Чт' },
	{ value: 5, label: 'Пт' },
	{ value: 6, label: 'Сб' },
	{ value: 0, label: 'Вс' },
] as const;

const STORAGE_PREFIX = 'nsh.stream-schedule.v1';
const REMINDER_PREFIX = 'nsh.stream-schedule.last-reminder.v1';
const MINUTE = 60_000;
type TauriInvoke = (command: string, args?: Record<string, unknown>) => Promise<unknown>;

@Injectable({ providedIn: 'root' })
export class StreamScheduleService {
	private readonly twitch = inject(TwitchService);
	private readonly destroyRef = inject(DestroyRef);
	private readonly invoke = (window as unknown as {
		__TAURI_INTERNALS__?: { invoke?: TauriInvoke };
	}).__TAURI_INTERNALS__?.invoke;

	readonly weekdays = WEEKDAYS;
	readonly account = signal('');
	readonly schedule = signal<StreamScheduleSettings>({
		...DEFAULT_SCHEDULE,
		daysOfWeek: [...DEFAULT_SCHEDULE.daysOfWeek],
	});

	constructor() {
		if (!this.invoke) return;

		timer(0, 30_000)
			.pipe(
				switchMap(() => this.twitch.login().pipe(catchError(() => of(null)))),
				takeUntilDestroyed(this.destroyRef),
			)
			.subscribe((profile) => {
				const account = profile?.valid
					? (profile.user?.username || profile.user?.displayName || '').trim().toLowerCase()
					: '';
				if (account !== this.account()) this.loadAccount(account);
				if (account) this.checkReminder(account);
			});
	}

	setEnabled(enabled: boolean): void {
		this.update({ enabled });
	}

	setStartTime(startTime: string): void {
		if (/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(startTime)) this.update({ startTime });
	}

	setReminderMinutes(reminderMinutes: number): void {
		if ([10, 30, 60].includes(reminderMinutes)) this.update({ reminderMinutes });
	}

	toggleDay(day: number): void {
		const daysOfWeek = new Set(this.schedule().daysOfWeek);
		if (daysOfWeek.has(day)) daysOfWeek.delete(day);
		else daysOfWeek.add(day);
		this.update({ daysOfWeek: [...daysOfWeek].sort((a, b) => a - b) });
	}

	private update(patch: Partial<StreamScheduleSettings>): void {
		if (!this.account()) return;
		const next = { ...this.schedule(), ...patch };
		this.schedule.set(next);
		localStorage.setItem(`${STORAGE_PREFIX}.${this.account()}`, JSON.stringify(next));
	}

	private loadAccount(account: string): void {
		this.account.set(account);
		if (!account) {
			this.schedule.set({ ...DEFAULT_SCHEDULE, daysOfWeek: [...DEFAULT_SCHEDULE.daysOfWeek] });
			return;
		}
		try {
			const value = JSON.parse(
				localStorage.getItem(`${STORAGE_PREFIX}.${account}`) ?? 'null',
			) as Partial<StreamScheduleSettings> | null;
			const days = Array.isArray(value?.daysOfWeek)
				? value.daysOfWeek.filter((day): day is number => Number.isInteger(day) && day >= 0 && day <= 6)
				: DEFAULT_SCHEDULE.daysOfWeek;
			const reminderMinutes = value?.reminderMinutes;
			this.schedule.set({
				enabled: value?.enabled === true,
				daysOfWeek: [...new Set(days)],
				startTime:
					typeof value?.startTime === 'string' &&
					/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value.startTime)
						? value.startTime
						: DEFAULT_SCHEDULE.startTime,
				reminderMinutes: [10, 30, 60].includes(reminderMinutes ?? -1)
					? reminderMinutes!
					: DEFAULT_SCHEDULE.reminderMinutes,
			});
		} catch {
			this.schedule.set({ ...DEFAULT_SCHEDULE, daysOfWeek: [...DEFAULT_SCHEDULE.daysOfWeek] });
		}
	}

	private checkReminder(account: string): void {
		const schedule = this.schedule();
		if (!schedule.enabled || schedule.daysOfWeek.length === 0 || !this.invoke) return;
		const now = new Date();
		const [hours, minutes] = schedule.startTime.split(':').map(Number);
		for (let offset = 0; offset < 8; offset++) {
			const startsAt = new Date(now);
			startsAt.setDate(startsAt.getDate() + offset);
			startsAt.setHours(hours, minutes, 0, 0);
			if (!schedule.daysOfWeek.includes(startsAt.getDay())) continue;
			const dueAt = startsAt.getTime() - schedule.reminderMinutes * MINUTE;
			if (now.getTime() < dueAt || now.getTime() - dueAt > 2 * MINUTE) continue;
			const dateKey = `${startsAt.getFullYear()}-${startsAt.getMonth() + 1}-${startsAt.getDate()}`;
			const reminderKey = `${dateKey}.${schedule.startTime}.${schedule.reminderMinutes}`;
			const storageKey = `${REMINDER_PREFIX}.${account}`;
			if (localStorage.getItem(storageKey) === reminderKey) continue;
			localStorage.setItem(storageKey, reminderKey);
			void this.invoke('system_alert', {
				title: 'Сегодня стрим по расписанию',
				body: `Эфир начнётся в ${schedule.startTime}. Пора готовиться!`,
			}).catch(() => undefined);
			return;
		}
	}
}
