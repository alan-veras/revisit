import { daysBetween } from './day';
import { clozes, hideCloze, imagesAsText } from './format';
import { Card, GRADES, RevlogEntry } from './types';

/** Old lines carry no session: a pause longer than this on the same device starts a new one. */
export const SESSION_GAP_MS = 10 * 60_000;

/** One review session: the grades of one device, in order. */
export interface Session {
	start: number;
	end: number;
	device: string;
	entries: RevlogEntry[];
}

const GRADE_NAMES = GRADES.map((g) => g.name);
const DELETED = '(deleted card)';
const DAILY = 'Cards reviewed today';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** What 1.5.0 could write in Portuguese: only matched, so those files and daily lines are rewritten in English. */
const OLD_PT = {
	grades: ['De novo', 'Difícil', 'Bom', 'Fácil'],
	daily: 'Cartões revisados hoje',
	months: ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'],
};

const pad = (n: number) => String(n).padStart(2, '0');
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const titleOf = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;

/** How long after the grade the card was scheduled to come back; empty for lines logged without it. */
function againIn(e: RevlogEntry): string {
	const ms = Date.parse(e.due ?? '') - Date.parse(e.t);
	if (!(ms > 0)) return '';
	const minutes = Math.max(1, Math.round(ms / 60_000));
	const hours = Math.round(ms / 3_600_000);
	// a day is counted on the calendar, as on the button: over a change of the clock it is 23 or 25 hours
	const days = ms >= 20 * 3_600_000 ? daysBetween(new Date(e.t), new Date(e.due ?? '')) : 0;
	const left = days >= 1 ? plural(days, 'day') : minutes < 60 ? plural(minutes, 'minute') : plural(hours, 'hour');
	return ` · again in ${left}`;
}

