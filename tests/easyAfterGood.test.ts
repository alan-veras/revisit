import { describe, expect, it } from 'vitest';
import { freshCard, Scheduler, State } from '../src/core/scheduler';

describe('Easy comes back after Good', () => {
	it('is at least a day later when both leave the steps', () => {
		const scheduler = new Scheduler(0.9);
		let checked = 0;
		// the fuzz is seeded by the time: many times, and cards failed many times (the lowest stability)
		for (let i = 0; i < 300; i++) {
			let now = new Date(2026, 10, 1, 9, 0, 0, i);
			let card = freshCard(now);
			for (let n = 0; n < 1 + (i % 6); n++) {
				card = scheduler.preview(card, now)[1].card;
				now = new Date(card.due.getTime() + 1000);
			}
			card = scheduler.preview(card, now)[3].card;
			if (card.state !== State.Review) now = new Date(card.due.getTime() + 1000);
			const p = scheduler.preview(card, now);
			if (p[3].card.state !== State.Review) continue;
			checked++;
			expect(p[4].card.scheduled_days).toBeGreaterThan(p[3].card.scheduled_days);
			expect(p[4].card.due.getTime()).toBeGreaterThan(p[3].card.due.getTime());
			expect(p[4].label).toBe(`${p[4].card.scheduled_days}d`);
		}
		expect(checked).toBeGreaterThan(0);
	});
});
