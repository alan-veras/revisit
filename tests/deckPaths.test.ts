import { describe, expect, it, vi } from 'vitest';
import { childDecks } from '../src/core/decks';

vi.mock('obsidian', () => {
	class Base {}
	class TFile {
		extension = 'md';
		constructor(public path = '') {}
	}
	return {
		normalizePath: (p: string) => p,
		Platform: { isMobile: false },
		TFile,
		Vault: { recurseChildren: (root: { files: unknown[] }, cb: (f: unknown) => void) => root.files.forEach(cb) },
		Component: Base,
		ItemView: Base,
		Modal: Base,
		SuggestModal: Base,
		FuzzySuggestModal: Base,
		PluginSettingTab: Base,
		MarkdownRenderer: Base,
		Menu: Base,
		Notice: Base,
		setIcon: () => undefined,
	};
});

const { TFile } = await import('obsidian');
const { Store } = await import('../src/store/store');
const { ReviewView } = await import('../src/ui/ReviewView');

describe('deckPaths', () => {
	it('lists empty deck files, not backups, sync conflicts or device files', async () => {
		const File = TFile as unknown as new (path: string) => object;
		const files = ['R/Bíblia/Novo Testamento/João.md', 'R/Notas.md', 'R/AWS.backup-1.md', 'R/devices/aaaaaa/x.md', 'R/Social.sync-conflict-1.md'].map((p) => new File(p));
		const app = { vault: { getFolderByPath: () => ({ files }), cachedRead: (f: { path: string }) => Promise.resolve(f.path.includes('Notas') ? 'no cards here' : '') } };
		const store = new Store(app as never, () => 'R');
		await store.loadCards();
		const view = Object.assign(Object.create(ReviewView.prototype) as object, { plugin: { store, settings: { folder: 'R' } } }) as unknown as { deckPaths(): string[] };
		const paths = view.deckPaths();
		expect(paths).toEqual(['Bíblia/Novo Testamento/João', 'Notas']);
		expect(childDecks(paths, '').map((d) => d.name)).toEqual(['Bíblia', 'Notas']);
	});

	it('a new deck with the name of an empty one, in another case, is that deck', () => {
		const store = { cards: [], emptyFiles: ['R/Social.md'], isReservedDeck: () => false };
		let target = '';
		const view = Object.assign(Object.create(ReviewView.prototype) as object, {
			plugin: { store, settings: { folder: 'R' } },
			askName: (_title: string, _value: string, _button: string, done: (name: string) => void) => done('social'),
			openFolder: (deck: string) => (target = deck),
		}) as unknown as { askDeck(parent: string): void };
		view.askDeck('');
		expect(target).toBe('Social');
	});

	it('naming a deck creates it and opens it, without asking for a card; closing the modal does nothing', async () => {
		const calls: string[] = [];
		let name: string | null = 'Social';
		const store = { cards: [], emptyFiles: [], isReservedDeck: () => false, createDeck: (d: string) => (calls.push(`create ${d}`), Promise.resolve()) };
		const view = Object.assign(Object.create(ReviewView.prototype) as object, {
			plugin: { store, settings: { folder: 'R' }, openCreate: () => calls.push('card') },
			// Esc closes the modal without ever calling `done`
			askName: (_title: string, _value: string, _button: string, done: (n: string) => void) => (name === null ? undefined : done(name)),
			openFolder: (d: string) => calls.push(`open ${d}`),
		}) as unknown as { askDeck(parent: string): void };
		view.askDeck('');
		await Promise.resolve();
		name = 'EC2';
		view.askDeck('AWS');
		await Promise.resolve();
		name = null;
		view.askDeck('');
		expect(calls).toEqual(['create Social', 'open Social', 'create AWS/EC2', 'open AWS/EC2']);
	});

	it('renaming or moving onto an empty deck in another case is refused', () => {
		const renamed: string[] = [];
		const store = {
			cards: [],
			emptyFiles: ['R/Social.md', 'R/Falar.md', 'R/A/social.md'],
			renameDeck: (from: string, to: string) => (renamed.push(`${from} > ${to}`), Promise.resolve()),
		};
		const view = Object.assign(Object.create(ReviewView.prototype) as object, {
			plugin: { store, settings: { folder: 'R' } },
			changeDeck: () => undefined,
		}) as unknown as { relocateDeck(from: string, to: string): void };
		view.relocateDeck('Falar', 'social'); // rename
		view.relocateDeck('A/social', 'social'); // move
		expect(renamed).toEqual([]);
		view.relocateDeck('Social', 'SOCIAL'); // a change of case of the deck itself
		expect(renamed).toEqual(['Social > SOCIAL']);
	});

	it('a deck of suspended cards only is listed and its name is taken, with nothing to review', () => {
		const renamed: string[] = [];
		let target = '';
		const store = {
			cards: [{ id: 'lsus001', type: 'basic', front: 'q', back: 'a', file: 'R/Social.md' }],
			state: { lsus001: { st: 'suspended' } },
			log: [],
			isReservedDeck: () => false,
			emptyFiles: ['R/Falar.md'],
			renameDeck: (from: string, to: string) => (renamed.push(`${from} > ${to}`), Promise.resolve()),
		};
		const view = Object.assign(Object.create(ReviewView.prototype) as object, {
			plugin: { store, settings: { folder: 'R' }, scheduler: { retrievability: () => 1 } },
			askName: (_title: string, _value: string, _button: string, done: (name: string) => void) => done('social'),
			openFolder: (deck: string) => (target = deck),
			changeDeck: () => undefined,
		}) as unknown as {
			deckPaths(): string[];
			askDeck(parent: string): void;
			relocateDeck(from: string, to: string): void;
			todayQueue(deck: string | null): unknown[];
			aheadQueue(deck: string | null): unknown[];
		};
		expect(view.deckPaths()).toEqual(['Social', 'Falar']);
		view.askDeck('');
		expect(target).toBe('Social');
		view.relocateDeck('Falar', 'social');
		expect(renamed).toEqual([]);
		for (const deck of ['Social', null]) {
			expect(view.todayQueue(deck)).toEqual([]);
			expect(view.aheadQueue(deck)).toEqual([]);
		}
	});
});
