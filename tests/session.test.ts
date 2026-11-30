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
});
