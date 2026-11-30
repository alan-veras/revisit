import { describe, expect, it } from 'vitest';
import { freshCard, Scheduler, State, toStored } from '../src/core/scheduler';
import type { CardState } from '../src/core/types';
import { mergeStates } from '../src/store/data';

const scheduler = new Scheduler(0.9);
const now = new Date(2026, 10, 30, 12, 0);

describe('a device with its clock ahead', () => {
	it('a last review in the future does not break the buttons', () => {
		const card = { ...freshCard(now), state: State.Review, stability: 5, difficulty: 5, reps: 3, scheduled_days: 5, last_review: new Date(2026, 11, 2, 12, 0), due: now };
		const p = scheduler.preview(card, now);
		for (const g of [1, 2, 3, 4] as const) expect(Number.isNaN(p[g].card.due.getTime())).toBe(false);
		expect(Number.isFinite(scheduler.retrievability(card, now))).toBe(true);
	});

	it('a last review more than a day ahead of this clock loses the merge', () => {
		const at = (iso: string): CardState => ({ st: 'active', fsrs: { ...toStored(freshCard(now)), state: 2, last_review: iso } });
		const wrong = at('2027-06-01T10:00:00.000Z');
		const real = at(new Date(now.getTime() - 3_600_000).toISOString());
		expect(mergeStates([real, wrong].map((s) => ({ x: s })), now.getTime()).x).toBe(real);
		expect(mergeStates([wrong, real].map((s) => ({ x: s })), now.getTime()).x).toBe(real);
		// alone, it is still kept
		expect(mergeStates([{ x: wrong }], now.getTime()).x).toBe(wrong);
		// a few hours ahead (another zone, a clock a little off) still wins as before
		const soon = at(new Date(now.getTime() + 3 * 3_600_000).toISOString());
		expect(mergeStates([{ x: soon }, { x: real }], now.getTime()).x).toBe(soon);
	});
});
