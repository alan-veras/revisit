import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Card as FsrsCard } from 'ts-fsrs';
import { buildItems, nextCardLabel, QueueItem } from '../src/core/queue';
import { renderDay, sessions } from '../src/core/history';
import { dueLabel, freshCard, fromStored, Scheduler, State, toStored } from '../src/core/scheduler';
import type { Card, CardState, Grade, RevlogEntry } from '../src/core/types';

vi.mock('obsidian', () => ({
	ItemView: class {},
	Modal: class {},
	SuggestModal: class {},
	FuzzySuggestModal: class {},
	Menu: class {},
	Notice: class {},
	Component: class {},
	Scope: class {},
	MarkdownRenderer: {},
	Platform: { isMobile: false, isMacOS: false },
	TFile: class {},
	Vault: {},
	normalizePath: (p: string) => p,
	setIcon: () => undefined,
}));

const { ReviewView } = await import('../src/ui/ReviewView');

const scheduler = new Scheduler(0.9);
const DAY = 86_400_000;
const card = (id: string, extra: Partial<Card> = {}): Card => ({ id, type: 'Question', front: `q ${id}`, back: 'a', topics: [], source: '', file: 'Revisit/T.md', start: 0, end: 0, ...extra });
/** a card in review, last seen 10 days before `now` */
const inReview = (now: Date): FsrsCard => ({ ...freshCard(now), state: State.Review, stability: 12, difficulty: 5, reps: 3, scheduled_days: 10, last_review: new Date(now.getTime() - 10 * DAY), due: now });

/** The real grade path of the view: buttons drawn at `shown`, a grade pressed at `pressed`. */
async function review(item: QueueItem, grade: Grade, shown: Date, pressed: Date) {
	vi.setSystemTime(shown);
	const preview = scheduler.preview(item.fsrs ?? freshCard(new Date()), new Date());
	const state: Record<string, CardState> = {};
	const log: RevlogEntry[] = [];
	const before = item.fsrs;
	const view = Object.assign(Object.create(ReviewView.prototype) as object, {
		mode: 'review', queue: [item], index: 0, preview, busy: false, pausedAt: 0, gen: 0, session: 's', shownAt: shown.getTime(), endsAt: Number.MAX_SAFE_INTEGER,
		waiting: [], undo: [], undoneDays: new Set(), graded: new Map(),
		contentEl: { removeClass: () => undefined },
		show: () => undefined,
		plugin: {
			scheduler,
			settings: { folder: 'Revisit' },
			store: {
				state,
				log,
				setEntry: (k: string, e: CardState | undefined) => void (e ? (state[k] = e) : delete state[k]),
				saveState: () => Promise.resolve(),
				appendLog: (e: RevlogEntry) => Promise.resolve(void log.push(e)),
				popLog: () => Promise.resolve(void log.pop()),
			},
		},
	}) as unknown as { grade: (g: Grade) => Promise<void>; undoLast: () => Promise<void> };
	vi.setSystemTime(pressed);
	await view.grade(grade);
	return { view, preview, state, log, before, next: fromStored(state[item.key]!.fsrs!) };
}

const delays: [string, Date, Date][] = [
	['3 seconds', new Date(2026, 10, 24, 12, 0, 0), new Date(2026, 10, 24, 12, 0, 3)],
	['40 minutes', new Date(2026, 10, 24, 12, 0, 0), new Date(2026, 10, 24, 12, 40, 0)],
	['over local midnight', new Date(2026, 10, 24, 23, 59, 50), new Date(2026, 10, 25, 0, 0, 20)],
	// ts-fsrs counts elapsed days in UTC: 21:00 in Fortaleza
	['over UTC midnight', new Date(2026, 10, 24, 20, 59, 50), new Date(2026, 10, 24, 21, 0, 20)],
];

