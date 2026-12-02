import type { Card as FsrsCard } from 'ts-fsrs';
import { dayEnd, daysBetween, sameDay } from './day';
import { deckOf, inDeck } from './decks';
import { clozes, hideCloze } from './format';
import { formatInterval, fromStored, isNew, State } from './scheduler';
import { Card, CardState, NEW_PER_DAY, RevlogEntry } from './types';

export interface QueueItem {
	/** key in state.json and the log: the card id, plus `-c2`, `-c3` for the other highlights of a cloze */
	key: string;
	/** which `==highlight==` of a cloze this item asks */
	cloze?: number;
	card: Card;
	fsrs?: FsrsCard;
	suspended: boolean;
}

/** The key of highlight `i` of a card: its id for the first, then `id-c2`, `id-c3`. */
const keyOf = (id: string, i: number): string => (i ? `${id}-c${i + 1}` : id);

/**
 * A cloze edited from `before` to `after`: the state entries to write so that each schedule stays with the text of its
 * highlight, not with its place (keys go by place). A new highlight, or a place left empty, starts new. Every entry
 * written carries the time of the edit, so it wins over the old places other devices still hold until a later grade.
 */
export function remapClozes(id: string, before: string, after: string, state: Record<string, CardState>, now: Date): Record<string, CardState> {
	const was = clozes(before);
	const is = clozes(after);
	// the same place first, so a highlight written twice stays where it was
	const from = is.map((text, j) => (was[j] === text ? j : -1));
	const used = new Set(from.filter((i) => i >= 0));
	is.forEach((text, j) => {
		if ((from[j] ?? -1) >= 0) return;
		const i = was.findIndex((w, k) => w === text && !used.has(k));
		if (i >= 0) {
			from[j] = i;
			used.add(i);
		}
	});
	const out: Record<string, CardState> = {};
	for (let j = 0; j < Math.max(was.length, is.length); j++) {
		const i = from[j] ?? -1;
		if (i === j) continue;
		const src = i >= 0 ? state[keyOf(id, i)] : undefined;
		if (!src?.fsrs && !state[keyOf(id, j)]?.fsrs) continue;
		// suspension belongs to the card, on its first key
		const st = j === 0 ? (state[id]?.st ?? 'active') : 'active';
		const { fsrs } = src ?? {};
		out[keyOf(id, j)] = { st, ...(fsrs ? { fsrs } : {}), moved: now.toISOString() };
	}
	return out;
}

/** One item per card, one per highlight of a cloze. Cards of removed types are asked as question and answer; `Reverse` is ignored. */
export function buildItems(cards: Card[], state: Record<string, CardState>): QueueItem[] {
	const out: QueueItem[] = [];
	for (const card of cards) {
		if (!card.id) continue;
		const suspended = state[card.id]?.st === 'suspended';
		const holes = card.type === 'Cloze' ? clozes(card.front).length : 0;
		for (let i = 0; i < Math.max(1, holes); i++) {
			const key = keyOf(card.id, i);
			const stored = state[key]?.fsrs;
			out.push({ key, ...(holes ? { cloze: i } : {}), card, ...(stored ? { fsrs: fromStored(stored) } : {}), suspended });
		}
	}
	return out;
}

/** The items of a deck and its subdecks (`base` is the Revisit folder); null keeps every deck. The daily cap of new cards stays shared, since it counts the log. */
export function itemsFor(items: QueueItem[], deck: string | null, base: string): QueueItem[] {
	return deck === null ? items : items.filter((it) => inDeck(deckOf(it.card.file ?? '', base), deck));
}

export interface StateCounts {
	new: number;
	learning: number;
	review: number;
}

/** Cards by FSRS state, not by what is due, so the numbers do not grow with a missed day. Suspended cards are left out. */
export function stateCounts(items: QueueItem[]): StateCounts {
	const out = { new: 0, learning: 0, review: 0 };
	for (const it of items) {
		if (it.suspended) continue;
		if (isNew(it.fsrs)) out.new++;
		else if (it.fsrs?.state === State.Review) out.review++;
		else out.learning++;
	}
	return out;
}

/** `5 new · 3 learning · 21 review`, zero parts left out; '' for nothing. A line only breaks between parts. */
export function countsLabel(c: StateCounts): string {
	return (['new', 'learning', 'review'] as const)
		.filter((k) => c[k])
		.map((k) => `${c[k]}\u00a0${k}`)
		.join('\u00a0· ');
}

