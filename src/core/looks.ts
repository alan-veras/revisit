import { inDeck } from './decks';

/** The background of a deck's tile: a colour or a picture (a vault path). */
export type Look = { color: string; image?: never } | { image: string; color?: never };
/** deck path → look; a subdeck takes nothing from its parent */
export type Looks = Map<string, Look>;

/** the file of the looks, inside the cards folder (not markdown: never read as cards) */
export const LOOKS_FILE = 'decks.json';
/** pictures copied from a device, inside the cards folder; hidden, so never a deck */
export const COVERS_DIR = '.covers';
export const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'avif'];

export const COLORS: [string, string][] = [
	['Red', '#e5646e'],
	['Orange', '#ee9447'],
	['Yellow', '#e0bb3c'],
	['Green', '#4caf6e'],
	['Teal', '#35aaa6'],
	['Blue', '#4a8fe0'],
	['Purple', '#8f72d8'],
	['Pink', '#d969a6'],
];

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** The whole file, entries this version does not understand included; throws when it is not a map. */
export function parseEntries(text: string): Map<string, unknown> {
	if (!text.trim()) return new Map();
	const data: unknown = JSON.parse(text);
	if (!isObject(data)) throw new Error('not a map of decks');
	return new Map(Object.entries(data));
}

/** The entries that can be drawn. */
export function looksOf(entries: Map<string, unknown>): Looks {
	const looks: Looks = new Map();
	for (const [deck, v] of entries) {
		if (!isObject(v)) continue;
		if (typeof v.image === 'string' && v.image) looks.set(deck, { image: v.image });
		else if (typeof v.color === 'string' && /^#[0-9a-f]{6}$/i.test(v.color)) looks.set(deck, { color: v.color });
	}
	return looks;
}

/** One deck per line, in name order, so two devices write the same file. */
export function serializeEntries(entries: Map<string, unknown>): string {
	const lines = [...entries.keys()].sort().map((deck) => `\t${JSON.stringify(deck)}: ${JSON.stringify(entries.get(deck))}`);
	return lines.length ? `{\n${lines.join(',\n')}\n}\n` : '{}\n';
}

/** `null` takes the look away. */
export function setEntry(entries: Map<string, unknown>, deck: string, look: Look | null): Map<string, unknown> {
	const next = new Map(entries);
	if (look) next.set(deck, look);
	else next.delete(deck);
	return next;
}

/** The deck and its subdecks gone. */
export function removeEntries(entries: Map<string, unknown>, deck: string): Map<string, unknown> {
	return new Map([...entries].filter(([d]) => !inDeck(d, deck)));
}

/** A deck renamed or moved takes its look and its subdecks'; what was left under the new name goes. */
export function moveEntries(entries: Map<string, unknown>, from: string, to: string): Map<string, unknown> {
	const next = removeEntries(removeEntries(entries, from), to);
	for (const [deck, look] of entries) if (inDeck(deck, from)) next.set(to + deck.slice(from.length), look);
	return next;
}

/** A file name for a copied picture, safe on every device and not among `taken` (whatever the case). */
export function coverName(name: string, mime: string, taken: string[]): string {
	const safe = name.replace(/[\\/:*?"<>|#^[\]]/g, '-').trim().replace(/^\.+/, '');
	const dot = safe.lastIndexOf('.');
	const known = dot > 0 && IMAGE_EXTENSIONS.includes(safe.slice(dot + 1).toLowerCase());
	const stem = (known ? safe.slice(0, dot) : safe) || 'cover';
	const fromMime = mime.replace(/^image\//, '').replace(/\+.*$/, '');
	const ext = known ? safe.slice(dot + 1) : IMAGE_EXTENSIONS.includes(fromMime) ? fromMime : 'jpg';
	const used = new Set(taken.map((t) => t.toLowerCase()));
	let out = `${stem}.${ext}`;
	for (let i = 2; used.has(out.toLowerCase()); i++) out = `${stem}-${i}.${ext}`;
	return out;
}
