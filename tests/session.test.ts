import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Card as FsrsCard } from 'ts-fsrs';
import { buildItems, QueueItem } from '../src/core/queue';
import { freshCard, Scheduler, State, toStored } from '../src/core/scheduler';
import type { Card, CardState, RevlogEntry } from '../src/core/types';
import { El } from './fakeView';

const platform = vi.hoisted(() => ({ isMobile: false, isMacOS: false }));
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
	Platform: platform,
	TFile: class {},
	Vault: {},
	normalizePath: (p: string) => p,
	setIcon: () => undefined,
}));

const { ReviewView } = await import('../src/ui/ReviewView');

const scheduler = new Scheduler(0.9);
const MIN = 60_000;
const now = new Date(2026, 10, 30, 10, 0);
const card = (id: string, extra: Partial<Card> = {}): Card => ({ id, type: 'Question', front: `q ${id}`, back: 'a', topics: [], source: '', file: 'Revisit/AWS.md', start: 0, end: 0, ...extra });
const learning = (due: Date): FsrsCard => ({ ...freshCard(now), state: State.Learning, reps: 1, learning_steps: 1, last_review: now, due });
const item = (id: string, fsrs?: FsrsCard): QueueItem => ({ key: id, card: card(id), suspended: false, ...(fsrs ? { fsrs } : {}) });

interface Fake {
	nextItem: (now: number) => QueueItem | undefined;
	drawDone: (root: El) => void;
	more: QueueItem[];
	queue: QueueItem[];
	waiting: QueueItem[];
	undoLast: () => Promise<void>;
	refreshCards: (id: string | null) => void;
}

/** A review view with no Obsidian behind it: `state` and `log` are the store. */
function view(o: { cards?: Card[]; state?: Record<string, CardState>; log?: RevlogEntry[]; fields?: Record<string, unknown>; openCreate?: (o: unknown) => void } = {}): Fake {
	const store = { cards: o.cards ?? [], state: o.state ?? {}, log: o.log ?? [], emptyFiles: [] };
	return Object.assign(Object.create(ReviewView.prototype) as object, {
		mode: 'done', deck: null, queue: [], index: 0, waiting: [], holdWaiting: false, undo: [], graded: new Map(), endsAt: now.getTime() + 10 * MIN,
		plugin: { store, scheduler, settings: { folder: 'Revisit' }, openCreate: o.openCreate ?? (() => undefined) },
		...o.fields,
	}) as unknown as Fake;
}

describe('a session with learning steps', () => {
	afterEach(() => vi.useRealTimers());

	it('asks a learning step early, rather than ending with time left', () => {
		const early = item('lstep01', learning(new Date(now.getTime() + 9 * MIN)));
		const v = view({ fields: { waiting: [early] } });
		expect(v.nextItem(now.getTime())).toBe(early);
		expect(v.waiting).toEqual([]);
	});

	it('asks the soonest one first, and none due beyond 20 minutes', () => {
		const a = item('lstep01', learning(new Date(now.getTime() + 15 * MIN)));
		const b = item('lstep02', learning(new Date(now.getTime() + 5 * MIN)));
		const far = item('lstep03', learning(new Date(now.getTime() + 30 * MIN)));
		expect(view({ fields: { waiting: [a, b] } }).nextItem(now.getTime())).toBe(b);
		expect(view({ fields: { waiting: [far] } }).nextItem(now.getTime())).toBeUndefined();
	});

	it('does not ask the card just graded again at once, even as the only one left', () => {
		const just = item('lstep01', learning(new Date(now.getTime() + 10 * MIN)));
		const other = item('lstep02', learning(new Date(now.getTime() + 15 * MIN)));
		expect(view({ fields: { queue: [just], index: 1, waiting: [just] } }).nextItem(now.getTime())).toBeUndefined();
		expect(view({ fields: { queue: [just], index: 1, waiting: [just, other] } }).nextItem(now.getTime())).toBe(other);
	});

	it('ends when the time is over, even with a step waiting', () => {
		const early = item('lstep01', learning(new Date(now.getTime() + 9 * MIN)));
		expect(view({ fields: { waiting: [early], endsAt: now.getTime() - 1 } }).nextItem(now.getTime())).toBeUndefined();
	});

	it('offers Keep going on Done for a learning step due within 20 minutes', () => {
		vi.useFakeTimers();
		vi.setSystemTime(now);
		const cards = [card('lstep01')];
		const state = { lstep01: { st: 'active' as const, fsrs: toStored(learning(new Date(now.getTime() + 9 * MIN))) } };
		const v = view({ cards, state });
		const root = new El();
		v.drawDone(root);
		expect(v.more.map((it) => it.key)).toEqual(['lstep01']);
		expect(root.find('2 min')).toBeDefined();
		expect(buildItems(cards, state)).toHaveLength(1);
	});
});

