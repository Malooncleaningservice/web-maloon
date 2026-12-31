// ---------------------------------------------------------------------------
// Dates and times in the business's time zone.
//
// Job times are stored as exact moments. The server usually runs in UTC, so
// Date methods such as getHours(), getDay() and setHours() give the wrong hour
// or day here. Use these helpers for anything a person thinks of as local.
//
// Days are "YYYY-MM-DD" strings.
// ---------------------------------------------------------------------------

function validZone(value: string | undefined): string | null {
	const zone = value?.trim();
	if (!zone) return null;
	try {
		new Intl.DateTimeFormat('en-US', { timeZone: zone });
		return zone;
	} catch {
		return null;
	}
}

/** The zone set in the environment, or null if it is missing or not a real zone. */
export const configuredTimeZone = validZone(process.env.AGENTSAM_BUSINESS_TIMEZONE);

const TIME_ZONE = configuredTimeZone ?? 'America/New_York';

const formatter = new Intl.DateTimeFormat('en-US', {
	timeZone: TIME_ZONE, hourCycle: 'h23',
	year: 'numeric', month: '2-digit', day: '2-digit',
	hour: '2-digit', minute: '2-digit', second: '2-digit',
});

/** Local wall-clock time as "YYYY-MM-DDTHH:mm:ss". */
function wallClock(date: Date): string {
	const p = Object.fromEntries(formatter.formatToParts(date).map(x => [x.type, x.value]));
	return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
}

/** The exact moment of a local wall-clock time. */
function fromWallClock(wall: string): Date {
	const target = Date.parse(`${wall}Z`);
	let guess = target;
	// The second pass corrects times close to a daylight saving change.
	for (let i = 0; i < 2; i++) {
		guess += target - Date.parse(`${wallClock(new Date(guess))}Z`);
	}
	return new Date(guess);
}

/** ISO 8601 local time with offset, such as 2026-01-05T09:00:00-05:00. */
export function toLocalIso(date: Date): string {
	const wall = wallClock(date);
	const seconds = Math.floor(date.getTime() / 1000);
	const minutes = Math.round((Date.parse(`${wall}Z`) / 1000 - seconds) / 60);
	const abs = Math.abs(minutes);
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${wall}${minutes < 0 ? '-' : '+'}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

export function localDay(date: Date): string {
	return wallClock(date).slice(0, 10);
}

/** Minutes since local midnight. A job at exactly midnight has a date but no time. */
export function localMinutes(date: Date): number {
	const [h, m] = wallClock(date).slice(11).split(':').map(Number);
	return h * 60 + m;
}

/** For people, such as "Tue, Jan 5 at 9:00 AM", or only the day if there is no time yet. */
export function describeWhen(date: Date, lang: 'en' | 'es' = 'en'): string {
	const locale = lang === 'es' ? 'es-US' : 'en-US';
	const day = date.toLocaleDateString(locale, { timeZone: TIME_ZONE, weekday: 'short', month: 'short', day: 'numeric' });
	if (localMinutes(date) === 0) return day;
	const time = date.toLocaleTimeString(locale, { timeZone: TIME_ZONE, hour: 'numeric', minute: '2-digit' });
	return lang === 'es' ? `${day}, ${time}` : `${day} at ${time}`;
}

export function isDay(value: string): boolean {
	return /^\d{4}-\d{2}-\d{2}$/.test(value) && !isNaN(Date.parse(`${value}T00:00:00Z`));
}

export function startOfDay(day: string): Date {
	return fromWallClock(`${day}T00:00:00`);
}

export function addDays(day: string, days: number): string {
	const d = new Date(`${day}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() + days);
	return d.toISOString().slice(0, 10);
}

/** 0 = Sunday, as in WorkerAvailability.dayOfWeek. */
export function dayOfWeek(day: string): number {
	return new Date(`${day}T00:00:00Z`).getUTCDay();
}

/** Same local time on a later date, also across daylight saving changes. */
export function shiftLocal(date: Date, by: { days?: number; months?: number }): Date {
	const d = new Date(`${wallClock(date)}Z`);
	d.setUTCMonth(d.getUTCMonth() + (by.months ?? 0));
	d.setUTCDate(d.getUTCDate() + (by.days ?? 0));
	return fromWallClock(d.toISOString().slice(0, 19));
}

/** Reads a date and time. Without a zone or offset, it is taken as local. */
export function parseDateTime(value: string): Date {
	const local = value.match(/^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2})(?::(\d{2})(?:\.\d+)?)?)?$/);
	if (!local) return new Date(value);
	return fromWallClock(`${local[1]}T${local[2] ?? '00:00'}:${local[3] ?? '00'}`);
}
