import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Card as FsrsCard } from 'ts-fsrs';
import { renderDay, sessions } from '../src/core/history';
import { dueLabel, freshCard, gradedAt, Scheduler, State } from '../src/core/scheduler';

const scheduler = new Scheduler(0.9);
const zone = process.env.TZ;
// a zone with daylight saving time (Fortaleza, where the other tests run, has none)
beforeAll(() => void (process.env.TZ = 'America/New_York'));
afterAll(() => void (process.env.TZ = zone));

const inReview = (now: Date): FsrsCard => ({ ...freshCard(now), state: State.Review, stability: 4, difficulty: 6, reps: 3, scheduled_days: 4, last_review: new Date(now.getTime() - 4 * 86_400_000), due: now });

describe('the days on the button are calendar days, across a change of the clock', () => {
	it('runs in a zone that changes its clock', () => {
		expect(new Date(2026, 2, 7).getTimezoneOffset()).not.toBe(new Date(2026, 2, 9).getTimezoneOffset());
	});

	it.each([
		// built inside the test, once the zone is set
		['spring forward', [2026, 2, 7, 23, 30]],
		['fall back', [2026, 10, 1, 0, 30]],
	] as [string, [number, number, number, number, number]][])('%s: every grade in days lands on the same local hour, N days on the calendar', (_, [y, m, d, h, min]) => {
		const now = new Date(y, m, d, h, min);
		const p = scheduler.preview(inReview(now), now);
		for (const g of [2, 3, 4] as const) {
			const next = gradedAt(p[g].card, now);
			const days = next.scheduled_days;
			expect(p[g].label).toBe(`${days}d`);
			expect(dueLabel(next, now)).toBe(p[g].label);
			expect([next.due.getHours(), next.due.getMinutes()]).toEqual([now.getHours(), now.getMinutes()]);
			const day = new Date(now);
			day.setDate(day.getDate() + days);
			expect(next.due.toDateString()).toBe(day.toDateString());
		}
	});

	it.each([
		['in the morning', [2026, 2, 7, 10, 30]],
		['late at night', [2026, 2, 7, 23, 30]],
	] as [string, [number, number, number, number, number]][])('a one-day interval over the change, %s, says 1d on the button too', (_, [y, m, d, h, min]) => {
		const now = new Date(y, m, d, h, min);
		let oneDay = 0;
		for (const stability of [0.1, 0.3, 0.6]) {
			const p = scheduler.preview({ ...inReview(now), stability, scheduled_days: 1, last_review: new Date(now.getTime() - 86_400_000) }, now);
			for (const g of [2, 3, 4] as const) {
				const next = gradedAt(p[g].card, now);
				if (next.state !== State.Review) continue;
				expect(p[g].label).toBe(`${next.scheduled_days}d`);
				expect(dueLabel(next, now)).toBe(p[g].label);
				if (next.scheduled_days === 1) oneDay++;
				const line = renderDay('2026-03-07', sessions([{ id: 'labc123', t: now.toISOString(), grade: g, seconds: 5, type: 'Question', new: false, extra: false, s: 's', due: next.due.toISOString() }]), []);
				expect(line).toContain(`again in ${next.scheduled_days} day`);
			}
		}
		expect(oneDay).toBeGreaterThan(0);
	});
});
