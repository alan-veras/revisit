import { describe, expect, it, vi } from 'vitest';

const notices = vi.hoisted(() => [] as string[]);
vi.mock('obsidian', () => {
	class TFile {
		extension = 'md';
		constructor(public path = '') {}
	}
	return {
		normalizePath: (p: string) => p,
		Notice: class {
			constructor(m: string) {
				notices.push(m);
			}
		},
		TFile,
		Vault: { recurseChildren: (root: { files: unknown[] }, cb: (f: unknown) => void) => root.files.forEach(cb) },
	};
});

const { TFile } = await import('obsidian');
const { Store } = await import('../src/store/store');
import { fakeVault } from './fakeVault';
const fakeApp = (files: Map<string, string>, onModify?: (path: string) => void) => fakeVault(TFile, files, onModify);
const { ensureIds, parseCardFile } = await import('../src/core/format');

describe('card ids', () => {
	it('two devices give the same id to the same card without one', () => {
		const text = 'Front: Capital of France?\nBack: Paris\nType: Question\n';
		expect(ensureIds(text, new Set()).text).toBe(ensureIds(text, new Set()).text);
		expect(ensureIds(text, new Set()).text).toMatch(/ \^l[a-z0-9]{5}\n$/);
		expect(ensureIds(text, new Set()).text).not.toBe(ensureIds(text.replace('Paris', 'Lyon'), new Set()).text);
	});

	it('a block copied with its id gets an id of its own; the first keeps its schedule', async () => {
		const deck = 'Front: Capital of France?\nBack: Paris\nType: Question ^labc12\n\n---\n\nFront: Capital of Italy?\nBack: Rome\nType: Question ^labc12\n';
		const files = new Map([['R/Geo.md', deck]]);
		const store = new Store(fakeApp(files), () => 'R');
		await store.loadCards();
		const [france, italy] = store.cards;
		expect(france?.id).toBe('labc12');
		expect(italy?.id).not.toBe('labc12');
		expect(italy?.id).toMatch(/^l[a-z0-9]{5}$/);
		// the same on every device
		const other = new Map([['R/Geo.md', deck]]);
		const s2 = new Store(fakeApp(other), () => 'R');
		await s2.loadCards();
		expect(other.get('R/Geo.md')).toBe(files.get('R/Geo.md'));
		// editing or deleting Italy leaves France alone
		await store.updateCard(italy!, { ...italy!, back: 'Roma' });
		expect(files.get('R/Geo.md')).toContain('Paris');
		expect(files.get('R/Geo.md')).toContain('Roma');
		await store.deleteCard(store.cards[1]!);
		expect(parseCardFile(files.get('R/Geo.md') ?? '').map((c) => c.back)).toEqual(['Paris']);
	});

	it('the same card in two decks, a move halfway, keeps its id in both', async () => {
		const block = 'Front: Capital of France?\nBack: Paris\nType: Question\nTopic: B ^labc12\n';
		const files = new Map([['R/A.md', block.replace('Topic: B', 'Topic: A')], ['R/B.md', block]]);
		const store = new Store(fakeApp(files), () => 'R');
		await store.loadCards();
		expect(store.cards.map((c) => c.id)).toEqual(['labc12', 'labc12']);
	});

	it('an edit picks the block it was asked for when two share an id', async () => {
		const deck = 'Front: Q\nBack: A ^labc12\n\n---\n\nFront: Q\nBack: A ^labc12\n';
		const files = new Map([['R/A.md', deck]]);
		const store = new Store(fakeApp(files), () => 'R');
		store.cards = parseCardFile(deck).map((c) => ({ ...c, file: 'R/A.md' }));
		store.loadCards = () => Promise.resolve();
		await store.updateCard(store.cards[1]!, { ...store.cards[1]!, back: 'B' });
		expect(parseCardFile(files.get('R/A.md') ?? '').map((c) => c.back)).toEqual(['A', 'B']);
	});

	it('ids are added to what is in the file when written, never to a copy read before', async () => {
		const files = new Map([
			['R/A.md', 'Front: a\nBack: b\n'],
			['R/B.md', 'Front: c\nBack: d\n'],
		]);
		const typed = 'Front: c\nBack: d\n\n---\n\nFront: typed meanwhile\nBack: x\n';
		const store = new Store(fakeApp(files, (p) => p === 'R/A.md' && files.set('R/B.md', typed)), () => 'R');
		await store.loadCards();
		expect(files.get('R/B.md')).toContain('typed meanwhile');
		expect(parseCardFile(files.get('R/B.md') ?? '').every((c) => c.id)).toBe(true);
	});

	it('a sync conflict copy with cards is reported, not silently left out', async () => {
		notices.length = 0;
		const files = new Map([
			['R/A.md', 'Front: a\nBack: b ^labc12\n'],
			['R/A.sync-conflict-20261130-120000-ABCDEF.md', 'Front: a\nBack: b ^lzzz12\n'],
		]);
		const store = new Store(fakeApp(files), () => 'R');
		await store.loadCards();
		await store.loadCards();
		expect(store.cards.map((c) => c.id)).toEqual(['labc12']);
		expect(notices.filter((n) => n.includes('sync-conflict'))).toHaveLength(1);
	});
});

