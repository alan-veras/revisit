import { dayStart, daysBetween } from './day';
import { deckOf, inDeck } from './decks';
import type { QueueItem } from './queue';
import { MAX_LOOK_MS } from './history';
import { isNew } from './scheduler';
import type { RevlogEntry } from './types';

/**
 * Pure numbers for the data screen. Definitions:
 * - lapse: a log line with grade 1 (Again) and state 2 (the card was in review): a mature card forgotten.
 * - retention: of the lines graded while the card was mature (state 2), the share not graded Again (Hard is a recall, as in FSRS).
 * - small: fewer than SMALL_SAMPLE reviews of mature cards, the reviews a retention rests on, so no rate is shown.
 * - time: each review counts at most MAX_LOOK_MS, as in the history: a card left open for hours was a pause.
 * Times in the log are UTC ISO strings; days are study days in local time (see day.ts).
 */

const DAY_MS = 86_400_000;
/** 30 mature reviews: at 90% that is about 3 Again, so one more moves the rate 3 points, not 5 as at 20. */
export const SMALL_SAMPLE = 30;
/** Retention the screen holds a card type to. */
export const TARGET_RETENTION = 0.9;
/** A card is listed as slow when its median is more than this many times the median of its type. */
export const SLOW_FACTOR = 3;
/** A card is listed as failing after this many lapses. */
export const MIN_LAPSES = 3;
/** The default load limit is read from this many days ahead, whatever the window drawn. */
const LIMIT_DAYS = 14;

export interface StatsOptions {
	now: Date;
	/** how many days back to look, or 'all' (default 30) */
	sinceDays?: number | 'all';
	/** only this deck and its subdecks */
	deck?: string;
	/** needed for `deck` when a log line has none: the deck is then read from the card's file */
	items?: QueueItem[];
	/** the Revisit folder, to turn a card file into a deck path */
	base?: string;
}

export function median(values: number[]): number | null {
	if (!values.length) return null;
	const s = [...values].sort((a, b) => a - b);
	const m = s.length >> 1;
	return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
}

/** Lines of the deck asked for: the deck written in the line, else the card's current deck. No deck keeps every line. */
export function inScope(log: RevlogEntry[], o: Pick<StatsOptions, 'deck' | 'items' | 'base'>): RevlogEntry[] {
	if (!o.deck) return log;
	const wanted = o.deck;
	const current = new Map<string, string>();
	for (const it of o.items ?? []) current.set(it.key, deckOf(it.card.file ?? '', o.base ?? ''));
	return log.filter((e) => {
		const d = e.deck ?? current.get(e.id);
		return d !== undefined && inDeck(d, wanted);
	});
}

const between = (log: RevlogEntry[], from: number, to: number): RevlogEntry[] =>
	log.filter((e) => {
		const t = new Date(e.t).getTime();
		return t >= from && t < to;
	});

function retention(log: RevlogEntry[]): number | null {
	const mature = log.filter((e) => e.state === 2);
	return mature.length ? mature.filter((e) => e.grade >= 2).length / mature.length : null;
}

export interface TypeStats {
	type: string;
	n: number;
	/** shares of the reviews, 0 to 1 */
	again: number;
	hard: number;
	good: number;
	easy: number;
	/** median seconds to grade; null without lines */
	seconds: number | null;
	lapses: number;
	/** retention of mature cards, 0 to 1; null when none was mature */
	retention: number | null;
	/** how many reviews of mature cards that retention rests on */
	matureN: number;
	/** retention now minus retention in the 30 days before the period (0.03 is 3 points up); null without a base */
	trend: number | null;
	small: boolean;
}

/** Reviews by card type, worst retention first and small samples last. */
export function byType(log: RevlogEntry[], o: StatsOptions): TypeStats[] {
	const now = o.now.getTime();
	const since = o.sinceDays ?? 30;
	const scoped = inScope(log, o);
	const current = since === 'all' ? between(scoped, -Infinity, Infinity) : between(scoped, now - since * DAY_MS, Infinity);
	const before = since === 'all' ? [] : between(scoped, now - (since + 30) * DAY_MS, now - since * DAY_MS);
	const types = [...new Set(current.map((e) => e.type))];
	const out = types.map((type): TypeStats => {
		const rows = current.filter((e) => e.type === type);
		const share = (g: number) => rows.filter((e) => e.grade === g).length / rows.length;
		const r = retention(rows);
		const matureN = rows.filter((e) => e.state === 2).length;
		const prev = retention(before.filter((e) => e.type === type));
		return {
			type,
			n: rows.length,
			again: share(1),
			hard: share(2),
			good: share(3),
			easy: share(4),
			seconds: median(rows.map((e) => e.seconds)),
			lapses: rows.filter((e) => e.grade === 1 && e.state === 2).length,
			retention: r,
			matureN,
			trend: r !== null && prev !== null ? r - prev : null,
			small: matureN < SMALL_SAMPLE,
		};
	});
	const worst = (s: TypeStats) => s.retention ?? 2;
	return out.sort((a, b) => Number(a.small) - Number(b.small) || worst(a) - worst(b) || b.n - a.n);
}

export type HardReason = 'lapses' | 'slow' | 'type';

export interface HardCard {
	key: string;
	front: string;
	type: string;
	deck: string;
	lapses: number;
	reviews: number;
	/** median seconds of this card; null without lines */
	seconds: number | null;
	/** FSRS difficulty (1 to 10); null for a card never scheduled */
	difficulty: number | null;
	reasons: HardReason[];
}

