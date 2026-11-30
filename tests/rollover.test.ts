import { describe, expect, it } from 'vitest';
import { buildItems, buildQueue, nextCardLabel, today } from '../src/core/queue';
import { dueLabel, freshCard, Scheduler, State, toStored } from '../src/core/scheduler';
import type { Card, CardState, RevlogEntry } from '../src/core/types';

const scheduler = new Scheduler(0.9);
const card = (id: string): Card => ({ id, type: 'Question', front: `q ${id}`, back: 'a', topics: [], source: '', start: 0, end: 0 });
const r = (c: Parameters<Scheduler['retrievability']>[0], n: Date) => scheduler.retrievability(c, n);
/** a card that just became a review at 23:33, due "1d" later */
const graduated = (at: Date) => ({ ...freshCard(at), state: State.Review, stability: 0.5, difficulty: 6, reps: 4, scheduled_days: 1, last_review: at, due: new Date(at.getTime() + 86_400_000) });

describe('the day turns at 04:00', () => {
	const evening = new Date(2026, 10, 30, 23, 33);
	const state: Record<string, CardState> = { lgrd001: { st: 'active', fsrs: toStored(graduated(evening)) } };
	const items = () => buildItems([card('lgrd001')], state);

	it('a card due tomorrow is not asked minutes after midnight, but the next morning', () => {
		expect(buildQueue(items(), { now: new Date(2026, 11, 1, 0, 5), log: [], retrievability: r })).toHaveLength(0);
		expect(buildQueue(items(), { now: new Date(2026, 11, 1, 3, 59), log: [], retrievability: r })).toHaveLength(0);
		expect(buildQueue(items(), { now: new Date(2026, 11, 1, 4, 0), log: [], retrievability: r })).toHaveLength(1);
	});

	it('labels count the same days', () => {
		const due = graduated(evening);
		expect(dueLabel(due, new Date(2026, 11, 1, 0, 5))).toBe('1d');
		expect(nextCardLabel(items(), new Date(2026, 11, 1, 0, 5))).toBe('Next card tomorrow');
	});

	it('FSRS sees no day gone by after midnight, and one the next morning', () => {
		const c = graduated(evening);
		const night = scheduler.preview(c, new Date(2026, 11, 1, 0, 5))[3].card;
		const sameEvening = scheduler.preview(c, new Date(2026, 10, 30, 23, 50))[3].card;
		const morning = scheduler.preview(c, new Date(2026, 11, 1, 9, 0))[3].card;
		expect(night.stability).toBeCloseTo(sameEvening.stability, 6);
		expect(morning.stability).toBeGreaterThan(night.stability);
	});

	it('new cards introduced after midnight count against the evening before', () => {
		const entry = (t: Date): RevlogEntry => ({ id: 'lnew001', t: t.toISOString(), grade: 3, seconds: 5, type: 'Question', new: true, extra: false });
		expect(today([entry(new Date(2026, 10, 30, 23, 0))], new Date(2026, 11, 1, 1, 0)).introduced).toBe(1);
		expect(today([entry(new Date(2026, 11, 1, 1, 0))], new Date(2026, 11, 1, 9, 0)).introduced).toBe(0);
	});
});
