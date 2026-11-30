import { describe, expect, it } from 'vitest';
import type { Card as FsrsCard } from 'ts-fsrs';
import { freshCard, Scheduler, State } from '../src/core/scheduler';

const scheduler = new Scheduler(0.9);
/** A card in review (S=3) last graded at 22:00 local the day before, due 22:00 local today. */
const card = (): FsrsCard => ({
	...freshCard(new Date(2026, 10, 29, 22, 0)),
	state: State.Review,
	stability: 3,
	difficulty: 5,
	reps: 3,
	scheduled_days: 1,
	last_review: new Date(2026, 10, 29, 22, 0),
	due: new Date(2026, 10, 30, 22, 0),
});

describe('a day is the local calendar day, for FSRS too', () => {
	it('gives the same memory gain whatever the hour of the next local day', () => {
		const morning = scheduler.preview(card(), new Date(2026, 10, 30, 10, 0))[3].card;
		const night = scheduler.preview(card(), new Date(2026, 10, 30, 21, 30))[3].card;
		// one local day went by: FSRS must not treat it as a same-day review (that keeps S at 3)
		expect(morning.stability).toBeGreaterThan(5);
		expect(morning.stability).toBeCloseTo(night.stability, 6);
		expect(morning.scheduled_days).toBeGreaterThan(4);
	});

	it('treats a review on the same local day as the same day, even past 21:00 (UTC midnight in Fortaleza)', () => {
		const c = { ...card(), last_review: new Date(2026, 10, 30, 20, 0), due: new Date(2026, 10, 31, 20, 0) };
		const sameDay = scheduler.preview(c, new Date(2026, 10, 30, 21, 30))[3].card;
		const earlier = scheduler.preview(c, new Date(2026, 10, 30, 20, 30))[3].card;
		expect(sameDay.stability).toBeCloseTo(earlier.stability, 6);
	});

	it('keeps the real times outside: last review is now, minutes stay minutes, days land on the same local hour', () => {
		const now = new Date(2026, 10, 30, 22, 15);
		const p = scheduler.preview(card(), now);
		for (const g of [1, 2, 3, 4] as const) expect(p[g].card.last_review).toEqual(now);
		expect(p[1].card.state).toBe(State.Relearning);
		expect(p[1].label).toMatch(/m$/);
		expect(p[1].card.due.getTime() - now.getTime()).toBe(10 * 60_000);
		const good = p[3].card;
		expect(good.due.getHours()).toBe(22);
		expect(good.due.getMinutes()).toBe(15);
		expect(good.due.getTime() - now.getTime()).toBe(good.scheduled_days * 86_400_000);
		expect(p[3].label).toBe(`${good.scheduled_days}d`);
		const fresh = scheduler.preview(freshCard(now), now)[3];
		expect(fresh.card.due.getTime() - now.getTime()).toBe(10 * 60_000);
	});
});

describe('when a card held back comes', () => {
	it('says tomorrow for a card due today or before that is not in today\'s queue (a sibling was asked)', async () => {
		const { dueLabel } = await import('../src/core/scheduler');
		const now = new Date(2026, 10, 30, 12, 0);
		const overdue = { ...card(), due: new Date(2026, 10, 27, 9, 0) };
		expect(dueLabel(overdue, now)).toBe('tomorrow');
		expect(dueLabel({ ...card(), due: new Date(2026, 10, 30, 22, 0) }, now)).toBe('tomorrow');
		expect(dueLabel({ ...card(), state: State.Relearning, due: new Date(2026, 10, 30, 11, 0) }, now)).toBe('tomorrow');
		// still due later: unchanged
		expect(dueLabel({ ...card(), due: new Date(2026, 11, 2, 9, 0) }, now)).toBe('2d');
		expect(dueLabel({ ...card(), state: State.Relearning, due: new Date(2026, 10, 30, 12, 6) }, now)).toBe('6m');
	});
});