/** Cards that fall most, with why they are listed. A card is listed with MIN_LAPSES lapses, or when it is slow for its type. */
export function hardest(items: QueueItem[], log: RevlogEntry[], o: StatsOptions & { limit?: number; type?: string }): HardCard[] {
	const base = o.base ?? '';
	const scoped = inScope(log, o);
	const since = o.sinceDays ?? 'all';
	const rows = since === 'all' ? scoped : between(scoped, o.now.getTime() - since * DAY_MS, Infinity);
	const byKey = new Map<string, RevlogEntry[]>();
	for (const e of rows) {
		const mine = byKey.get(e.id);
		if (mine) mine.push(e);
		else byKey.set(e.id, [e]);
	}
	const typeSeconds = new Map<string, number | null>();
	const typeRetention = new Map<string, number | null>();
	for (const type of new Set(rows.map((e) => e.type))) {
		const ofType = rows.filter((e) => e.type === type);
		typeSeconds.set(type, median(ofType.map((e) => e.seconds)));
		typeRetention.set(type, retention(ofType));
	}
	const out: HardCard[] = [];
	for (const it of items) {
		const mine = byKey.get(it.key);
		if (!mine?.length || (o.type && it.card.type !== o.type)) continue;
		const lapses = mine.filter((e) => e.grade === 1 && e.state === 2).length;
		const seconds = median(mine.map((e) => e.seconds));
		const typeMedian = typeSeconds.get(it.card.type) ?? null;
		const slow = mine.length >= 3 && seconds !== null && typeMedian !== null && seconds > SLOW_FACTOR * typeMedian;
		if (lapses < MIN_LAPSES && !slow) continue;
		const low = typeRetention.get(it.card.type) ?? null;
		const reasons: HardReason[] = [];
		if (lapses >= MIN_LAPSES) reasons.push('lapses');
		if (slow) reasons.push('slow');
		if (low !== null && low < TARGET_RETENTION) reasons.push('type');
		out.push({
			key: it.key,
			front: it.card.front,
			type: it.card.type,
			deck: deckOf(it.card.file ?? '', base),
			lapses,
			reviews: mine.length,
			seconds,
			difficulty: it.fsrs?.difficulty ?? null,
			reasons,
		});
	}
	out.sort((a, b) => b.lapses - a.lapses || (b.difficulty ?? 0) - (a.difficulty ?? 0));
	return o.limit ? out.slice(0, o.limit) : out;
}

export interface LoadDay {
	/** start of the study day (local) */
	date: Date;
	/** reviews due that day; today also holds the overdue ones */
	count: number;
	over: boolean;
}

export interface Load {
	overdue: number;
	days: LoadDay[];
	limit: number;
	/** reviews due from today on, overdue included */
	total: number;
}

/** Reviews forecast per study day from `fsrs.due`. Suspended and never-scheduled cards are left out. Default limit: 1.5 times the median of the next LIMIT_DAYS days that have any review, so a phone (two weeks) and a wide screen (a month) show the same limit; with no review there is no limit (0) and no day is flagged. */
export function load(items: QueueItem[], now: Date, days = 14, limit?: number, deck?: string, base = ''): Load {
	const counts = new Array<number>(days).fill(0);
	let overdue = 0;
	for (const it of items) {
		if (it.suspended || !it.fsrs || isNew(it.fsrs)) continue;
		if (deck && !inDeck(deckOf(it.card.file ?? '', base), deck)) continue;
		const gap = daysBetween(now, new Date(it.fsrs.due));
		if (gap < 0) overdue++;
		const i = Math.max(0, gap);
		if (i < days) counts[i] = (counts[i] ?? 0) + 1;
	}
	const max = limit ?? Math.ceil(1.5 * (median(counts.slice(0, LIMIT_DAYS).filter((c) => c > 0)) ?? 0));
	const start = dayStart(now);
	return {
		overdue,
		limit: max,
		total: counts.reduce((a, b) => a + b, 0),
		days: counts.map((count, i) => {
			const date = new Date(start);
			date.setDate(date.getDate() + i);
			return { date, count, over: max > 0 && count > max };
		}),
	};
}

export interface StudyDays {
	/** oldest first, the last is today; minutes is the sum of `seconds` of the day */
	days: { date: Date; minutes: number }[];
	studied: number;
	/** median minutes of the days studied; null if none */
	median: number | null;
	/** days studied now minus days studied in the `days` before; null while the log does not reach back that far */
	trend: number | null;
}

/** Minutes per study day over the last `days`, which days had any review, and how that compares with the `days` before. */
export function studyDays(log: RevlogEntry[], now: Date, days = 30, o: Pick<StatsOptions, 'deck' | 'items' | 'base'> = {}): StudyDays {
	const rows = inScope(log, o);
	const seconds = new Map<number, number>();
	let first = Infinity;
	for (const e of rows) {
		const t = new Date(e.t);
		first = Math.min(first, t.getTime());
		const ago = daysBetween(t, now);
		seconds.set(ago, (seconds.get(ago) ?? 0) + Math.min(MAX_LOOK_MS / 1000, Math.max(0, e.seconds || 0)));
	}
	const studiedIn = (from: number, to: number) => [...seconds.keys()].filter((k) => k >= from && k < to).length;
	const start = dayStart(now);
	const out = Array.from({ length: days }, (_, i) => {
		const ago = days - 1 - i;
		const date = new Date(start);
		date.setDate(date.getDate() - ago);
		return { date, minutes: (seconds.get(ago) ?? 0) / 60 };
	});
	const worked = out.filter((d) => d.minutes > 0).map((d) => d.minutes);
	const reaches = Number.isFinite(first) && daysBetween(new Date(first), now) >= days * 2 - 1;
	return { days: out, studied: worked.length, median: median(worked), trend: reaches ? studiedIn(0, days) - studiedIn(days, days * 2) : null };
}
