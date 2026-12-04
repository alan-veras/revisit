import { describe, expect, it, vi } from 'vitest';
import { cardLink, dailyLine, historyFolder, isGeneratedDay, keepsSession, renderDay, sessions, sessionsByDay, shortText, updateDaily } from '../src/core/history';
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

	it('lines with a session id group by it', () => {
		const list = sessions([e('a', '2026-11-29T12:00:00Z', { s: 'x' }), e('b', '2026-11-29T12:08:00Z', { s: 'x' }), e('c', '2026-11-29T12:09:00Z', { s: 'y' })]);
		expect(list.map((s) => s.entries.map((x) => x.id))).toEqual([['a', 'b'], ['c']]);
	});

	it('a long pause inside one session id starts a new session', () => {
		// the review screen left on a card from 10:30 to 12:04, as on 4 December
		const list = sessions([e('a', '2026-11-29T12:00:00Z', { s: 'x', seconds: 5 }), e('b', '2026-11-29T13:34:00Z', { s: 'x', seconds: 5640 }), e('c', '2026-11-29T13:35:00Z', { s: 'x' })]);
		expect(list.map((s) => s.entries.map((x) => x.id))).toEqual([['a'], ['b', 'c']]);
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
	/** `disk` is what the log files hold now; `log` is the store's copy in memory */
	const store = (disk: RevlogEntry[], fail = '') =>
		({
			log: [],
			readAllLogs: () => Promise.resolve(disk),
			historyDays: () => Promise.resolve([...files.keys()].filter((k) => k.startsWith('R/History/')).map((k) => k.slice(10, -3))),
			cards: [card('aaaaaa', 'Question one')],
			historyDir: 'R/History',
			writeHistoryFile: (p: string, t: string) => (fail && p.includes(fail) ? Promise.reject(new Error('File already exists')) : Promise.resolve(void files.set(p, t))),
		}) as never;
	let files = new Map<string, string>();
	// stands in for moment: enough for this template
	const formatDay = (day: string, template: string) => template.replace('YYYY-MM-DD', day).replace('YYYY', day.slice(0, 4)).replace('[Daily Log]', 'Daily Log');
	const o = { dailyPath: 'bujo/YYYY/[Daily Log]/YYYY-MM-DD', dailyHeading: 'Revisit', formatDay };
	const daily = 'bujo/2026/Daily Log/2026-11-29.md';

	it('writes every day, updates dailies that exist and never creates one', async () => {
		files = new Map([[daily, '# 29\n\n## Kairos\n\n- 06h30 Bible\n']]);
		const log = [e('aaaaaa', '2026-11-28T12:00:00Z'), e('aaaaaa', '2026-11-29T12:00:00Z'), e('zzzzzz', '2026-11-29T12:01:00Z')];
		const r = await writeHistory(fakeApp(files), store(log), o);
		expect(r).toEqual({ days: 2, dailies: 1, failed: [] });
		expect([...files.keys()].sort()).toEqual(['R/History/2026-11-28.md', 'R/History/2026-11-29.md', daily]);
		expect(files.get(daily)).toBe('# 29\n\n## Kairos\n\n- 06h30 Bible\n\n## Revisit\n\n- [[R/History/2026-11-29|Cards reviewed today]]: 1 session, 2 cards\n');
	});

	it('leaves dailies alone when the path is empty', async () => {
		files = new Map([['2026-11-29.md', 'x']]);
		await writeHistory(fakeApp(files), store([e('aaaaaa', '2026-11-29T12:00:00Z')]), { ...o, dailyPath: '' });
		expect(files.get('2026-11-29.md')).toBe('x');
	});

	it('C1: uses the logs on disk, with lines another device synced during the session', async () => {
		files = new Map();
		const disk = [e('aaaaaa', '2026-11-29T12:00:00Z', { dev: 'devices/a' }), e('bbbbbb', '2026-11-29T12:00:30Z', { dev: 'devices/b' })];
		await writeHistory(fakeApp(files), store(disk), o, ['2026-11-29']);
		expect((files.get('R/History/2026-11-29.md') ?? '').match(/^## /gm)).toHaveLength(2);
	});

	it('C2: a day undone to nothing keeps only its title and loses its daily line', async () => {
		files = new Map([
			['R/History/2026-11-29.md', '# 29 November 2026\n\n## 09:00, 1 min, 1 card\n\n- x · Good\n'],
			[daily, '# 29\n\n## Revisit\n\n- [[R/History/2026-11-29|Cards reviewed today]]: 1 session, 1 card\n- my note\n'],
		]);
		await writeHistory(fakeApp(files), store([]), o, ['2026-11-29'], ['2026-11-29']);
		expect(files.get('R/History/2026-11-29.md')).toBe('# 29 November 2026\n');
		expect(files.get(daily)).toBe('# 29\n\n## Revisit\n\n- my note\n');
	});

	it('R5: a Rebuild never empties a day (its log may not have synced yet)', async () => {
		const day = '# 29 November 2026\n\n## 09:00, 1 min, 1 card\n\n- x · Good\n';
		files = new Map([['R/History/2026-11-29.md', day]]);
		await writeHistory(fakeApp(files), store([]), o);
		expect(files.get('R/History/2026-11-29.md')).toBe(day);
	});

	it('R9: a session with no grade undone never empties a day that has no log lines here yet', async () => {
		const day = '# 29 November 2026\n\n## 09:00, 1 min, 1 card\n\n- x · Good\n';
		files = new Map([['R/History/2026-11-29.md', day]]);
		await writeHistory(fakeApp(files), store([]), o, ['2026-11-29']);
		expect(files.get('R/History/2026-11-29.md')).toBe(day);
	});

	it('C6: one day failing does not stop the others, and is reported', async () => {
		files = new Map();
		const log = [e('aaaaaa', '2026-11-27T12:00:00Z'), e('aaaaaa', '2026-11-28T12:00:00Z'), e('aaaaaa', '2026-11-29T12:00:00Z')];
		const r = await writeHistory(fakeApp(files), store(log, '2026-11-28'), o);
		expect(r.days).toBe(2);
		expect(r.failed).toEqual(['2026-11-28: File already exists']);
		expect([...files.keys()].sort()).toEqual(['R/History/2026-11-27.md', 'R/History/2026-11-29.md']);
	});
});

describe('C3: Keep going', () => {
	it('carries the session on the same day after a short stop only', () => {
		const at = Date.parse('2026-11-29T20:00:00Z');
		expect(keepsSession('2026-11-29', at, at + 5 * 60_000)).toBe(true);
		expect(keepsSession('2026-11-29', at, at + 11 * 60_000)).toBe(false);
		// 02:59Z on the 30th is 23:59 of the 29th; 03:01Z is the 30th in Fortaleza
		const late = Date.parse('2026-11-30T02:59:00Z');
		expect(keepsSession('2026-11-29', late, late + 2 * 60_000)).toBe(false);
	});

	it('a session id that crosses midnight is split by day in the history', () => {
		const days = sessionsByDay([e('a', '2026-11-30T02:55:00Z', { s: 'x' }), e('b', '2026-11-30T03:05:00Z', { s: 'x' })]);
		expect([...days.keys()]).toEqual(['2026-11-29', '2026-11-30']);
	});
});

describe('C5: daily heading', () => {
	const target = 'R/History/2026-11-29';
	const line = `- [[${target}|Cards reviewed today]]: 1 session, 3 cards`;

	it('ignores headings in code blocks and frontmatter', () => {
		const text = '---\ntitle: x\n---\n```\n## Revisit\n```\n';
		expect(updateDaily(text, 'Revisit', target, line)).toBe(`${text}\n## Revisit\n\n${line}\n`);
	});

	it('a heading ending in # matches, and #s typed in the setting are dropped', () => {
		const text = '## C#\n\n- a\n';
		expect(updateDaily(text, 'C#', target, line)).toBe(`## C#\n\n- a\n${line}\n`);
		expect(updateDaily(updateDaily(text, 'C#', target, line), 'C#', target, line)).toBe(`## C#\n\n- a\n${line}\n`);
		expect(updateDaily('', '## Revisão', target, line)).toBe(`## Revisão\n\n${line}\n`);
	});

	it('goes before subheadings and rules of the section', () => {
		expect(updateDaily('# Revisit\n\n- a\n\n## Kairos\n- b\n', 'Revisit', target, line)).toBe(`# Revisit\n\n- a\n${line}\n\n## Kairos\n- b\n`);
		expect(updateDaily('## Revisit\n- a\n\n---\nfooter\n', 'Revisit', target, line)).toBe(`## Revisit\n- a\n${line}\n\n---\nfooter\n`);
	});

	it('keeps CRLF line ends', () => {
		const text = `## Revisit\r\n\r\n- [[${target}|Cards reviewed today]]: 1 session, 1 card\r\n- b\r\n`;
		expect(updateDaily(text, 'Revisit', target, line)).toBe(`## Revisit\r\n\r\n${line}\r\n- b\r\n`);
	});
});

describe('links (S2)', () => {
	it('keeps single brackets, drops %% and links odd paths with markdown', () => {
		expect(shortText('What is arr[0]?')).toBe('What is arr[0]?');
		expect(shortText('a %%hidden%% b')).toBe('a hidden b');
		expect(shortText('ends in [x]')).toBe('ends in [x] ');
		expect(cardLink('R/C#/Notes.md', 'abc123', 'Q [1]')).toBe('[Q \\[1\\]](<R/C#/Notes.md#^abc123>)');
		expect(cardLink('R/AWS.md', 'abc123', 'Q')).toBe('[[R/AWS#^abc123|Q]]');
	});

	it('the history folder setting falls back on empty, . or .. parts (S5)', () => {
		expect(historyFolder(' /Histórico/ ', 'History')).toBe('Histórico');
		expect(historyFolder('a/../b', 'History')).toBe('History');
		expect(historyFolder('', 'History')).toBe('History');
	});
});

describe('R1: only files the history wrote', () => {
	const cards = [card('aaaaaa', 'Q one')];
	it('recognises its own output and nothing else', () => {
		const list = sessions([e('aaaaaa', '2026-11-29T12:00:00Z'), e('gone11', '2026-11-29T12:01:00Z', { grade: 1 })]);
		expect(isGeneratedDay(renderDay('2026-11-29', list, cards), '2026-11-29')).toBe(true);
		expect(isGeneratedDay(renderDay('2026-11-29', [], cards), '2026-11-29')).toBe(true);
		expect(isGeneratedDay('', '2026-11-29')).toBe(true);
		// another day's title, a note under the right title, a list before any session
		expect(isGeneratedDay(renderDay('2026-11-28', list, cards), '2026-11-29')).toBe(false);
		expect(isGeneratedDay('# 29 November 2026\n\nMy notes about this day.\n', '2026-11-29')).toBe(false);
		expect(isGeneratedDay('# 29 November 2026\n\n- buy bread\n', '2026-11-29')).toBe(false);
		expect(isGeneratedDay('# 14 July 1789\n\nThe Bastille.\n', '1789-07-14')).toBe(false);
	});
});

describe('R2, R6, R7', () => {
	const target = 'R/History/2026-11-29';
	const line = `- [[${target}|Cards reviewed today]]: 1 session, 3 cards`;

	it('R2: a note ending in an open code block gets no section, and nothing inside code is touched', () => {
		const open = '# Day\n\n```\nsome code\n';
		expect(updateDaily(open, 'Revisit', target, line)).toBe(open);
		const inside = `# Day\n\n\`\`\`\n## Revisit\n\n- [[${target}|Cards reviewed today]]: 1 session, 1 card\n`;
		expect(updateDaily(inside, 'Revisit', target, line)).toBe(inside);
		const outside = `# Day\n\n- [[${target}|Cards reviewed today]]: 1 session, 1 card\n\n\`\`\`\ncode\n`;
		expect(updateDaily(outside, 'Revisit', target, line)).toBe(outside.replace('1 session, 1 card', '1 session, 3 cards'));
	});

	it('R8: lines of mine that link the history stay, in or out of the section; only the exact line is the own one', () => {
		const note = `- Studied hard, see [[${target}|what I got wrong]] and redo it tomorrow`;
		const before = `# Day\n\n## Dedications\n\n${note}\n\n## Revisit\n\n- [[${target}]] to check\n- [[${target}|Cartões revisados hoje]]: 2 sessões, 9 cartões\n`;
		const after = updateDaily(before, 'Revisit', target, line);
		expect(after).toBe(before.replace('- [[' + target + '|Cartões revisados hoje]]: 2 sessões, 9 cartões', line));
		// zeroing the day takes out only the own line
		expect(updateDaily(after, 'Revisit', target, null)).toBe(`# Day\n\n## Dedications\n\n${note}\n\n## Revisit\n\n- [[${target}]] to check\n`);
		// with no own line yet, the note's lines stay and the section gets one
		const fresh = `# Day\n\n${note}\n`;
		expect(updateDaily(fresh, 'Revisit', target, line)).toBe(`${fresh}\n## Revisit\n\n${line}\n`);
		expect(updateDaily(fresh, 'Revisit', target, null)).toBe(fresh);
	});

	it('R8: the own line in the section wins over a copy elsewhere', () => {
		const copy = `- [[${target}|Cards reviewed today]]: 1 session, 1 card`;
		const before = `## Log\n\n${copy}\n\n## Revisit\n\n${copy}\n`;
		expect(updateDaily(before, 'Revisit', target, line)).toBe(`## Log\n\n${copy}\n\n## Revisit\n\n${line}\n`);
	});

	it('R6: mixed line ends are kept line by line', () => {
		const text = '# Day\r\n- a\n\n## Revisit\n\n- b\r\n';
		expect(updateDaily(text, 'Revisit', target, line)).toBe(`# Day\r\n- a\n\n## Revisit\n\n- b\r\n${line}\n`);
	});

	it('R7: a card shown before midnight and graded after stays in the session of the day before', () => {
		// 02:58Z on the 30th is 23:58 of the 29th in Fortaleza
		const list = sessions([e('a', '2026-11-30T02:58:00Z', { s: 'x', seconds: 5 }), e('b', '2026-11-30T03:00:30Z', { s: 'x', seconds: 60 })]);
		expect(list).toHaveLength(1);
		expect(sessionsByDay(list.flatMap((x) => x.entries)).has('2026-11-30')).toBe(false);
	});
});

describe('again in', () => {
	const cards = [card('aaaaaa', 'Q one'), card('cccccc', '==One== and ==two==', 'R/AWS.md', 'Cloze')];
	const t = '2026-11-29T12:00:00.000Z';
	const after = (ms: number) => new Date(Date.parse(t) + ms).toISOString();
	const min = 60_000;
	const day = 86_400_000;
	const lines = (log: RevlogEntry[]) => renderDay('2026-11-29', sessions(log), cards).split('\n').filter((l) => l.startsWith('- '));

	it('says days, or minutes and hours under a day, and nothing for old lines', () => {
		const cases: [number, string][] = [[min, '1 minute'], [10 * min, '10 minutes'], [60 * min, '1 hour'], [5 * 60 * min, '5 hours'], [day, '1 day'], [12 * day, '12 days']];
		const out = lines(cases.map(([ms]) => e('aaaaaa', t, { s: 'x', due: after(ms) })));
		expect(out.map((l) => l.split(' · again in ')[1])).toEqual(cases.map(([, text]) => text));
		expect(lines([e('aaaaaa', t)])).toEqual(['- [[R/AWS#^aaaaaa|Q one]] · Good']);
	});

	it('keeps each review its own value through parsing and the merge of devices, cloze highlights included', () => {
		const line = (id: string, at: string, due: string) => JSON.stringify({ ...e(id, at, { grade: 4 }), due });
		const a = parseLogLines(line('cccccc', t, after(12 * day))).entries;
		const b = parseLogLines(line('cccccc-c2', after(min), after(min + day))).entries;
		const log = mergeLogs([b, a]);
		expect(lines(log)).toEqual(['- [[R/AWS#^cccccc|___ and two]] · Easy · again in 12 days', '- [[R/AWS#^cccccc|One and ___]] · Easy · again in 1 day']);
		expect(isGeneratedDay(renderDay('2026-11-29', sessions(log), cards), '2026-11-29')).toBe(true);
	});
});

describe('Portuguese history of 1.5.0', () => {
	const old = '# 29 de novembro de 2026\n\n## 09h00, 1 min, 1 cartão\n\n- (cartão apagado) · De novo\n- [[R/AWS#^aaaaaa|Pergunta?]] · Fácil\n';
	const target = 'R/History/2026-11-29';

	it('is still recognised as written by Revisit', () => {
		expect(isGeneratedDay(old, '2026-11-29')).toBe(true);
		expect(isGeneratedDay(old + 'minha nota\n', '2026-11-29')).toBe(false);
	});

	it('its daily line is replaced in place, once, and the rest is kept', () => {
		const before = `## Revisão\n\n- minha nota\n- [[${target}|Cartões revisados hoje]]: 2 sessões, 9 cartões\n\n## Outro\n`;
		const line = dailyLine(target, sessions([e('aaaaaa', '2026-11-29T12:00:00Z')]));
		const next = updateDaily(before, 'Revisão', target, line);
		expect(next).toBe(`## Revisão\n\n- minha nota\n- [[${target}|Cards reviewed today]]: 1 session, 1 card\n\n## Outro\n`);
		expect(updateDaily(next, 'Revisão', target, line)).toBe(next);
	});
});