describe('the interval on the button is the one scheduled', () => {
	afterEach(() => vi.useRealTimers());

	it.each(delays)('graded after %s, every grade, new and in review', async (_, shown, pressed) => {
		vi.useFakeTimers();
		const wrong: string[] = [];
		for (let i = 0; i < 20; i++) {
			const at = new Date(shown.getTime() + i * 7);
			for (const fsrs of [undefined, inReview(shown)])
				for (const grade of [1, 2, 3, 4] as Grade[]) {
					const item: QueueItem = { key: 'labc123', card: card('labc123'), suspended: false, ...(fsrs ? { fsrs } : {}) };
					const r = await review(item, grade, at, pressed);
					const shownMs = r.preview[grade].card.due.getTime() - at.getTime();
					const gotMs = r.next.due.getTime() - pressed.getTime();
					if (shownMs !== gotMs) wrong.push(`grade ${grade}: shown ${shownMs / DAY}d, scheduled ${gotMs / DAY}d`);
					expect(r.next.last_review).toEqual(pressed);
					expect(r.log[0]?.due).toBe(r.next.due.toISOString());
					expect(r.log[0]?.t).toBe(pressed.toISOString());
				}
		}
		expect(wrong).toEqual([]);
	});

	it('writes the deck of the card on its log line', async () => {
		vi.useFakeTimers();
		const at = new Date(2026, 10, 24, 12);
		const item: QueueItem = { key: 'labc123', card: card('labc123', { file: 'Revisit/AWS/EC2.md' }), suspended: false };
		const r = await review(item, 3, at, new Date(at.getTime() + 3000));
		expect(r.log[0]?.deck).toBe('AWS/EC2');
	});

	it('is the same number on the deck card, the Done screen and the history', async () => {
		vi.useFakeTimers();
		const shown = new Date(2026, 10, 24, 20, 0, 0);
		const pressed = new Date(2026, 10, 24, 20, 0, 9);
		for (const [fsrs, grade] of [[undefined, 4], [inReview(shown), 2], [inReview(shown), 3], [{ ...inReview(shown), stability: 80 }, 4]] as [FsrsCard | undefined, Grade][]) {
			const item: QueueItem = { key: 'labc123', card: card('labc123'), suspended: false, ...(fsrs ? { fsrs } : {}) };
			const r = await review(item, grade, shown, pressed);
			const label = r.preview[grade].label;
			const days = Number(/^(\d+)d$/.exec(label)?.[1]);
			expect(days).toBeGreaterThan(0);
			// deck view, the same evening and early the next morning (one day less, by the calendar)
			expect(dueLabel(r.next, pressed)).toBe(label);
			expect(dueLabel(r.next, new Date(2026, 10, 25, 7, 0))).toBe(`${days - 1}d`);
			expect(nextCardLabel(buildItems([item.card], r.state), pressed)).toBe(days === 1 ? 'Next card tomorrow' : `Next card in ${days} days`);
			expect(renderDay('2026-11-24', sessions(r.log), [item.card])).toContain(`again in ${days} day`);
		}
	});

	it('keeps learning steps in minutes, past midnight too', () => {
		const now = new Date(2026, 10, 24, 23, 55);
		const next = scheduler.preview(freshCard(now), now)[2];
		expect(dueLabel(next.card, now)).toBe(next.label);
		expect(next.label).toMatch(/m$/);
	});

	it('schedules each cloze highlight under its own key', async () => {
		vi.useFakeTimers();
		const cloze = card('lclz001', { type: 'Cloze', front: '==a== ==b==' });
		const item = buildItems([cloze], {})[1]!;
		const at = new Date(2026, 10, 24, 12, 0);
		const r = await review(item, 4, at, new Date(at.getTime() + 5000));
		expect(Object.keys(r.state)).toEqual(['lclz001-c2']);
		expect(r.next.due.getTime() - r.next.last_review!.getTime()).toBe(r.preview[4].card.due.getTime() - at.getTime());
	});

	it('undo gives back the card as it was, and grading again matches its buttons', async () => {
		vi.useFakeTimers();
		const at = new Date(2026, 10, 24, 12, 0);
		const fsrs = inReview(at);
		const item: QueueItem = { key: 'labc123', card: card('labc123'), suspended: false, fsrs };
		const r = await review(item, 4, at, new Date(at.getTime() + 5000));
		await r.view.undoLast();
		expect(item.fsrs).toEqual(fsrs);
		expect(r.state).toEqual({});
		expect(r.log).toEqual([]);
		const again = await review(item, 4, new Date(at.getTime() + 60_000), new Date(at.getTime() + 90_000));
		expect(toStored(again.next).scheduled_days).toBe(again.preview[4].card.scheduled_days);
		expect(again.next.due.getTime() - again.next.last_review!.getTime()).toBe(again.preview[4].card.scheduled_days * DAY);
	});
});

describe('a learning step graded just before the day turns', () => {
	afterEach(() => vi.useRealTimers());

	it('still comes back in the session', async () => {
		vi.useFakeTimers();
		const at = new Date(2026, 10, 30, 3, 55);
		const item: QueueItem = { key: 'labc123', card: card('labc123'), suspended: false };
		const r = await review(item, 3, at, new Date(at.getTime() + 5000));
		expect(r.next.due.getTime()).toBeGreaterThan(new Date(2026, 10, 30, 4, 0).getTime());
		expect((r.view as unknown as { waiting: QueueItem[] }).waiting).toEqual([item]);
	});
});
