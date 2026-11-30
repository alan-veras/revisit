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
const { parseLogLines } = await import('../src/store/data');
const entry = (id: string, t: string) => ({ id, t, grade: 3, seconds: 1, type: 'Question', new: false, extra: false });

describe('a log line cut short by a crash', () => {
	it('does not take the next grade with it', async () => {
		const path = 'R/devices/aaaaaa/review-log.jsonl';
		const files = new Map([[path, JSON.stringify(entry('la0001', '2026-11-29T12:00:00.000Z')) + '\n{"id":"la0002","t":"2026-11-29T12:01:00.000Z","sec']]);
		const store = new Store(fakeApp(files), () => 'R');
		await store.appendLog(entry('la0003', '2026-11-29T12:02:00.000Z'));
		await store.appendLog(entry('la0004', '2026-11-29T12:03:00.000Z'));
		const read = parseLogLines(files.get(path) ?? '');
		expect(read.entries.map((e) => e.id)).toEqual(['la0001', 'la0003', 'la0004']);
		expect(read.bad).toBe(1);
	});
});
