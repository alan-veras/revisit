import { clozes, hideCloze } from './format';
import type { Card, RevlogEntry } from './types';

/** Old lines carry no session: a pause longer than this on the same device starts a new one. */
export const SESSION_GAP_MS = 10 * 60_000;

/** One review session: the grades of one device, in order. */
export interface Session {
	start: number;
	end: number;
	device: string;
	entries: RevlogEntry[];
}

export type HistoryLang = 'en' | 'pt';

interface Labels {
	grades: [string, string, string, string];
	deleted: string;
	daily: string;
	months: string[];
	title: (d: Date, months: string[]) => string;
	time: (d: Date) => string;
	count: (n: number, one: string, many: string) => string;
	card: [string, string];
	session: [string, string];
}

const pad = (n: number) => String(n).padStart(2, '0');
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const LABELS: Record<HistoryLang, Labels> = {
	en: {
		grades: ['Again', 'Hard', 'Good', 'Easy'],
		deleted: '(deleted card)',
		daily: 'Cards reviewed today',
		months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
		title: (d, m) => `${d.getDate()} ${m[d.getMonth()]} ${d.getFullYear()}`,
		time: (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`,
		count: plural,
		card: ['card', 'cards'],
		session: ['session', 'sessions'],
	},
	pt: {
		grades: ['De novo', 'Difícil', 'Bom', 'Fácil'],
		deleted: '(cartão apagado)',
		daily: 'Cartões revisados hoje',
		months: ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'],
		title: (d, m) => `${d.getDate()} de ${m[d.getMonth()]} de ${d.getFullYear()}`,
		time: (d) => `${pad(d.getHours())}h${pad(d.getMinutes())}`,
		count: plural,
		card: ['cartão', 'cartões'],
		session: ['sessão', 'sessões'],
	},
};

/** Local calendar day, `YYYY-MM-DD`. */
export function dayOf(time: number): string {
	const d = new Date(time);
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Longest look at a card that counts toward the session: a card left open for hours was a pause. */
const MAX_LOOK_MS = 2 * 60_000;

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
 * Sessions of a merged log (ordered by time). Lines with a session id group by it (split at midnight); lines
 * without one group by pause, per device. Ordered by start, then device, so every device gets the same list.
 */
export function sessions(log: RevlogEntry[]): Session[] {
	const byKey = new Map<string, Session>();
	const lastOld = new Map<string, { key: string; t: number }>();
	let n = 0;
	for (const e of log) {
		const t = Date.parse(e.t);
		if (Number.isNaN(t)) continue;
		const device = e.dev ?? '';
		let key: string;
		if (e.s) {
			key = `${device}\0${e.s}\0${dayOf(t)}`;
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
	const flat = text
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

/** The history file of one day: always built whole from the log, so every device writes the same text. */
export function renderDay(day: string, list: Session[], cards: Card[], lang: HistoryLang = 'en'): string {
	const L = LABELS[lang];
	const byId = new Map(cards.filter((c) => c.id).map((c) => [c.id as string, c]));
	const [y, m, d] = day.split('-').map(Number);
	const out = [`# ${L.title(new Date(y ?? 0, (m ?? 1) - 1, d ?? 1), L.months)}`];
	for (const s of list) {
		const minutes = Math.max(1, Math.round((s.end - s.start) / 60_000));
		out.push('', `## ${L.time(new Date(s.start))}, ${minutes} min, ${L.count(cardCount([s]), ...L.card)}`, '');
		for (const e of s.entries) {
			const grade = L.grades[e.grade - 1] ?? String(e.grade);
			const found = describe(e.id, byId);
			const front = found ? shortText(found.front) || (found.card.id ?? '') : '';
			const link = found && found.card.file && found.card.id ? cardLink(found.card.file, found.card.id ?? '', front) : L.deleted;
			out.push(`- ${link} · ${grade}`);
		}
	}
	return out.join('\n') + '\n';
}

/** The one line the daily note gets. `target` is the history file, without `.md`. */
export function dailyLine(target: string, list: Session[], lang: HistoryLang = 'en'): string {
	const L = LABELS[lang];
	return `- [[${target}|${L.daily}]]: ${L.count(list.length, ...L.session)}, ${L.count(cardCount(list), ...L.card)}`;
}

const headingRe = /^(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
const breakRe = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;

interface LineInfo {
	/** heading level, 0 for any other line */
	level: number;
	title: string;
	/** a thematic break (`---`) outside code */
	rule: boolean;
}

/** Headings and breaks of a note; the frontmatter and fenced code have none. */
function scan(lines: string[]): LineInfo[] {
	const out: LineInfo[] = lines.map(() => ({ level: 0, title: '', rule: false }));
	let i = 0;
	if (lines[0]?.trim() === '---') {
		const close = lines.findIndex((l, k) => k > 0 && (l.trim() === '---' || l.trim() === '...'));
		if (close > 0) i = close + 1;
	}
	let fence = '';
	for (; i < lines.length; i++) {
		const l = lines[i] ?? '';
		const f = /^ {0,3}(`{3,}|~{3,})/.exec(l);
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
	return out;
}

/** The heading as typed in the setting, without the `#`s someone may type. */
export function cleanHeading(heading: string): string {
	return heading.trim().replace(/^#+[ \t]*/, '').trim();
}

/**
 * Puts `line` in the section `heading` of a daily note: replaces the line that links to `target`, or adds it at
 * the end of the section's own text (before any subheading or `---`); with no such section, one is added at the
 * end of the note. A null `line` takes the note's own line out. Nothing else changes.
 */
export function updateDaily(text: string, heading: string, target: string, line: string | null): string {
	const crlf = text.includes('\r\n');
	const out = update(crlf ? text.replace(/\r\n/g, '\n') : text, cleanHeading(heading) || 'Revisit', target, line);
	return crlf ? out.replace(/\n/g, '\r\n') : out;
}

function update(text: string, heading: string, target: string, line: string | null): string {
	const lines = text.split('\n');
	const info = scan(lines);
	const at = info.findIndex((h) => h.level > 0 && h.title === heading);
	if (at < 0) {
		if (line === null) return text;
		const body = text.replace(/\n+$/, '');
		return `${body}${body ? '\n\n' : ''}## ${heading}\n\n${line}\n`;
	}
	const level = info[at]?.level ?? 1;
	let end = at + 1;
	while (end < lines.length && !((info[end]?.level ?? 0) > 0 && (info[end]?.level ?? 0) <= level)) end++;
	const mine = (l: string) => l.includes(`[[${target}|`) || l.includes(`[[${target}]]`);
	for (let i = at + 1; i < end; i++) {
		if (!mine(lines[i] ?? '')) continue;
		if (line === null) lines.splice(i, 1);
		else if (lines[i] === line) return text;
		else lines[i] = line;
		return lines.join('\n');
	}
	if (line === null) return text;
	// the section's own text ends at its first subheading or break
	let limit = at + 1;
	while (limit < end && !(info[limit]?.level || info[limit]?.rule)) limit++;
	let last = limit - 1;
	while (last > at && !(lines[last] ?? '').trim()) last--;
	const add = last === at ? ['', line] : [line];
	const next = lines[last + 1];
	// a blank line stays before what follows, and the note ends with a newline
	if (next === undefined || next.trim()) add.push('');
	lines.splice(last + 1, 0, ...add);
	return lines.join('\n');
}
