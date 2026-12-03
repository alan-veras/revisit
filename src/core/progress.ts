import type { Card as FsrsCard } from 'ts-fsrs';
import { daysBetween } from './day';
import { State } from './scheduler';
import { RevlogEntry } from './types';

export interface ProgressPoint {
	t: number;
	grade: number;
	/** days the card was scheduled for by this grade; 0 when the log does not say */
	interval: number;
}

export interface Progress {
	state: 'New' | 'Learning' | 'Review' | 'Relearning';
	reviews: number;
	lapses: number;
	/** current interval in days (0 while the card is in steps) */
	interval: number;
	points: ProgressPoint[];
	/** newest first */
	last: { t: number; grade: number }[];
}

const NAMES = { [State.New]: 'New', [State.Learning]: 'Learning', [State.Review]: 'Review', [State.Relearning]: 'Relearning' } as const;

/** A lapse: Again on a card that had left learning. The data screen and Progress count the same lines. */
export const isLapse = (e: RevlogEntry): boolean => e.grade === 1 && e.state === State.Review;

/** The grades of one card (its key), oldest first. */
export function cardLog(log: RevlogEntry[], key: string): RevlogEntry[] {
	return log.filter((e) => e.id === key).sort((a, b) => a.t.localeCompare(b.t));
}

/**
 * What the log says of one card, with its schedule. A card with no schedule is new, whatever the log holds.
 * Lapses come from the log, which keeps every device and outlives a schedule that started over; the schedule's own count
 * is the floor, for lines that carry no state or were left under another key.
 */
export function summarize(entries: RevlogEntry[], card: FsrsCard | undefined): Progress {
	const points = entries.map((e): ProgressPoint => {
		const t = new Date(e.t).getTime();
		// the interval a grade gave: from the grade to the due time it set
		const days = e.due ? Math.max(0, daysBetween(new Date(e.t), new Date(e.due))) : 0;
		return { t, grade: e.grade, interval: days };
	});
	return {
		state: NAMES[card?.state ?? State.New],
		reviews: card?.reps ?? entries.length,
		lapses: Math.max(entries.filter(isLapse).length, card?.lapses ?? 0),
		interval: card && card.state === State.Review ? card.scheduled_days : 0,
		points: card ? points : [],
		last: entries.slice(-8).reverse().map((e) => ({ t: new Date(e.t).getTime(), grade: e.grade })),
	};
}

/** Height of an interval on the chart, 0 (a day or less) to 1 (a year or more), on a log scale. */
export function height(days: number): number {
	return Math.min(1, Math.log(Math.max(1, days)) / Math.log(365));
}
