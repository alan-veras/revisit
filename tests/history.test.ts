import { describe, expect, it, vi } from 'vitest';
import { dailyLine, renderDay, sessions, sessionsByDay, updateDaily } from '../src/core/history';
import { mergeLogs, parseLogLines } from '../src/store/data';
import type { Card, RevlogEntry } from '../src/core/types';

vi.mock('obsidian', () => ({
	normalizePath: (p: string) => p,
	Notice: class {},
	TFile: class {},
	Vault: { recurseChildren: () => undefined },
}));

const { writeHistory } = await import('../src/store/history');

// TZ=America/Fortaleza (UTC-3) in npm test
const e = (id: string, t: string, o: Partial<RevlogEntry> = {}): RevlogEntry => ({ id, t, grade: 3, seconds: 0, type: 'Question', new: false, extra: false, ...o });
const card = (id: string, front: string, file = 'R/AWS.md', type = 'Question'): Card => ({ id, type, front, back: 'b', topics: [], source: '', file, start: 0, end: 0 });

describe('sessions', () => {
	it('old lines: a pause of more than 10 minutes starts a new session, per device', () => {
		const log = mergeLogs([
			[e('a', '2026-11-29T12:00:00Z', { dev: 'devices/aaa' }), e('b', '2026-11-29T12:09:00Z', { dev: 'devices/aaa' }), e('c', '2026-11-29T12:20:00Z', { dev: 'devices/aaa' })],
			[e('d', '2026-11-29T12:05:00Z', { dev: 'devices/bbb' })],
		]);
		const list = sessions(log);
		expect(list.map((s) => s.entries.map((x) => x.id))).toEqual([['a', 'b'], ['d'], ['c']]);
	});

	it('lines with a session id group by it, even after a long pause', () => {
		const list = sessions([e('a', '2026-11-29T12:00:00Z', { s: 'x' }), e('b', '2026-11-29T12:40:00Z', { s: 'x' }), e('c', '2026-11-29T12:41:00Z', { s: 'y' })]);
		expect(list.map((s) => s.entries.map((x) => x.id))).toEqual([['a', 'b'], ['c']]);
	});

	it('a card left open for hours does not move the start back', () => {
		const [s] = sessions([e('a', '2026-11-29T18:53:51Z', { seconds: 13673, s: 'x' }), e('b', '2026-11-29T18:56:18Z', { seconds: 10, s: 'x' })]);
		expect(new Date(s?.start ?? 0).toISOString()).toBe('2026-11-29T18:51:51.000Z');
	});

	it('a session belongs to the local day it started on', () => {
		// 02:00Z on the 30th is 23:00 of the 29th in Fortaleza
		const days = sessionsByDay([e('a', '2026-11-30T02:00:00Z'), e('b', '2026-11-30T12:00:00Z')]);
		expect([...days.keys()]).toEqual(['2026-11-29', '2026-11-30']);
	});

	it('reads the session field and keeps old lines readable', () => {
		const { entries } = parseLogLines('{"id":"a","t":"2026-11-29T12:00:00Z","grade":3,"seconds":1,"type":"Question","new":false,"extra":false,"s":"k2m4p6"}\n{"id":"b","t":"2026-11-29T12:00:05Z","nota":3,"segundos":1,"tipo":"Questão"}\n');
		expect(entries[0]?.s).toBe('k2m4p6');
		expect(entries[1]?.s).toBeUndefined();
	});
});

describe('day file', () => {
	const cards = [card('lzd19w', 'Who wrote [[Genesis]]?'), card('ld5mz2', 'The ==Word== was with ==God==', 'R/Bible/John.md', 'Cloze')];
	const devA = [e('lzd19w', '2026-11-29T15:05:10Z', { seconds: 10, s: 'aaaaaa', dev: 'devices/aaa' }), e('ld5mz2-c2', '2026-11-29T15:06:00Z', { grade: 4, s: 'aaaaaa', dev: 'devices/aaa' })];
	const devB = [e('gone11', '2026-11-29T18:30:00Z', { grade: 1, dev: 'devices/bbb' })];

	it('is the same text whichever device builds it, from the merged logs', () => {
		const one = sessionsByDay(mergeLogs([devA, devB])).get('2026-11-29') ?? [];
		const two = sessionsByDay(mergeLogs([devB, devA])).get('2026-11-29') ?? [];
		expect(renderDay('2026-11-29', two, cards)).toBe(renderDay('2026-11-29', one, cards));
		expect(renderDay('2026-11-29', one, cards)).toBe(
			[
				'# 29 November 2026',
				'',
				'## 12:05, 1 min, 2 cards',
				'',
				'- [[R/AWS#^lzd19w|Who wrote Genesis?]] · Good',
				'- [[R/Bible/John#^ld5mz2|The Word was with ___]] · Easy',
				'',
				'## 15:30, 1 min, 1 card',
				'',
				'- (deleted card) · Again',
				'',
			].join('\n'),
		);
	});

	it('in Portuguese', () => {
		const list = sessionsByDay(devB).get('2026-11-29') ?? [];
		expect(renderDay('2026-11-29', list, cards, 'pt')).toBe('# 29 de novembro de 2026\n\n## 15h30, 1 min, 1 cartão\n\n- (cartão apagado) · De novo\n');
		expect(dailyLine('R/History/2026-11-29', list, 'pt')).toBe('- [[R/History/2026-11-29|Cartões revisados hoje]]: 1 sessão, 1 cartão');
	});

	it('the daily line counts sessions and distinct cards', () => {
		const list = sessions([e('a', '2026-11-29T12:00:00Z', { s: 'x' }), e('a', '2026-11-29T12:01:00Z', { s: 'x' }), e('b', '2026-11-29T13:00:00Z', { s: 'y' })]);
		expect(dailyLine('R/History/2026-11-29', list)).toBe('- [[R/History/2026-11-29|Cards reviewed today]]: 2 sessions, 2 cards');
	});
});

