import { describe, expect, it, vi } from 'vitest';

vi.mock('obsidian', () => {
	class TFile {
		extension = 'md';
		constructor(public path = '') {}
	}
	return {
		normalizePath: (p: string) => p,
		Notice: class {},
		TFile,
		Vault: { recurseChildren: (root: { files: unknown[] }, cb: (f: unknown) => void) => root.files.forEach(cb) },
	};
});

const { TFile } = await import('obsidian');
const { Store } = await import('../src/store/store');

const CARD = 'Front: USER\nBack: CARD ^luser1\n';

/** A vault in memory, path → text; `unindexed` files exist on disk only. */
function fakeApp(files: Map<string, string>, unindexed = new Set<string>()) {
	const File = TFile as unknown as new (path: string) => { path: string };
	const indexed = () => [...files.keys()].filter((k) => !unindexed.has(k) && k.endsWith('.md'));
	return {
		vault: {
			getFolderByPath: () => ({ files: indexed().map((p) => new File(p)) }),
			getFileByPath: (p: string) => (files.has(p) && !unindexed.has(p) ? new File(p) : null),
			getAbstractFileByPath: () => null,
			cachedRead: (f: { path: string }) => Promise.resolve(files.get(f.path) ?? ''),
			read: (f: { path: string }) => Promise.resolve(files.get(f.path) ?? ''),
			modify: (f: { path: string }, t: string) => Promise.resolve(void files.set(f.path, t)),
			process: (f: { path: string }, fn: (t: string) => string) => Promise.resolve(void files.set(f.path, fn(files.get(f.path) ?? ''))),
			create: (p: string, t: string) => (files.has(p) ? Promise.reject(new Error('File already exists.')) : Promise.resolve(void files.set(p, t))),
			createFolder: () => Promise.resolve(),
			adapter: {
				exists: (p: string) => Promise.resolve(files.has(p) || [...files.keys()].some((k) => k.startsWith(p + '/'))),
				read: (p: string) => Promise.resolve(files.get(p) ?? ''),
				write: (p: string, t: string) => Promise.resolve(void files.set(p, t)),
				list: (p: string) => Promise.resolve({ files: [...files.keys()].filter((k) => k.startsWith(p + '/') && !k.slice(p.length + 1).includes('/')), folders: [] }),
			},
		},
		loadLocalStorage: () => 'aaaaaa',
		saveLocalStorage: () => undefined,
	} as never;
}

describe('B1: the history folder holds decks too', () => {
	it('reads decks in the history folder and day files with cards; hides only day files without cards', async () => {
		const files = new Map([
			['R/History/Rome.md', 'Front: Rome?\nBack: Italy ^lrome1\n'],
			['R/History/2026-11-28.md', CARD],
			['R/History/2026-11-29.md', '# 29 November 2026\n\n## 09:00, 1 min, 1 card\n\n- [[R/AWS#^labc12|Q]] · Good\n'],
		]);
		const store = new Store(fakeApp(files), () => 'R', () => 'History');
		await store.loadCards();
		expect(store.cards.map((c) => c.file).sort()).toEqual(['R/History/2026-11-28.md', 'R/History/Rome.md']);
		expect(store.emptyFiles).toEqual([]);
	});

	it('never overwrites a day file that holds cards, indexed or not', async () => {
		const files = new Map([['R/History/2026-11-29.md', CARD], ['R/History/2026-11-30.md', 'Front: X\nBack: Y ^lxxxx1\n']]);
		const store = new Store(fakeApp(files, new Set(['R/History/2026-11-30.md'])), () => 'R', () => 'History');
		await expect(store.writeHistoryFile('R/History/2026-11-29.md', '# day\n')).rejects.toThrow('holds cards');
		await expect(store.writeHistoryFile('R/History/2026-11-30.md', '# day\n')).rejects.toThrow('holds cards');
		expect(files.get('R/History/2026-11-29.md')).toBe(CARD);
	});

	it('C6: a day file that arrived by sync and is not indexed yet is written through the adapter', async () => {
		const files = new Map([['R/History/2026-11-29.md', '# old\n']]);
		const store = new Store(fakeApp(files, new Set(['R/History/2026-11-29.md'])), () => 'R', () => 'History');
		await store.writeHistoryFile('R/History/2026-11-29.md', '# new\n');
		expect(files.get('R/History/2026-11-29.md')).toBe('# new\n');
	});

	it('reserves devices and the day names of the history, nothing else', async () => {
		const store = new Store(fakeApp(new Map()), () => 'R', () => 'History');
		expect(store.isReservedDeck('devices')).toBe(true);
		expect(store.isReservedDeck('history/2026-11-29')).toBe(true);
		expect(store.isReservedDeck('History/Rome')).toBe(false);
		expect(store.isReservedDeck('History')).toBe(false);
		await expect(store.addCard({ id: null, type: 'Question', front: 'q', back: 'a', topics: ['History > 2026-11-29'], source: '' })).rejects.toThrow('reserved');
		await expect(store.renameDeck('AWS', 'History/2026-11-29')).rejects.toThrow('reserved');
	});
});
