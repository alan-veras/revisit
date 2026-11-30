import { Card as FsrsCard, createEmptyCard, fsrs, FSRS, State } from 'ts-fsrs';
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

/** When a card in review comes back, in calendar days (it is due from the start of that day); otherwise the time left. */
export function dueLabel(card: FsrsCard, now: Date): string {
	const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
	const days = Math.round((startOf(card.due) - startOf(now)) / 86_400_000);
	return card.state === State.Review && days >= 1 ? `${days}d` : formatInterval(card.due.getTime() - now.getTime());
}

/**
 * A previewed card, graded at `now`: the same interval, counted from the grade. Never run FSRS again for the grade:
 * its fuzz is seeded by the time, so it would give another number than the button showed.
 */
export function gradedAt(next: FsrsCard, now: Date): FsrsCard {
	// ts-fsrs sets last_review to the time of the preview
	const shown = (next.last_review as Date).getTime();
	return { ...next, due: new Date(now.getTime() + next.due.getTime() - shown), last_review: now };
}

export class Scheduler {
	private f: FSRS;
	constructor(retention: number) {
		this.f = fsrs({ request_retention: retention, enable_fuzz: true });
	}

	/** The next card and the button label for each grade. */
	preview(card: FsrsCard, now: Date): Record<Grade, { card: FsrsCard; label: string }> {
		const p = this.f.repeat(card, now);
		const out = {} as Record<Grade, { card: FsrsCard; label: string }>;
		for (const { grade } of GRADES) {
			const next = p[grade].card;
			out[grade] = { card: next, label: formatInterval(next.due.getTime() - now.getTime()) };
		}
		return out;
	}

	retrievability(card: FsrsCard, now: Date): number {
		return card.state === State.New ? 0 : this.f.get_retrievability(card, now, false);
	}
}