describe('a cloze edited during its session', () => {
	it('asks each highlight with the schedule that follows its text', () => {
		const before = card('lclz001', { type: 'Cloze', front: 'Paris is the capital of ==France==' });
		const after = { ...before, front: '==Paris== is the capital of ==France==' };
		const france = { ...learning(now), state: State.Review, stability: 30 };
		const state: Record<string, CardState> = { lclz001: { st: 'active', moved: now.toISOString() }, 'lclz001-c2': { st: 'active', fsrs: toStored(france), moved: now.toISOString() } };
		const [first] = buildItems([before], { lclz001: { st: 'active', fsrs: toStored(france) } });
		const v = view({ cards: [after], state, fields: { queue: [first], show: () => undefined } });
		v.refreshCards('lclz001');
		expect(v.queue[0]?.card.front).toBe(after.front);
		expect(v.queue[0]?.fsrs).toBeUndefined();
	});

	it('cannot undo its grades given before the edit: their keys now ask other highlights', () => {
		const cloze = card('lclz001', { type: 'Cloze', front: '==Paris== is the capital of ==France==' });
		const undo = (it: QueueItem) => ({ item: it, index: 0, gen: 0, before: undefined, fsrs: undefined, day: '2026-11-30' });
		const [first] = buildItems([cloze], {});
		const other = item('lother1');
		const v = view({ cards: [cloze], fields: { queue: [first], show: () => undefined, undo: [undo(other), undo(first!)] } }) as Fake & { undo: { item: QueueItem }[] };
		v.refreshCards('lclz001');
		expect(v.undo.map((u) => u.item.key)).toEqual(['lother1']);
	});
});

describe('a highlight removed during the session', () => {
	it('leaves the queue and the waiting cards, and the card in turn stays the same', () => {
		const before = card('lclz001', { type: 'Cloze', front: '==A== and ==B== and ==C==' });
		const [a, b, c] = buildItems([before], {});
		const other = item('lother1');
		const next = item('lother2');
		const after = { ...before, front: '==A== and ==B== and C' };
		const v = view({ cards: [after], fields: { queue: [c, other, a, c, next], index: 1, waiting: [b, c], show: () => undefined } }) as Fake & { index: number };
		v.refreshCards('lclz001');
		expect(v.queue.map((it) => it.key)).toEqual(['lother1', 'lclz001', 'lother2']);
		expect(v.queue[v.index]).toBe(other);
		expect(v.waiting.map((it) => it.key)).toEqual(['lclz001-c2']);
	});
});

describe('the Done screen', () => {
	afterEach(() => {
		vi.useRealTimers();
		platform.isMobile = false;
	});

	it('lets a touch screen undo the grade that ended the session', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(now);
		platform.isMobile = true;
		const v = view({ fields: { undo: [{ item: item('labc123'), index: 0, gen: 0, before: undefined, fsrs: undefined, day: '2026-11-30' }] } });
		const undo = vi.fn(() => Promise.resolve());
		v.undoLast = undo;
		const root = new El();
		v.drawDone(root);
		root.find('Undo')?.onclick?.();
		expect(undo).toHaveBeenCalledOnce();
		// nothing to undo, no link
		const none = new El();
		view().drawDone(none);
		expect(none.find('Undo')).toBeUndefined();
	});

	it('adds a new card to the deck that was reviewed', () => {
		vi.useFakeTimers();
		vi.setSystemTime(now);
		const opened: { deck?: string }[] = [];
		const root = new El();
		view({ fields: { deck: 'AWS' }, openCreate: (o) => opened.push(o as { deck?: string }) }).drawDone(root);
		root.find('New card')?.onclick?.();
		expect(opened[0]?.deck).toBe('AWS');
	});

	it('says so when Keep going would bring new cards past the daily limit', () => {
		vi.useFakeTimers();
		vi.setSystemTime(now);
		const news = Array.from({ length: 12 }, (_, i) => card(`lnew0${String(i).padStart(2, '0')}`));
		const log: RevlogEntry[] = news.slice(0, 10).map((c) => ({ id: c.id as string, t: now.toISOString(), grade: 3, seconds: 5, type: 'Question', new: true, extra: false }));
		const state = Object.fromEntries(news.slice(0, 10).map((c) => [c.id as string, { st: 'active' as const, fsrs: toStored({ ...learning(now), state: State.Review, due: new Date(2026, 11, 3) }) }]));
		const root = new El();
		const v = view({ cards: news, state, log });
		v.drawDone(root);
		expect(v.more).toHaveLength(2);
		expect(root.texts()).not.toContain('Ahead of schedule?');
		expect(root.texts()).toContain("New cards past today's limit?");
	});
});
