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
const { renderDay, sessions } = await import('../src/core/history');
const entry = (id: string, t: string) => ({ id, t, grade: 3, seconds: 1, type: 'Question', new: false, extra: false });

describe('a history day file cut short by a crash', () => {
	const cards = [{ id: 'labc12', type: 'Question', front: 'Capital of France?', back: 'Paris', topics: [], source: '', file: 'R/Geo.md', start: 0, end: 0 }];
	const log = [entry('labc12', '2026-11-29T12:00:00.000Z'), entry('lgone1', '2026-11-29T12:01:00.000Z')];
	const full = renderDay('2026-11-29', sessions(log), cards);

	it('is written again whole', async () => {
		const cut = full.slice(0, full.length - 8);
		expect(cut.endsWith('\n')).toBe(false);
		const files = new Map([['R/History/2026-11-29.md', cut]]);
		const store = new Store(fakeApp(files), () => 'R', () => 'History');
		await store.writeHistoryFile('R/History/2026-11-29.md', full);
		expect(files.get('R/History/2026-11-29.md')).toBe(full);
	});

	it('but a line someone added at the end, with no newline, still keeps the file as it is', async () => {
		const files = new Map([['R/History/2026-11-29.md', full + '- my own note']]);
		const store = new Store(fakeApp(files), () => 'R', () => 'History');
		await expect(store.writeHistoryFile('R/History/2026-11-29.md', full)).rejects.toThrow('left as it is');
	});
});