/** What is asked and what answers it. */
export function faces(item: QueueItem): { front: string; back: string } {
	const { card, cloze } = item;
	if (cloze === undefined) return { front: card.front, back: card.back };
	const hole = clozes(card.front)[cloze] ?? '';
	return { front: hideCloze(card.front, cloze), back: card.back ? `${hole}\n\n${card.back}` : hole };
}

/** Card id of an item key: `lxxxxx` and `lxxxxx-c2` share it. */
export const baseOf = (key: string): string => key.replace(/-.*$/, '');

/** How far ahead of schedule "Ahead of schedule?" may reach. */
const AHEAD_DAYS = 7;

const endOfDay = dayEnd;

/** Round robin over the first topic, keeping the order inside each group. */
export function interleave(items: QueueItem[]): QueueItem[] {
	const groups = new Map<string, QueueItem[]>();
	for (const it of items) {
		const key = it.card.topics[0] ?? '';
		const group = groups.get(key);
		if (group) group.push(it);
		else groups.set(key, [it]);
	}
	const lists = [...groups.values()];
	const out: QueueItem[] = [];
	for (let i = 0; out.length < items.length; i++) for (const l of lists) if (l[i]) out.push(l[i] as QueueItem);
	return out;
}

/** A card in its first short steps (minutes, not days): it waits for its exact time. */
const learning = (c: FsrsCard): boolean => c.state === State.Learning || c.state === State.Relearning;

/** How early a learning step may be asked once nothing else is left (Anki's learn-ahead limit). */
const LEARN_AHEAD_MS = 20 * 60_000;

/** Learning steps due within the learn-ahead limit, soonest first. */
export function learnAhead(items: QueueItem[], now: Date): QueueItem[] {
	const limit = now.getTime() + LEARN_AHEAD_MS;
	const soon = items.filter((it) => !it.suspended && !isNew(it.fsrs) && learning(it.fsrs as FsrsCard) && (it.fsrs as FsrsCard).due.getTime() <= limit);
	return soon.sort((a, b) => (a.fsrs as FsrsCard).due.getTime() - (b.fsrs as FsrsCard).due.getTime());
}

/** Cards that are due (not new): reviews any time today, learning steps only once their minutes are up. */
export function dueReviews(items: QueueItem[], now: Date): QueueItem[] {
	const limit = endOfDay(now).getTime();
	return items.filter((it) => {
		if (it.suspended || isNew(it.fsrs)) return false;
		const c = it.fsrs as FsrsCard;
		return c.due.getTime() <= (learning(c) ? now.getTime() : limit);
	});
}

/** Siblings of one card (other highlights) never meet on the same day: the later ones are left out. Learning steps are not buried. */
export function burySiblings(items: QueueItem[], gradedToday: Set<string>): QueueItem[] {
	const graded = new Map<string, Set<string>>();
	for (const k of gradedToday) graded.set(baseOf(k), (graded.get(baseOf(k)) ?? new Set()).add(k));
	const seen = new Set<string>();
	return items.filter((it) => {
		// a highlight in its learning steps is never buried (as in Anki): it would wait a day it cannot afford
		if (it.fsrs && learning(it.fsrs)) return true;
		const base = baseOf(it.key);
		if (seen.has(base) || [...(graded.get(base) ?? [])].some((k) => k !== it.key)) return false;
		seen.add(base);
		return true;
	});
}

/** Keys graded today, and how many new cards already entered today. */
export function today(log: RevlogEntry[], now: Date): { graded: Set<string>; introduced: number } {
	const graded = new Set<string>();
	let introduced = 0;
	for (const e of log) {
		if (!sameDay(new Date(e.t), now)) continue;
		graded.add(e.id);
		if (e.new) introduced++;
	}
	return { graded, introduced };
}

/**
 * Everything to review today, in order: due reviews (most at risk first), then new
 * cards up to the daily allowance, mixed by topic. The session takes cards from the
 * front until its time is over; what is left simply stays due.
 */
