import { describe, expect, it } from 'vitest';
import { cardsByType, loadWarning, reasonText, sampleText, studyTrendText, trendText } from '../src/core/dataText';
import { load, studyDays, type HardCard } from '../src/core/stats';
import { buildItems } from '../src/core/queue';
import { freshCard, State } from '../src/core/scheduler';
import { Card, RevlogEntry } from '../src/core/types';

const now = new Date(2026, 11, 2, 12);
const ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
const e = (id: string, t: string, o: Partial<RevlogEntry> = {}): RevlogEntry => ({ id, t, grade: 3, seconds: 60, type: 'Question', new: false, extra: false, state: 2, ...o });
const hard = (o: Partial<HardCard>): HardCard => ({ key: 'a', front: 'f', type: 'Reference', deck: 'Bible', lapses: 5, reviews: 9, seconds: 38, difficulty: 8, reasons: ['lapses'], ...o });

describe('data text', () => {
	it('words the trend', () => {
		expect(trendText(null)).toBe('no trend yet');
		expect(trendText(-0.06)).toBe('6 pts down vs previous 30 days');
		expect(trendText(0.01)).toBe('1 pt up vs previous 30 days');
		expect(trendText(0.001)).toBe('same as the previous 30 days');
	});

	it('says why a card is listed', () => {
		expect(reasonText(hard({}), 9)).toBe('Forgotten 5 times after learning it');
		expect(reasonText(hard({ reasons: ['slow'] }), 9)).toBe('Slow: median 38 s, its type takes 9 s');
		expect(reasonText(hard({ lapses: 3, reasons: ['lapses', 'type'] }), 9)).toBe('Forgotten 3 times after learning it; Reference is below target');
		expect(reasonText(hard({ reasons: ['lapses', 'slow'] }), 9)).toBe('Forgotten 5 times after learning it; slow, median 38 s, its type takes 9 s');
	});

	it('counts the cards reviewed per type inside the window and deck', () => {
		const log = [e('a', ago(1)), e('a', ago(2)), e('b', ago(3), { type: 'Cloze' }), e('c', ago(50)), e('d', ago(1), { deck: 'AWS' })];
		expect([...cardsByType(log, { now })].sort()).toEqual([['Cloze', 1], ['Question', 2]]);
		expect([...cardsByType(log, { now, deck: 'AWS' })]).toEqual([['Question', 1]]);
	});

	it('warns about the days over the limit', () => {
		const card = (id: string): Card => ({ id, type: 'Question', front: 'f', back: '', topics: [], source: '', file: 'Revisit/Bible.md', start: 0, end: 0 });
		const items = buildItems(['a', 'b', 'c', 'd'].map(card), {});
		for (const it of items) it.fsrs = { ...freshCard(now), state: State.Review, due: new Date(2026, 11, 4, 10) };
		const l = load(items, now, 14, 2);
		const w = loadWarning(l);
		expect(w?.title).toBe('1 day goes over your limit of 2');
		expect(w?.detail).toContain('Fri 4 Dec (4)');
		expect(loadWarning(load([], now, 14, 2))).toBeNull();
	});

	it('explains the study trend, or what it waits for', () => {
		const s = studyDays([e('a', ago(2))], now, 30);
		const t = studyTrendText(s, new Date(ago(2)));
		expect(t.title).toBe('Last 30 days vs the 30 before');
		expect(t.detail).toBe('Needs 60 days of history. Your log starts on 30 Nov.');
		expect(studyTrendText(s, null).detail).toContain('Nothing reviewed yet');
		expect(studyTrendText({ ...s, trend: -3 }, null).detail).toBe('3 days fewer studied than before.');
	});

	it('writes the sample under a bar', () => {
		expect(sampleText(14, 19, 6, 0.71)).toBe('71% of 14 mature reviews · 19 reviews · 6 cards');
		expect(sampleText(0, 1, 1, null)).toBe('No mature review yet · 1 review · 1 card');
	});
});
