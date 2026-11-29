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

/**
 * Sessions of a merged log (ordered by time). Lines with a session id group by it; lines without one
 * group by pause, per device. Ordered by start, then device, so every device gets the same list.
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
			key = `${device}\0${e.s}`;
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

/** One line of text, safe inside a wiki link alias, at most `max` characters. */
export function shortText(text: string, max = 80): string {
	const flat = text
		.replace(/==/g, '')
		.replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2')
		.replace(/[[\]|]/g, '')
		.replace(/\s+/g, ' ')
		.trim();
	return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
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
			const front = found ? shortText(found.front) || found.card.id : '';
			const link = found && found.card.file ? `[[${found.card.file.replace(/\.md$/, '')}#^${found.card.id}|${front}]]` : L.deleted;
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

const headingRe = /^(#{1,6})\s+(.*?)\s*#*\s*$/;

/**
 * Puts `line` in the section `heading` of a daily note: replaces the line that links to `target`, or adds it at
 * the end of the section; with no such section, one is added at the end of the note. Nothing else changes.
 */
export function updateDaily(text: string, heading: string, target: string, line: string): string {
	const lines = text.split('\n');
	const at = lines.findIndex((l) => headingRe.exec(l)?.[2] === heading);
	if (at < 0) {
		const body = text.replace(/\n+$/, '');
		return `${body}${body ? '\n\n' : ''}## ${heading}\n\n${line}\n`;
	}
	const level = (headingRe.exec(lines[at] ?? '')?.[1] ?? '').length;
	let end = at + 1;
	while (end < lines.length) {
		const h = headingRe.exec(lines[end] ?? '');
		if (h && (h[1] ?? '').length <= level) break;
		end++;
	}
	const mine = (l: string) => l.includes(`[[${target}|`) || l.includes(`[[${target}]]`);
	for (let i = at + 1; i < end; i++) {
		if (mine(lines[i] ?? '')) {
			if (lines[i] === line) return text;
			lines[i] = line;
			return lines.join('\n');
		}
	}
	// after the last line with text in the section
	let last = end - 1;
	while (last > at && !(lines[last] ?? '').trim()) last--;
	const add = last === at ? ['', line] : [line];
	const next = lines[last + 1];
	// a blank line stays between the section and the next heading, and the note ends with a newline
	if (next === undefined || next.trim()) add.push('');
	lines.splice(last + 1, 0, ...add);
	return lines.join('\n');
}
