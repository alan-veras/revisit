import { plain } from './decks';
import type { HardCard } from './stats';
import { inScope, SMALL_SAMPLE, StatsOptions, TARGET_RETENTION, type Load, type StudyDays } from './stats';
import type { RevlogEntry } from './types';

/** The words of the data screen, kept apart from the drawing so they can be tested. */

const DAY_MS = 86_400_000;
export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
export const percent = (r: number): string => `${Math.round(r * 100)}%`;

/** 0.06 -> "6 pts up vs previous 30 days"; null while there is nothing to compare with. */
export function trendText(trend: number | null): string {
	if (trend === null) return 'no trend yet';
	const pts = Math.round(Math.abs(trend) * 100);
	if (!pts) return 'same as the previous 30 days';
	return `${pts} ${pts === 1 ? 'pt' : 'pts'} ${trend > 0 ? 'up' : 'down'} vs previous 30 days`;
}

export function seconds(s: number | null): string {
	return s === null ? '—' : `${Math.round(s)} s`;
}

/** Why a card is listed: forgotten, slow, or both, and whether its type is under the target. */
export function reasonText(c: HardCard, typeSeconds: number | null): string {
	const forgotten = c.reasons.includes('lapses') ? `Forgotten ${plural(c.lapses, 'time')} after learning it` : '';
	const slow = c.reasons.includes('slow') ? `median ${seconds(c.seconds)}${typeSeconds !== null ? `, its type takes ${seconds(typeSeconds)}` : ''}` : '';
	let text = forgotten ? (slow ? `${forgotten}; slow, ${slow}` : forgotten) : `Slow: ${slow}`;
	if (c.reasons.includes('type')) text += `; ${c.type} is below target`;
	return text;
}

/** First line of a card for a list: its front without markup, cut at the first line break. */
export function frontText(front: string): string {
	return plain(front).split('\n')[0]?.trim() || 'Card';
}

/** Cards reviewed per type in the window, for "19 reviews · 6 cards". */
export function cardsByType(log: RevlogEntry[], o: StatsOptions): Map<string, number> {
	const since = o.sinceDays ?? 30;
	const from = since === 'all' ? -Infinity : o.now.getTime() - since * DAY_MS;
	const seen = new Map<string, Set<string>>();
	for (const e of inScope(log, o)) {
		if (new Date(e.t).getTime() < from) continue;
		seen.set(e.type, (seen.get(e.type) ?? new Set()).add(e.id));
	}
	return new Map([...seen].map(([type, ids]) => [type, ids.size]));
}

/** Weekday short name, day and month: "Fri 4 Dec". */
export function dayLabel(d: Date): string {
	const part = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString('en-GB', o);
	return `${part({ weekday: 'short' })} ${part({ day: 'numeric' })} ${part({ month: 'short' })}`;
}

/** The days over the limit, as a title and a line; null when no day goes over. */
export function loadWarning(l: Load): { title: string; detail: string } | null {
	const over = l.days.filter((d) => d.over);
	if (!over.length) return null;
	const names = over.map((d) => `${dayLabel(d.date)} (${d.count})`);
	const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : (names[0] ?? '');
	return { title: `${over.length === 1 ? '1 day goes' : `${over.length} days go`} over your limit of ${l.limit}`, detail: `${list}. Adding fewer new cards this week flattens them.` };
}

/** The first line of a card in the log of `o`'s scope, for "Your log starts on 25 Nov". */
export function logStart(log: RevlogEntry[], o: Pick<StatsOptions, 'deck' | 'items' | 'base'> = {}): Date | null {
	let first = Infinity;
	for (const e of inScope(log, o)) first = Math.min(first, new Date(e.t).getTime());
	return Number.isFinite(first) ? new Date(first) : null;
}

/** The 30-against-30 line of the Time screen. */
export function studyTrendText(s: StudyDays, start: Date | null): { title: string; detail: string } {
	const title = `Last ${s.days.length} days vs the ${s.days.length} before`;
	if (s.trend !== null) {
		const n = Math.abs(s.trend);
		return { title, detail: s.trend === 0 ? 'The same number of days studied.' : `${plural(n, 'day')} ${s.trend > 0 ? 'more' : 'fewer'} studied than before.` };
	}
	const need = `Needs ${s.days.length * 2} days of history.`;
	return { title, detail: start ? `${need} Your log starts on ${start.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}.` : `${need} Nothing reviewed yet.` };
}

/** A retention number is shown only with enough reviews; the text under the bar says how many it rests on. */
export function sampleText(matureN: number, n: number, cards: number, retention: number | null): string {
	const base = `${plural(n, 'review')} · ${plural(cards, 'card')}`;
	return retention === null ? `No mature review yet · ${base}` : `${percent(retention)} of ${plural(matureN, 'mature review')} · ${base}`;
}

export const SMALL_TEXT = `Too few to judge. A rate shows after ${SMALL_SAMPLE} reviews of mature cards.`;
export const belowTarget = (r: number | null): boolean => r !== null && r < TARGET_RETENTION;
