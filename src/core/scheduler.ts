import { Card as FsrsCard, createEmptyCard, fsrs, FSRS, State } from 'ts-fsrs';
import { DAY_STARTS_AT, daysBetween } from './day';
import { Grade, GRADES, StoredFsrs } from './types';

export { State };

export function toStored(card: FsrsCard): StoredFsrs {
	const { due, last_review, state, ...rest } = card;
	return { ...rest, state, due: due.toISOString(), ...(last_review ? { last_review: last_review.toISOString() } : {}) };
}

export function fromStored(s: StoredFsrs): FsrsCard {
	const { due, last_review, state, ...rest } = s;
	return { ...rest, state, due: new Date(due), ...(last_review ? { last_review: new Date(last_review) } : {}) };
}

export const freshCard = (now: Date): FsrsCard => createEmptyCard(now);

export function isNew(card: FsrsCard | undefined): boolean {
	return !card || card.state === State.New;
}

/** Button label: "10m", "3h", "4d", "400d". Days are never folded into months, so every screen says the same number. */
export function formatInterval(ms: number): string {
	const min = Math.max(1, Math.round(ms / 60000));
	if (min < 60) return `${min}m`;
	const h = Math.round(min / 60);
	if (h < 24) return `${h}h`;
	return `${Math.round(h / 24)}d`;
}

/**
 * When a card in review comes back, in study days (it is due from the start of that day, 04:00); otherwise the time left.
 * A card already due that is not asked today (a sibling of it was) comes `tomorrow`.
 */
export function dueLabel(card: FsrsCard, now: Date): string {
	const days = daysBetween(now, card.due);
	if (card.state === State.Review) return days >= 1 ? `${days}d` : 'tomorrow';
	return card.due <= now ? 'tomorrow' : formatInterval(card.due.getTime() - now.getTime());
}

/**
 * A previewed card, graded at `now`: the same interval, counted from the grade. Never run FSRS again for the grade:
 * its fuzz is seeded by the time, so it would give another number than the button showed.
 */
export function gradedAt(next: FsrsCard, now: Date): FsrsCard {
	// the preview sets last_review to the time it was drawn
	const shown = (next.last_review as Date).getTime();
	return { ...next, due: new Date(now.getTime() + next.due.getTime() - shown), last_review: now };
}

/**
 * ts-fsrs counts days by the UTC calendar; Revisit by the local study day (it turns at 04:00, see day.ts). Cards go into
 * FSRS with their local clock times, less the hours before the turn, written as UTC, so both calendars agree; they come
 * back out as real times.
 */
const SHIFT_MS = DAY_STARTS_AT * 3_600_000;
const toLocalFrame = (d: Date): Date => new Date(d.getTime() - d.getTimezoneOffset() * 60_000 - SHIFT_MS);
const fromLocalFrame = (f: Date): Date => {
	const d = new Date(f.getTime() + SHIFT_MS);
	return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds());
};

export class Scheduler {
	private f: FSRS;
	constructor(retention: number) {
		this.f = fsrs({ request_retention: retention, enable_fuzz: true });
	}

	/** The next card and the button label for each grade. */
	preview(card: FsrsCard, now: Date): Record<Grade, { card: FsrsCard; label: string }> {
		const at = toLocalFrame(now);
		// a last review ahead of this clock (another device's clock was wrong) counts as now: FSRS refuses negative days
		const last = card.last_review && card.last_review > now ? now : card.last_review;
		const p = this.f.repeat({ ...card, due: toLocalFrame(card.due), ...(last ? { last_review: toLocalFrame(last) } : {}) }, at);
		const out = {} as Record<Grade, { card: FsrsCard; label: string }>;
		for (const { grade } of GRADES) {
			let raw = p[grade].card;
			// leaving the steps, ts-fsrs can give Easy the same day as Good: as in Anki, Easy is at least a day later
			const good = p[3].card;
			if (grade === 4 && raw.state === State.Review && good.state === State.Review && raw.scheduled_days <= good.scheduled_days) {
				const days = good.scheduled_days + 1;
				raw = { ...raw, scheduled_days: days, due: new Date(raw.due.getTime() + (days - raw.scheduled_days) * 86_400_000) };
			}
			// days land on the same local hour N calendar days on; steps of minutes stay exact
			const due = raw.state === State.Review ? fromLocalFrame(raw.due) : new Date(now.getTime() + raw.due.getTime() - at.getTime());
			const next = { ...raw, due, last_review: now };
			// days are counted on the calendar, as everywhere else: a day over a change of the clock is 23 or 25 hours
			out[grade] = { card: next, label: next.state === State.Review ? `${daysBetween(now, next.due)}d` : formatInterval(next.due.getTime() - now.getTime()) };
		}
		return out;
	}

	retrievability(card: FsrsCard, now: Date): number {
		return card.state === State.New ? 0 : this.f.get_retrievability(card, now, false);
	}
}
