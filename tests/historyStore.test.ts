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
const { parseLogLines } = await import('../src/store/data');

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
	it('undo takes the scheduled time away with its line; the earlier line keeps its own', async () => {
		const files = new Map<string, string>();
		const app = fakeApp(files) as { vault: { adapter: { append?: (p: string, t: string) => Promise<void> } } };
		app.vault.adapter.append = (p, t) => Promise.resolve(void files.set(p, (files.get(p) ?? '') + t));
		const store = new Store(app as never, () => 'R', () => 'History');
		const entry = { id: 'aaaaaa', grade: 3, seconds: 1, type: 'Question', new: false, extra: false };
		await store.appendLog({ ...entry, t: '2026-11-29T12:00:00.000Z', due: '2026-11-29T12:10:00.000Z' });
		await store.appendLog({ ...entry, t: '2026-11-29T12:11:00.000Z', due: '2026-12-11T12:11:00.000Z' });
		await store.popLog('aaaaaa');
		const text = files.get('R/devices/aaaaaa/review-log.jsonl') ?? '';
		expect(parseLogLines(text).entries.map((x) => x.due)).toEqual(['2026-11-29T12:10:00.000Z']);
	});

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
		await expect(store.writeHistoryFile('R/History/2026-11-29.md', '# day\n')).rejects.toThrow('left as it is');
		await expect(store.writeHistoryFile('R/History/2026-11-30.md', '# day\n')).rejects.toThrow('left as it is');
		expect(files.get('R/History/2026-11-29.md')).toBe(CARD);
	});

	it('C6: a day file that arrived by sync and is not indexed yet is written through the adapter', async () => {
		const files = new Map([['R/History/2026-11-29.md', '# 29 November 2026\n']]);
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

	it('R1: a note with a date for a name, not written by Revisit, is a deck and is never replaced', async () => {
		const note = '# 14 July 1789\n\nThe Bastille.\n';
		const draft = 'Some notes\n\nFront: a draft with no back\n';
		const ours = '# 29 November 2026\n\n## 09:00, 1 min, 1 card\n\n- [[R/AWS#^labc12|Q]] · Good\n';
		const files = new Map([
			['R/History/1789-07-14.md', note],
			['R/History/2026-11-28.md', draft],
			['R/History/2026-11-29.md', ours],
		]);
		const store = new Store(fakeApp(files), () => 'R', () => 'History');
		await store.loadCards();
		expect(store.emptyFiles.sort()).toEqual(['R/History/1789-07-14.md', 'R/History/2026-11-28.md']);
		expect(await store.historyDays()).toEqual(['2026-11-29']);
		await expect(store.writeHistoryFile('R/History/1789-07-14.md', '# 14 July 1789\n')).rejects.toThrow('left as it is');
		await expect(store.writeHistoryFile('R/History/2026-11-28.md', '# 28 November 2026\n')).rejects.toThrow('left as it is');
		await store.writeHistoryFile('R/History/2026-11-29.md', '# 29 November 2026\n');
		expect(files.get('R/History/1789-07-14.md')).toBe(note);
		expect(files.get('R/History/2026-11-28.md')).toBe(draft);
		expect(files.get('R/History/2026-11-29.md')).toBe('# 29 November 2026\n');
	});

	it('R3: a deck someone named like a day still takes new cards', async () => {
		const files = new Map([['R/History/2026-11-28.md', 'Front: Q\nBack: A ^lqqqq1\n']]);
		const app = fakeApp(files) as { vault: { getAbstractFileByPath: (p: string) => unknown; getFileByPath: (p: string) => unknown } };
		app.vault.getAbstractFileByPath = (p: string) => app.vault.getFileByPath(p);
		const store = new Store(app as never, () => 'R', () => 'History');
		await store.addCard({ id: null, type: 'Question', front: 'q2', back: 'a2', topics: [], source: '' }, 'History/2026-11-28');
		expect(files.get('R/History/2026-11-28.md')).toContain('q2');
	});
});