/** Local calendar day, `YYYY-MM-DD`. */
export function dayOf(time: number): string {
	const d = new Date(time);
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Longest look at a card that counts toward the session: a card left open for hours was a pause. */
export const MAX_LOOK_MS = 2 * 60_000;

/** When the card of an entry was shown: the grade time minus the time spent on it. */
const shownAt = (e: RevlogEntry) => Date.parse(e.t) - Math.min(MAX_LOOK_MS, Math.max(0, e.seconds || 0) * 1000);

/** The history folder as set, trimmed; empty, `.` or `..` parts give `fallback`. */
export function historyFolder(value: string, fallback: string): string {
	const parts = value.trim().replace(/^\/+|\/+$/g, '').split('/').map((p) => p.trim());
	return parts.some((p) => !p || p === '.' || p === '..') ? fallback : parts.join('/');
}

/** A day file of the history: `YYYY-MM-DD`. */
export const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** True for `<dir>/YYYY-MM-DD.md`, the only files the history writes. */
export function isHistoryDay(path: string, dir: string): boolean {
	return path.startsWith(`${dir}/`) && path.endsWith('.md') && DAY_RE.test(path.slice(dir.length + 1, -3));
}

/** Keep going carries the session on only on the same day and after a short pause. */
export function keepsSession(day: string, lastGradeAt: number, now: number): boolean {
	return dayOf(now) === day && now - lastGradeAt <= SESSION_GAP_MS;
}

/**
 * Sessions of a merged log (ordered by time). Lines with a session id group by it (split at midnight and at a long pause); lines
 * without one group by pause, per device. Ordered by start, then device, so every device gets the same list.
 */
export function sessions(log: RevlogEntry[]): Session[] {
	const byKey = new Map<string, Session>();
	const lastOld = new Map<string, { key: string; t: number }>();
	const lastById = new Map<string, { key: string; t: number }>();
	let n = 0;
	for (const e of log) {
		const t = Date.parse(e.t);
		if (Number.isNaN(t)) continue;
		const device = e.dev ?? '';
		let key: string;
		if (e.s) {
			// a pause longer than the gap inside one review (the screen left open, P) starts a session of its own
			const id = `${device}\0${e.s}\0${dayOf(shownAt(e))}`;
			const prev = lastById.get(id);
			key = prev && shownAt(e) - prev.t <= SESSION_GAP_MS ? prev.key : `${id}\0${n++}`;
			lastById.set(id, { key, t });
			lastOld.delete(device);
		} else {
			const prev = lastOld.get(device);
			key = prev && t - prev.t <= SESSION_GAP_MS ? prev.key : `${device}\0#${n++}`;
			lastOld.set(device, { key, t });
		}
		const s = byKey.get(key);
		if (s) {
			s.entries.push(e);
			s.end = Math.max(s.end, t);
			s.start = Math.min(s.start, shownAt(e));
		} else byKey.set(key, { start: shownAt(e), end: t, device, entries: [e] });
	}
	return [...byKey.values()].sort((a, b) => a.start - b.start || (a.device < b.device ? -1 : a.device > b.device ? 1 : 0));
}

/** Sessions grouped by the local day they started on. */
export function sessionsByDay(log: RevlogEntry[]): Map<string, Session[]> {
	const out = new Map<string, Session[]>();
	for (const s of sessions(log)) {
		const day = dayOf(s.start);
		out.set(day, [...(out.get(day) ?? []), s]);
	}
	return out;
}

const cardCount = (list: Session[]) => new Set(list.flatMap((s) => s.entries.map((e) => e.id))).size;

/** One line of text, safe inside a wiki link alias, at most `max` characters. Single brackets stay (`arr[0]`). */
export function shortText(text: string, max = 80): string {
	const flat = imagesAsText(text)
		.replace(/==|%%/g, '')
		.replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2')
		.replace(/\[{2,}/g, '[')
		.replace(/\]{2,}/g, ']')
		.replace(/\|/g, '/')
		.replace(/\s+/g, ' ')
		.trim();
	const cut = flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
	// a `]` right before the closing `]]` would end the link early
	return cut.endsWith(']') ? `${cut} ` : cut;
}

/** A link to a card's block. A path a wiki link cannot carry (`#`, `^`, `[`, `]`, `|`) gets a markdown link. */
export function cardLink(file: string, id: string, front: string): string {
	if (!/[#^[\]|]/.test(file)) return `[[${file.replace(/\.md$/, '')}#^${id}|${front}]]`;
	return `[${front.replace(/[[\]]/g, '\\$&')}](<${file}#^${id}>)`;
}

/** What the log line points at: the card, and the front as it was asked (a cloze with its highlight hidden). */
function describe(key: string, cards: Map<string, Card>): { card: Card; front: string } | null {
	const [id = '', hole] = key.split('-c');
	const card = cards.get(id);
	if (!card) return null;
	const i = hole ? Number(hole) - 1 : 0;
	const front = card.type === 'Cloze' && clozes(card.front).length ? hideCloze(card.front, i) : card.front;
	return { card, front };
}

const dateOf = (day: string): Date => {
	const [y, m, d] = day.split('-').map(Number);
	return new Date(y ?? 0, (m ?? 1) - 1, d ?? 1);
};

const escapeRe = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * True when `text` is what `renderDay` writes for `day`, or what it wrote in Portuguese (or is empty): the only files
 * the history may rewrite. A note someone wrote, even with a date for a name, is never one.
 */
export function isGeneratedDay(text: string, day: string): boolean {
	const lines = text.split(/\r?\n/).filter((l) => l.trim());
	if (!lines.length) return true;
	const d = dateOf(day);
	const titles = [`# ${titleOf(d)}`, `# ${d.getDate()} de ${OLD_PT.months[d.getMonth()]} de ${d.getFullYear()}`];
	if (!titles.includes(lines[0] ?? '')) return false;
	const session = /^## \d{2}[:h]\d{2}, \d+ min, \d+ (?:cards?|cartão|cartões)$/;
	const grades = [...GRADE_NAMES, ...OLD_PT.grades].join('|');
	const item = new RegExp(` · (?:${grades}|\\d+)(?: · again in \\d+ (?:minute|hour|day)s?)?$`);
	let inSession = false;
	for (const l of lines.slice(1)) {
		if (session.test(l)) inSession = true;
		else if (!inSession || !l.startsWith('- ') || !item.test(l)) return false;
	}
	return true;
}

/** The history file of one day: always built whole from the log, so every device writes the same text. */
export function renderDay(day: string, list: Session[], cards: Card[]): string {
	const byId = new Map(cards.filter((c) => c.id).map((c) => [c.id as string, c]));
	const out = [`# ${titleOf(dateOf(day))}`];
	for (const s of list) {
		const minutes = Math.max(1, Math.round((s.end - s.start) / 60_000));
		const at = new Date(s.start);
		out.push('', `## ${pad(at.getHours())}:${pad(at.getMinutes())}, ${minutes} min, ${plural(cardCount([s]), 'card')}`, '');
		for (const e of s.entries) {
			const grade = GRADE_NAMES[e.grade - 1] ?? String(e.grade);
			const found = describe(e.id, byId);
			const front = found ? shortText(found.front) || (found.card.id ?? '') : '';
			const link = found && found.card.file && found.card.id ? cardLink(found.card.file, found.card.id ?? '', front) : DELETED;
			out.push(`- ${link} · ${grade}${againIn(e)}`);
		}
	}
	return out.join('\n') + '\n';
}

/** The one line the daily note gets. `target` is the history file, without `.md`. */
export function dailyLine(target: string, list: Session[]): string {
	return `- [[${target}|${DAILY}]]: ${plural(list.length, 'session')}, ${plural(cardCount(list), 'card')}`;
}

const headingRe = /^(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
const breakRe = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;

interface LineInfo {
	/** heading level, 0 for any other line */
	level: number;
	title: string;
	/** a thematic break (`---`) outside code */
	rule: boolean;
	/** in the frontmatter or a fenced code block */
	code: boolean;
}

/** Headings and breaks of a note; the frontmatter and fenced code have none. */
function scan(lines: string[]): { info: LineInfo[]; open: boolean } {
	const out: LineInfo[] = lines.map(() => ({ level: 0, title: '', rule: false, code: false }));
	let i = 0;
	if (lines[0]?.trim() === '---') {
		const close = lines.findIndex((l, k) => k > 0 && (l.trim() === '---' || l.trim() === '...'));
		if (close > 0) for (; i <= close; i++) (out[i] as LineInfo).code = true;
	}
	let fence = '';
	for (; i < lines.length; i++) {
		const l = lines[i] ?? '';
		const f = /^ {0,3}(`{3,}|~{3,})/.exec(l);
		if (fence || f) (out[i] as LineInfo).code = true;
		if (fence) {
			if (f && f[1]?.[0] === fence[0] && (f[1]?.length ?? 0) >= fence.length && !l.trim().slice(f[1]?.length ?? 0).trim()) fence = '';
			continue;
		}
		if (f) {
			fence = f[1] ?? '';
			continue;
		}
		const h = headingRe.exec(l);
		const info = out[i] as LineInfo;
		if (h) {
			info.level = (h[1] ?? '').length;
			info.title = h[2] ?? '';
		} else info.rule = breakRe.test(l);
	}
	return { info: out, open: !!fence };
}

/** The heading as typed in the setting, without the `#`s someone may type. */
export function cleanHeading(heading: string): string {
	return heading.trim().replace(/^#+[ \t]*/, '').trim();
}

/** The daily line as `dailyLine` writes it for `target`, or wrote it in Portuguese, and nothing else. */
function ownLine(target: string): RegExp {
	return new RegExp(`^- \\[\\[${escapeRe(target)}\\|(?:${DAILY}|${OLD_PT.daily})\\]\\]: \\d+ (?:sessions?|sessão|sessões), \\d+ (?:cards?|cartão|cartões)$`);
}

/**
 * Puts `line` in the section `heading` of a daily note: replaces the note's own line (the one that links to
 * `target`) wherever it is, or adds it at the end of the section's own text (before any subheading or `---`); with
 * no such section, one is added at the end of the note, unless the note ends inside an open code block. A null
 * `line` takes the note's own line out. Line ends are kept line by line; nothing else changes.
 */
export function updateDaily(text: string, heading: string, target: string, line: string | null): string {
	const raw = text.split('\n');
	const rows = raw.map((l) => ({ text: l.endsWith('\r') ? l.slice(0, -1) : l, cr: l.endsWith('\r') }));
	const crlf = rows.filter((r) => r.cr).length * 2 > raw.length - 1;
	const out = update(rows, cleanHeading(heading) || 'Revisit', target, line, crlf);
	return out ? out.map((r) => r.text + (r.cr ? '\r' : '')).join('\n') : text;
}

interface Row {
	text: string;
	cr: boolean;
}

/** The rows changed, or null when nothing changes. */
function update(rows: Row[], heading: string, target: string, line: string | null, crlf: boolean): Row[] | null {
	const row = (text: string): Row => ({ text, cr: crlf });
	const { info, open } = scan(rows.map((r) => r.text));
	const mine = ownLine(target);
	const at = info.findIndex((h) => h.level > 0 && h.title === heading);
	let own = -1;
	// only a line exactly as Revisit writes it, outside code: the one in the section first, then anywhere
	if (at >= 0) {
		const level = info[at]?.level ?? 1;
		for (let i = at + 1; i < rows.length && !((info[i]?.level ?? 0) > 0 && (info[i]?.level ?? 0) <= level); i++)
			if (!info[i]?.code && mine.test(rows[i]?.text ?? '')) {
				own = i;
				break;
			}
	}
	if (own < 0) own = rows.findIndex((r, i) => !info[i]?.code && mine.test(r.text));
	if (own >= 0) {
		if (line === null) rows.splice(own, 1);
		else if (rows[own]?.text === line) return null;
		else (rows[own] as Row).text = line;
		return rows;
	}
	if (line === null) return null;
	if (at < 0) {
		// a section added inside an open code block would not be found next time
		if (open) return null;
		// a last line with no newline after it gets one, in the note's style
		const bare = !!rows[rows.length - 1]?.text;
		while (rows.length && !rows[rows.length - 1]?.text.trim()) rows.pop();
		const last = rows[rows.length - 1];
		if (last && bare) last.cr = crlf;
		rows.push(...(rows.length ? [row('')] : []), row(`## ${heading}`), row(''), row(line), { text: '', cr: false });
		return rows;
	}
	const level = info[at]?.level ?? 1;
	let end = at + 1;
	while (end < rows.length && !((info[end]?.level ?? 0) > 0 && (info[end]?.level ?? 0) <= level)) end++;
	// the section's own text ends at its first subheading or break
	let limit = at + 1;
	while (limit < end && !(info[limit]?.level || info[limit]?.rule)) limit++;
	let last = limit - 1;
	while (last > at && !rows[last]?.text.trim()) last--;
	const add = last === at ? [row(''), row(line)] : [row(line)];
	const next = rows[last + 1];
	// a blank line stays before what follows, and the note ends with a newline
	if (next === undefined) {
		(rows[last] as Row).cr = crlf;
		add.push({ text: '', cr: false });
	} else if (next.text.trim()) add.push(row(''));
	rows.splice(last + 1, 0, ...add);
	return rows;
}
