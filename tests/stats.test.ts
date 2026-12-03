import { describe, expect, it } from 'vitest';
import { byType, hardest, load, median, studyDays } from '../src/core/stats';
import { buildItems } from '../src/core/queue';
import { freshCard, State } from '../src/core/scheduler';
import { Card, RevlogEntry } from '../src/core/types';

const now = new Date(2026, 11, 2, 12);
const ago = (d: number, h = 0) => new Date(now.getTime() - d * 86_400_000 - h * 3_600_000).toISOString();
const e = (id: string, t: string, grade: number, o: Partial<RevlogEntry> = {}): RevlogEntry => ({ id, t, grade, seconds: 6, type: 'Question', new: false, extra: false, state: 2, ...o });
const card = (id: string, type = 'Question', file = 'Revisit/Bible.md'): Card => ({ id, type, front: `front ${id}`, back: '', topics: [], source: '', file, start: 0, end: 0 });

describe('stats', () => {
	it('takes the median of even and odd lists', () => {
		expect(median([])).toBeNull();
		expect(median([3, 1, 2])).toBe(2);
		expect(median([1, 2, 3, 10])).toBe(2.5);
	});

	it('counts grades, lapses and mature retention by type', () => {
		const log = [e('a', ago(1), 3), e('a', ago(2), 1), e('a', ago(3), 4), e('b', ago(1), 1, { state: 1 }), e('c', ago(1), 3, { type: 'Cloze', seconds: 11 })];
		expect(byType(log, { now }).map((s) => s.type).sort()).toEqual(['Cloze', 'Question']);
		const question = byType(log, { now }).find((s) => s.type === 'Question')!;
		expect(question).toMatchObject({ n: 4, again: 0.5, good: 0.25, easy: 0.25, lapses: 1, matureN: 3, small: true });
		expect(question.retention).toBeCloseTo(2 / 3);
		expect(question.trend).toBeNull();
	});

	it('flags a sample of 30 as not small, 29 as small, and compares with the 30 days before', () => {
		const now30 = Array.from({ length: 30 }, (_, i) => e('a', ago(1, i), 3));
		expect(byType(now30.slice(1), { now })[0]!.small).toBe(true);
		const before = [e('a', ago(40), 1), e('a', ago(41), 3)];
		const s = byType([...now30, ...before], { now })[0]!;
		expect(s.small).toBe(false);
		expect(s.retention).toBe(1);
		expect(s.trend).toBeCloseTo(0.5);
		expect(byType(now30, { now, sinceDays: 'all' })[0]!.trend).toBeNull();
	});

	it('filters by the deck of the line, else by the deck of the card now', () => {
		const items = buildItems([card('a'), card('b', 'Question', 'Revisit/AWS.md')], {});
		const log = [e('a', ago(1), 3), e('b', ago(1), 3), e('b', ago(1), 1, { deck: 'Bible' })];
		const only = (deck: string) => byType(log, { now, deck, items, base: 'Revisit' })[0]?.n ?? 0;
		expect(only('Bible')).toBe(2);
		expect(only('AWS')).toBe(1);
	});

	it('keeps the lines of a deleted card in its deck when the line says the deck, and always in every deck', () => {
		const items = buildItems([card('a')], {});
		// 'gone' was deleted: one line from before decks were written, one written with its deck
		const log = [e('a', ago(1), 3), e('gone', ago(2), 3), e('gone', ago(1), 1, { deck: 'Bible' })];
		const n = (deck?: string) => byType(log, { now, deck, items, base: 'Revisit' })[0]?.n ?? 0;
		expect(n()).toBe(3);
		expect(n('Bible')).toBe(2);
		expect(n('AWS')).toBe(0);
	});

	it('ranks cards by lapses and says why', () => {
		const cards = [card('a'), card('b'), card('s', 'Reference')];
		const items = buildItems(cards, {});
		const log = [
			...[1, 2, 3].map((d) => e('a', ago(d), 1)),
			e('b', ago(1), 3),
			...[1, 2, 3].map((d) => e('s', ago(d), 3, { type: 'Reference', seconds: 40 })),
			...[1, 2, 3, 4].map((d) => e('r', ago(d), 3, { type: 'Reference', seconds: 5 })),
		];
		const out = hardest(items, log, { now, base: 'Revisit' });
		expect(out.map((c) => c.key)).toEqual(['a', 's']);
		expect(out[0]).toMatchObject({ lapses: 3, deck: 'Bible', reasons: ['lapses', 'type'] });
		expect(out[1]!.reasons).toEqual(['slow']);
	});

	it('forecasts reviews per day, with overdue today and the limit', () => {
		const due = (d: number) => ({ ...freshCard(now), state: State.Review, due: new Date(now.getTime() + d * 86_400_000) });
		const items = buildItems([card('a'), card('b'), card('c'), card('d')], {});
		items[0]!.fsrs = due(-3);
		items[1]!.fsrs = due(0);
		items[2]!.fsrs = due(1);
		items[3]!.suspended = true;
		items[3]!.fsrs = due(1);
		const l = load(items, now, 3, 1);
		expect(l.overdue).toBe(1);
		expect(l.days.map((d) => d.count)).toEqual([2, 1, 0]);
		expect(l.days.map((d) => d.over)).toEqual([true, false, false]);
		expect(load(items, now, 3).limit).toBe(3);
	});

	it('adds minutes per local day and reports days studied', () => {
		const log = [e('a', ago(0), 3, { seconds: 90 }), e('b', ago(0), 3, { seconds: 30 }), e('a', ago(2), 3, { seconds: 60 })];
		const s = studyDays(log, now, 5);
		expect(s.days.map((d) => d.minutes)).toEqual([0, 0, 1, 0, 2]);
		expect(s).toMatchObject({ studied: 2, median: 1.5, trend: null });
	});

	it('counts Hard as a recall and judges the sample by its mature reviews', () => {
		const log = [e('a', ago(1), 2), e('a', ago(2), 1), ...Array.from({ length: 30 }, (_, i) => e('n', ago(1, i), 1, { state: 1 }))];
		const s = byType(log, { now })[0]!;
		expect(s.retention).toBe(0.5);
		expect(s.n).toBe(32);
		expect(s.matureN).toBe(2);
		// 32 reviews, but a rate on 2 mature ones would mislead
		expect(s.small).toBe(true);
	});

	it('counts a review at most 2 minutes toward the time of the day', () => {
		const log = [e('a', ago(0), 3, { seconds: 23_406 }), e('b', ago(0), 3, { seconds: 60 })];
		expect(studyDays(log, now, 1).days[0]!.minutes).toBe(3);
	});

	it('takes the default limit from the days with reviews, the same for two weeks and a month', () => {
		const counts = [3, 15, 4, 16, 6, 9, 2, 5];
		const cards = counts.flatMap((n, d) => Array.from({ length: n }, (_, i) => card(`c${d}-${i}`)));
		const items = buildItems(cards, {});
		let k = 0;
		counts.forEach((n, d) => {
			for (let i = 0; i < n; i++) items[k++]!.fsrs = { ...freshCard(now), state: State.Review, due: new Date(now.getTime() + d * 86_400_000) };
		});
		expect(load(items, now, 14).limit).toBe(9);
		expect(load(items, now, 30).limit).toBe(9);
		expect(load(items, now, 30).days.filter((d) => d.over).map((d) => d.count)).toEqual([15, 16]);
		// a tail of single reviews past two weeks does not lower the limit of the month
		const tail = buildItems([card('t1'), card('t2'), card('t3')], {});
		tail.forEach((it, i) => (it.fsrs = { ...freshCard(now), state: State.Review, due: new Date(now.getTime() + (20 + i) * 86_400_000) }));
		expect(load([...items, ...tail], now, 30).limit).toBe(9);
		expect(load([], now, 14)).toMatchObject({ limit: 0, total: 0 });
		expect(load([], now, 14).days.some((d) => d.over)).toBe(false);
	});

	it('gives a trend only when the log reaches back two periods, and counts days against the earlier ones', () => {
		const log = [e('a', ago(9), 3), e('a', ago(8), 3), e('a', ago(0), 3)];
		expect(studyDays(log, now, 5).trend).toBe(-1);
	});
});
