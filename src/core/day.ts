/**
 * The study day turns at 04:00 local, not at midnight (as in Anki): what is studied at 23:30 and at 00:30 belongs to
 * the same evening. Queue, labels, the daily cap of new cards and FSRS all count days from here.
 */
export const DAY_STARTS_AT = 4;

/** When the study day of `t` began. */
export function dayStart(t: Date): Date {
	const d = new Date(t);
	if (d.getHours() < DAY_STARTS_AT) d.setDate(d.getDate() - 1);
	d.setHours(DAY_STARTS_AT, 0, 0, 0);
	return d;
}

/** The last moment of the study day of `t`. */
export function dayEnd(t: Date): Date {
	const d = dayStart(t);
	d.setDate(d.getDate() + 1);
	return new Date(d.getTime() - 1);
}

export const sameDay = (a: Date, b: Date): boolean => dayStart(a).getTime() === dayStart(b).getTime();

/** Study days from `from` to `to` (a change of the clock in between still counts one day). */
export const daysBetween = (from: Date, to: Date): number => Math.round((dayStart(to).getTime() - dayStart(from).getTime()) / 86_400_000);