describe('a card given an id of its own keeps its schedule', () => {
	const reviewed = { st: 'active' as const, fsrs: { state: 2, stability: 30, difficulty: 5, due: '2026-12-20T12:00:00.000Z', last_review: '2026-11-20T12:00:00.000Z', elapsed_days: 0, scheduled_days: 30, learning_steps: 0, reps: 4, lapses: 0 } };
	const stability = (store: { cards: { id: string | null }[]; state: Record<string, { fsrs?: { stability: number } }> }) => store.cards.map((c) => store.state[c.id ?? '']?.fsrs?.stability ?? null);

	it('a copy pasted above the original and changed: both keep the schedule, whichever gets the new id', async () => {
		const deck = 'Front: Capital of Spain?\nBack: Madrid\nType: Question ^labc12\n\n---\n\nFront: Capital of France?\nBack: Paris\nType: Question ^labc12\n';
		const files = new Map([['R/Geo.md', deck]]);
		const store = new Store(fakeApp(files), () => 'R');
		store.state = { labc12: reviewed };
		await store.loadCards();
		expect(new Set(store.cards.map((c) => c.id)).size).toBe(2);
		expect(stability(store)).toEqual([30, 30]);
		// written to this device's state file, so it lasts and syncs
		const saved = JSON.parse(files.get('R/devices/aaaaaa/state.json') ?? '{}') as Record<string, unknown>;
		expect(Object.keys(saved)).toHaveLength(1);
	});

	it('a card moved by hand, arriving changed before it leaves the old deck, keeps the schedule', async () => {
		const files = new Map([
			['R/A.md', 'Front: Capital of France?\nBack: Paris\nType: Question ^labc12\n'],
			['R/B.md', 'Front: Capital of France?\nBack: Paris (Île-de-France)\nType: Question ^labc12\n'],
		]);
		const store = new Store(fakeApp(files), () => 'R');
		store.state = { labc12: reviewed, 'labc12-c2': reviewed };
		await store.loadCards();
		files.delete('R/A.md');
		await store.loadCards();
		expect(store.cards).toHaveLength(1);
		expect(stability(store)).toEqual([30]);
	});

	it('never overwrites a schedule the new id already has', async () => {
		const deck = 'Front: a\nBack: b ^labc12\n\n---\n\nFront: c\nBack: d ^labc12\n';
		const first = new Store(fakeApp(new Map([['R/A.md', deck]])), () => 'R');
		await first.loadCards();
		const fresh = first.cards[1]?.id as string;
		const files = new Map([['R/A.md', deck]]);
		const store = new Store(fakeApp(files), () => 'R');
		store.state = { labc12: reviewed, [fresh]: { ...reviewed, fsrs: { ...reviewed.fsrs, stability: 2 } } };
		await store.loadCards();
		expect(stability(store)).toEqual([30, 2]);
	});

	// the other device must not get the new id before its schedule, nor a crash between the two lose it
	it('is saved before the file gets the new id', async () => {
		const deck = 'Front: a\nBack: b ^labc12\n\n---\n\nFront: c\nBack: d ^labc12\n';
		const files = new Map([['R/A.md', deck]]);
		let savedAtWrite = '';
		const store = new Store(fakeApp(files, () => (savedAtWrite = files.get('R/devices/aaaaaa/state.json') ?? '')), () => 'R');
		store.state = { labc12: reviewed };
		await store.loadCards();
		const fresh = store.cards[1]?.id as string;
		expect(Object.keys(JSON.parse(savedAtWrite || '{}') as object)).toEqual([fresh]);
	});

	it('follows the id given at write time when the file changed meanwhile', async () => {
		const block = (f: string) => `Front: ${f}\nBack: b ^labc12\n`;
		const files = new Map([['R/A.md', `${block('a')}\n---\n\n${block('c')}`]]);
		const store = new Store(fakeApp(files, (p) => files.set(p, `${block('a')}\n---\n\n${block('typed')}`)), () => 'R');
		store.state = { labc12: reviewed };
		await store.loadCards();
		expect(stability(store)).toEqual([30, 30]);
	});
});
