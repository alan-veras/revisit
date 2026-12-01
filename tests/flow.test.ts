import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { freshCard, Scheduler, State, toStored } from '../src/core/scheduler';
import type { Card, CardState } from '../src/core/types';
import { El } from './fakeView';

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

beforeAll(() => {
	// no motion in node
	vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
});

const scheduler = new Scheduler(0.9);
const now = new Date(2026, 10, 30, 10, 0);
const card = (id: string, file: string): Card => ({ id, type: 'Question', front: `q ${id}`, back: 'a', topics: [], source: '', file, start: 0, end: 0 });
/** reviewed today, back in a week */
const later = (): CardState => ({ st: 'active', fsrs: toStored({ ...freshCard(now), state: State.Review, reps: 2, stability: 10, last_review: now, due: new Date(2026, 11, 7) }) });

interface Flow {
	mode: string;
	from: string;
	minutes: number;
	pickAt: string;
	picked: string;
	deck: string | null;
	queue: unknown[];
	show(mode: string): void;
	pickDeck(path: string): void;
	pickBack(): void;
	escape(): void;
	backToOrigin(): void;
	drawPick(root: El): void;
	drawCaught(root: El): void;
	startSession(minutes: number): void;
}

/** The view with no Obsidian behind it; `show` and `startSession` only note what would be drawn. */
function view(cards: Card[], state: Record<string, CardState> = {}, fields: Record<string, unknown> = {}): Flow & { shown: string[]; started: number[] } {
	const store = { cards, state, log: [], emptyFiles: [] };
	const v = Object.assign(Object.create(ReviewView.prototype) as object, {
		mode: 'time', from: 'flow', minutes: 5, pickAt: '', picked: '*', deck: null, queue: [], openDeck: '', origin: '', shown: [] as string[], started: [] as number[],
		plugin: { store, scheduler, settings: { folder: 'R' } },
		contentEl: new El(),
		...fields,
	}) as unknown as Flow & { shown: string[]; started: number[] };
	v.show = (mode: string) => {
		v.mode = mode;
		v.shown.push(mode);
	};
	v.startSession = (m: number) => {
		v.mode = 'review';
		v.started.push(m);
	};
	return v;
}

describe('Which deck?', () => {
	afterEach(() => vi.useRealTimers());

	it('shows All decks first, then each deck, with the count of its subdecks', () => {
		const v = view([card('la1', 'R/AWS/EC2.md'), card('la2', 'R/AWS/S3.md'), card('lb1', 'R/Bible.md')]);
		const root = new El();
		v.drawPick(root);
		const folders = root.all().filter((e) => e.cls.includes('revisit-folder'));
		expect(folders.map((f) => f.text)).toEqual(['All decks', 'AWS', 'Bible']);
		expect(folders[0]?.focused).toBe(true);
		expect(root.texts()).toContain('2 subdecks ›');
		expect(root.texts()).not.toContain('1 subdecks ›');
	});

	it('a deck with subdecks opens them, Review takes all of it; Esc goes back up, then to the time', () => {
		const v = view([card('la1', 'R/AWS/EC2.md'), card('la2', 'R/AWS/S3.md')]);
		const root = new El();
		v.drawPick(root);
		root.find('AWS')?.onclick?.();
		expect(v.pickAt).toBe('AWS');
		const inside = new El();
		v.drawPick(inside);
		expect(inside.all().filter((e) => e.cls.includes('revisit-folder')).map((f) => f.text)).toEqual(['EC2', 'S3']);
		expect(inside.find('Review')?.focused).toBe(true);
		v.mode = 'pick';
		v.escape();
		expect(v.pickAt).toBe('');
		expect(v.mode).toBe('pick');
		v.escape();
		expect(v.mode).toBe('time');
	});

	it('a deck with cards for today starts its session at once, with the time chosen', () => {
		vi.useFakeTimers();
		vi.setSystemTime(now);
		const v = view([card('la1', 'R/AWS.md'), card('lb1', 'R/Bible.md')]);
		v.pickDeck('AWS');
		expect(v.started).toEqual([5]);
		expect(v.deck).toBe('AWS');
		expect(v.queue).toHaveLength(1);
		expect(v.from).toBe('flow');
	});

	it('a deck with nothing for today says so, and offers to review ahead', () => {
		vi.useFakeTimers();
		vi.setSystemTime(now);
		const v = view([card('la1', 'R/AWS.md')], { la1: later() });
		v.pickDeck('AWS');
		expect(v.started).toEqual([]);
		expect(v.mode).toBe('caught');
		const root = new El();
		v.drawCaught(root);
		expect(root.texts()).toContain('All caught up.');
		expect(root.texts().some((t) => t.startsWith('Next card'))).toBe(true);
		root.find('Review ahead')?.onclick?.();
		expect(v.started).toEqual([5]);
		v.mode = 'caught';
		v.escape();
		expect(v.mode).toBe('pick');
	});

	it('a session started here goes back to Which deck? when it ends', () => {
		const v = view([card('la1', 'R/AWS.md')], {}, { mode: 'done', deck: 'AWS' });
		v.escape();
		expect(v.mode).toBe('pick');
		expect(v.deck).toBeNull();
	});
});

describe('Manage decks', () => {
	it('Esc on its folders goes back to the review flow, unless there is nothing at all', () => {
		const v = view([card('la1', 'R/AWS.md')], {}, { mode: 'decks', asking: () => null });
		v.escape();
		expect(v.mode).toBe('time');
		const empty = view([], {}, { mode: 'decks', asking: () => null });
		empty.escape();
		expect(empty.mode).toBe('decks');
	});
});

describe('Decks on Done', () => {
	const click = (v: Flow) => {
		const root = new El();
		(v as unknown as { decksLink(parent: El): void }).decksLink(root);
		root.find('Decks')?.onclick?.();
	};

	it('goes to Which deck? with the same time, at the level of the deck just reviewed', () => {
		const v = view([card('la1', 'R/AWS/EC2.md')], {}, { mode: 'done', deck: 'AWS/EC2', minutes: 7 });
		click(v);
		expect(v.mode).toBe('pick');
		expect([v.pickAt, v.picked, v.deck, v.minutes]).toEqual(['AWS', 'AWS/EC2', null, 7]);
		const all = view([card('la1', 'R/AWS.md')], {}, { mode: 'done', pickAt: 'AWS', picked: 'AWS' });
		click(all);
		expect([all.pickAt, all.picked]).toEqual(['', '*']);
	});

	it('still opens Manage decks for a session started there', () => {
		const v = view([card('la1', 'R/AWS.md')], {}, { mode: 'done', from: 'manage', deck: 'AWS', origin: 'AWS' });
		click(v);
		expect(v.mode).toBe('decks');
	});
});