export function buildQueue(items: QueueItem[], o: { now: Date; log: RevlogEntry[]; retrievability: (c: FsrsCard, now: Date) => number }): QueueItem[] {
	const { graded, introduced } = today(o.log, o.now);
	const pool = items.filter((it) => !it.suspended);
	const r = (it: QueueItem) => o.retrievability(it.fsrs as FsrsCard, o.now);
	const due = dueReviews(pool, o.now);
	// learning steps first, soonest first: their retrievability reads ~1 within a day, which would put them last
	const steps = due.filter((it) => learning(it.fsrs as FsrsCard)).sort((a, b) => (a.fsrs as FsrsCard).due.getTime() - (b.fsrs as FsrsCard).due.getTime());
	const reviews = due.filter((it) => !learning(it.fsrs as FsrsCard)).sort((a, b) => r(a) - r(b));
	const allowed = Math.max(0, NEW_PER_DAY - introduced);
	// siblings are buried before the cap, so a cloze with three highlights takes one of the slots, not three
	const kept = burySiblings(steps.concat(interleave(reviews), pool.filter((it) => isNew(it.fsrs))), graded);
	return kept.filter((it) => !isNew(it.fsrs)).concat(interleave(kept.filter((it) => isNew(it.fsrs)).slice(0, allowed)));
}

/** When the next card comes back, for the Done screen: `Next card tomorrow`, `Next card in 3 days`; null when nothing is waiting. */
export function nextCardLabel(items: QueueItem[], now: Date): string | null {
	const live = items.filter((it) => !it.suspended);
	const dues = live.filter((it) => !isNew(it.fsrs)).map((it) => (it.fsrs as FsrsCard).due.getTime());
	// a new card left over waits for tomorrow at the latest: past the daily cap, or held back as a sibling of a card graded today
	const newLeft = live.some((it) => isNew(it.fsrs));
	const end = endOfDay(now).getTime();
	// a learning step (Hard 6m): say when, so it is not mistaken for tomorrow, even past midnight (23:55 + 6m)
	const soon = live.filter((it) => !isNew(it.fsrs) && learning(it.fsrs as FsrsCard)).map((it) => (it.fsrs as FsrsCard).due.getTime()).filter((t) => t > now.getTime() && t - now.getTime() < 86400000);
	if (soon.length) return `Next card in ${formatInterval(Math.min(...soon) - now.getTime())}`;
	const days = new Set(dues.filter((t) => t > end).map((t) => daysBetween(now, new Date(t))));
	// due today but held back (a sibling of a card graded today): it comes tomorrow
	if (newLeft || dues.some((t) => t <= end)) days.add(1);
	if (!days.size) return null;
	const d = Math.min(...days);
	return d <= 1 ? 'Next card tomorrow' : `Next card in ${d} days`;
}

/**
 * Whether a grade at `now` comes before the card's time: a new card past today's allowance, a learning step before its
 * minutes are up, a review before its day. The log keeps it as `extra`, so a review ahead is never mistaken for one due.
 */
export function gradedEarly(card: FsrsCard | undefined, now: Date, log: RevlogEntry[]): boolean {
	if (isNew(card)) return today(log, now).introduced >= NEW_PER_DAY;
	const c = card as FsrsCard;
	return c.due.getTime() > (learning(c) ? now.getTime() : endOfDay(now).getTime());
}

/**
 * What "Keep going" reviews once today's queue is empty, in this order: new cards past
 * the daily allowance, then cards ahead of their day (soonest first). Reviewing ahead
 * is the last resort because an early success barely lengthens the next interval.
 */
export function extraQueue(items: QueueItem[], o: { now: Date; log: RevlogEntry[]; retrievability: (c: FsrsCard, now: Date) => number }): QueueItem[] {
	const today_ = buildQueue(items, o);
	if (today_.length) return today_;
	const { graded } = today(o.log, o.now);
	const pool = items.filter((it) => !it.suspended);
	const fresh = burySiblings(pool.filter((it) => isNew(it.fsrs)), graded);
	if (fresh.length) return interleave(fresh);
	// graded today is checked by item key (a cloze highlight is `id-c2`); only cards due within a week,
	// since an early review of a card weeks away only stretches its interval further
	const week = endOfDay(o.now).getTime() + AHEAD_DAYS * 86400000;
	// a learning step (minutes) is never asked early: it waits for its time
	const ahead = pool.filter((it) => !isNew(it.fsrs) && !learning(it.fsrs as FsrsCard) && !graded.has(it.key) && (it.fsrs as FsrsCard).due.getTime() <= week);
	return burySiblings(ahead.sort((a, b) => (a.fsrs as FsrsCard).due.getTime() - (b.fsrs as FsrsCard).due.getTime()), graded);
}
