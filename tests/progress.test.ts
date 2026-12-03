import { describe, expect, it } from 'vitest';
import { cardLog, height, summarize } from '../src/core/progress';
import { freshCard, State } from '../src/core/scheduler';
import { RevlogEntry } from '../src/core/types';

const e = (id: string, t: string, grade: number, due?: string, state?: number): RevlogEntry => ({ id, t, grade, seconds: 3, type: 'Question', new: false, extra: false, ...(due ? { due } : {}), ...(state !== undefined ? { state } : {}) });
const now = new Date(2026, 10, 1, 12);

describe('progress', () => {
	it('takes the grades of one key, oldest first, and keeps clozes apart', () => {
		const log = [e('a', '2026-10-02T10:00:00Z', 3), e('a-c2', '2026-10-01T10:00:00Z', 1), e('a', '2026-10-01T10:00:00Z', 1)];
		expect(cardLog(log, 'a').map((x) => x.grade)).toEqual([1, 3]);
		expect(cardLog(log, 'a-c2')).toHaveLength(1);
	});
	it('says New and no points for a card that was never scheduled', () => {
		const p = summarize([], undefined);
		expect(p).toMatchObject({ state: 'New', reviews: 0, points: [], last: [] });
	});
	it('reads state, counts and interval from the schedule', () => {
		const card = { ...freshCard(now), state: State.Review, reps: 5, lapses: 1, scheduled_days: 20 };
		const p = summarize([e('a', '2026-10-01T10:00:00Z', 3, '2026-10-04T10:00:00Z'), e('a', '2026-10-04T10:00:00Z', 1, '2026-10-05T10:00:00Z')], card);
		expect(p).toMatchObject({ state: 'Review', reviews: 5, lapses: 1, interval: 20 });
		expect(p.points.map((x) => x.interval)).toEqual([3, 1]);
		expect(p.last.map((x) => x.grade)).toEqual([1, 3]);
	});
	it('counts lapses from the log, as the data screen does, even after the schedule started over', () => {
		// forgotten twice while mature, then the card came back as new on another device: the schedule says 0
		const log = [e('a', '2026-10-01T10:00:00Z', 1, undefined, State.Review), e('a', '2026-10-01T10:01:00Z', 1, undefined, State.Relearning), e('a', '2026-10-05T10:00:00Z', 1, undefined, State.Review), e('a', '2026-10-06T10:00:00Z', 1, undefined, State.New)];
		const restarted = { ...freshCard(now), state: State.Review, reps: 2, lapses: 0 };
		expect(summarize(log, restarted).lapses).toBe(2);
		// lines with no state: the schedule's count stays
		expect(summarize([e('a', '2026-10-01T10:00:00Z', 1)], { ...restarted, lapses: 3 }).lapses).toBe(3);
	});
	it('puts a day at the bottom and a year at the top, on a log scale', () => {
		expect(height(0)).toBe(0);
		expect(height(1)).toBe(0);
		expect(height(365)).toBeCloseTo(1);
		expect(height(1000)).toBe(1);
		expect(height(19)).toBeGreaterThan(0.4);
	});
});