describe('daily note', () => {
	const target = 'R/History/2026-11-29';
	const line = `- [[${target}|Cards reviewed today]]: 1 session, 3 cards`;

	it('adds the section at the end when missing', () => {
		expect(updateDaily('# Sunday\n\n- [ ] task\n', 'Revisit', target, line)).toBe(`# Sunday\n\n- [ ] task\n\n## Revisit\n\n${line}\n`);
		expect(updateDaily('', 'Revisit', target, line)).toBe(`## Revisit\n\n${line}\n`);
	});

	it('replaces its own line and touches nothing else', () => {
		const before = `# Day\n\n## Revisit\n\n- my own note\n- [[${target}|Cards reviewed today]]: 1 session, 1 card\n\n## Kairos\n\n- 09h00 Bible\n`;
		expect(updateDaily(before, 'Revisit', target, line)).toBe(`# Day\n\n## Revisit\n\n- my own note\n${line}\n\n## Kairos\n\n- 09h00 Bible\n`);
		expect(updateDaily(updateDaily(before, 'Revisit', target, line), 'Revisit', target, line)).toBe(updateDaily(before, 'Revisit', target, line));
	});

	it('adds the line at the end of an existing section, before the next heading', () => {
		const before = '## Revisit\n- note\n## Kairos\n- x';
		expect(updateDaily(before, 'Revisit', target, line)).toBe(`## Revisit\n- note\n${line}\n\n## Kairos\n- x`);
		expect(updateDaily('## Revisit\n\n## Kairos\n', 'Revisit', target, line)).toBe(`## Revisit\n\n${line}\n\n## Kairos\n`);
	});

	it('a line of another day in the section stays', () => {
		const other = '- [[R/History/2026-11-28|Cards reviewed today]]: 1 session, 1 card';
		expect(updateDaily(`## Revisit\n\n${other}\n`, 'Revisit', target, line)).toBe(`## Revisit\n\n${other}\n${line}\n`);
	});
});

describe('writeHistory', () => {
	function fakeApp(files: Map<string, string>) {
		const file = (path: string) => (files.has(path) ? { path } : null);
		return {
			vault: {
				getFileByPath: file,
				read: (f: { path: string }) => Promise.resolve(files.get(f.path) ?? ''),
				process: (f: { path: string }, fn: (t: string) => string) => Promise.resolve(void files.set(f.path, fn(files.get(f.path) ?? ''))),
				create: (p: string, t: string) => Promise.resolve(void files.set(p, t)),
			},
		} as never;
	}
	const store = (log: RevlogEntry[]) =>
		({
			log,
			cards: [card('aaaaaa', 'Question one')],
			historyDir: 'R/History',
			writeHistoryFile: (p: string, t: string) => Promise.resolve(void files.set(p, t)),
		}) as never;
	let files = new Map<string, string>();
	// stands in for moment: enough for this template
	const formatDay = (day: string, template: string) => template.replace('YYYY-MM-DD', day).replace('YYYY', day.slice(0, 4)).replace('[Daily Log]', 'Daily Log');
	const o = { lang: 'en' as const, dailyPath: 'bujo/YYYY/[Daily Log]/YYYY-MM-DD', dailyHeading: 'Revisit', formatDay };

	it('writes every day, updates dailies that exist and never creates one', async () => {
		files = new Map([['bujo/2026/Daily Log/2026-11-29.md', '# 29\n\n## Kairos\n\n- 06h30 Bible\n']]);
		const log = [e('aaaaaa', '2026-11-28T12:00:00Z'), e('aaaaaa', '2026-11-29T12:00:00Z'), e('zzzzzz', '2026-11-29T12:01:00Z')];
		const n = await writeHistory(fakeApp(files), store(log), o);
		expect(n).toBe(2);
		expect([...files.keys()].sort()).toEqual(['R/History/2026-11-28.md', 'R/History/2026-11-29.md', 'bujo/2026/Daily Log/2026-11-29.md']);
		expect(files.get('bujo/2026/Daily Log/2026-11-29.md')).toBe('# 29\n\n## Kairos\n\n- 06h30 Bible\n\n## Revisit\n\n- [[R/History/2026-11-29|Cards reviewed today]]: 1 session, 2 cards\n');
	});

	it('leaves dailies alone when the path is empty', async () => {
		files = new Map([['2026-11-29.md', 'x']]);
		await writeHistory(fakeApp(files), store([e('aaaaaa', '2026-11-29T12:00:00Z')]), { ...o, dailyPath: '' });
		expect(files.get('2026-11-29.md')).toBe('x');
	});
});
