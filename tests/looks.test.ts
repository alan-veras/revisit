import { describe, expect, it, vi } from 'vitest';
import { coverName, looksOf, moveEntries, parseEntries, removeEntries, serializeEntries, setEntry } from '../src/core/looks';

vi.mock('obsidian', () => {
	class TFile {}
	return { normalizePath: (p: string) => p, Notice: class {}, TFile, Vault: { recurseChildren: () => undefined } };
});

const { Store } = await import('../src/store/store');

const map = () => new Map<string, unknown>([['A', { color: '#000000' }], ['A/B', { image: 'x.png' }], ['AB', { color: '#111111' }]]);

describe('the looks map', () => {
	it('reads what it writes and keeps only what it can draw', () => {
		expect(parseEntries(serializeEntries(map()))).toEqual(map());
		expect(parseEntries('')).toEqual(new Map());
		expect(() => parseEntries('[1]')).toThrow();
		expect(() => parseEntries('{')).toThrow();
		const read = looksOf(parseEntries('{"a":{"color":"red"},"b":{"color":"#ABCDEF"},"c":3,"d":{"image":""}}'));
		expect([...read]).toEqual([['b', { color: '#ABCDEF' }]]);
	});

	it('sets and takes away one deck', () => {
		expect(setEntry(new Map(), 'A', { color: '#000000' }).size).toBe(1);
		expect([...setEntry(map(), 'A', null).keys()]).toEqual(['A/B', 'AB']);
	});

	it('moves and removes by path prefix, not by name prefix', () => {
		expect([...moveEntries(map(), 'A', 'C/A').keys()].sort()).toEqual(['AB', 'C/A', 'C/A/B']);
		expect([...removeEntries(map(), 'A').keys()]).toEqual(['AB']);
		// what was left under the new name does not stay on the moved deck
		expect([...moveEntries(map(), 'AB', 'A').keys()]).toEqual(['A']);
		expect([...moveEntries(map(), 'A', 'a').keys()].sort()).toEqual(['AB', 'a', 'a/B']);
	});

	it('names a copied picture without clashing', () => {
		expect(coverName('x.jpg', 'image/jpeg', [])).toBe('x.jpg');
		expect(coverName('X.jpg', 'image/jpeg', ['x.jpg', 'x-2.jpg'])).toBe('X-3.jpg');
		expect(coverName('.a:b?.PNG', '', [])).toBe('a-b-.PNG');
		expect(coverName('1000012', 'image/webp', [])).toBe('1000012.webp');
		expect(coverName('', 'image/svg+xml', [])).toBe('cover.svg');
	});
});

describe('the looks in the store', () => {
	const setup = (files: Map<string, string>) => {
		const folders = new Set<string>();
		const adapter = {
			exists: (p: string) => Promise.resolve(files.has(p) || folders.has(p)),
			read: (p: string) => Promise.resolve(files.get(p) ?? ''),
			write: (p: string, t: string) => Promise.resolve(void files.set(p, t)),
			writeBinary: (p: string) => Promise.resolve(void files.set(p, 'bytes')),
			mkdir: (p: string) => Promise.resolve(void folders.add(p)),
			list: (p: string) => Promise.resolve({ files: [...files.keys()].filter((k) => k.startsWith(p + '/')), folders: [] }),
		};
		const app = {
			vault: { adapter, createFolder: (p: string) => Promise.resolve(void folders.add(p)), getAbstractFileByPath: () => null, getFolderByPath: () => null },
		};
		return new Store(app as never, () => 'R');
	};

	it('writes nothing until a look is chosen, and rename and delete follow it', async () => {
		const files = new Map<string, string>();
		const store = setup(files);
		await store.renameDeck('A', 'B');
		await store.deleteDeck('B');
		await store.setLook('A', null);
		expect([...files.keys()]).toEqual([]);
		await store.setLook('A', { color: '#000000' });
		await store.renameDeck('A', 'B');
		expect([...store.looks.keys()]).toEqual(['B']);
		await store.deleteDeck('B');
		expect(files.get('R/decks.json')).toBe('{}\n');
	});

	it('copies pictures under free names, and a picture gone shows nothing but stays in the file', async () => {
		const files = new Map<string, string>();
		const store = setup(files);
		const first = await store.addCover('p.png', 'image/png', new ArrayBuffer(0));
		expect(first).toBe('R/.covers/p.png');
		expect(await store.addCover('p.png', 'image/png', new ArrayBuffer(0))).toBe('R/.covers/p-2.png');
		await store.setLook('A', { image: first });
		expect(store.looks.size).toBe(1);
		files.delete(first);
		await store.loadLooks();
		expect(store.looks.size).toBe(0);
		expect(files.get('R/decks.json')).toContain(first);
	});

	it('never overwrites a file it cannot read', async () => {
		const files = new Map([['R/decks.json', '{ broken']]);
		const store = setup(files);
		await expect(store.setLook('A', { color: '#000000' })).rejects.toThrow();
		expect(files.get('R/decks.json')).toBe('{ broken');
	});
});
