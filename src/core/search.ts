import { deckOf, plain } from './decks';
import { faces, QueueItem } from './queue';

/** Text for comparing: no accents, no capitals, one space between words. */
export function normalize(text: string): string {
	return text
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/\s+/g, ' ')
		.trim();
}

/** The items whose front or back holds every word typed, in the order given; nothing typed finds nothing. */
export function searchItems(items: QueueItem[], query: string): QueueItem[] {
	const words = normalize(query).split(' ').filter(Boolean);
	if (!words.length) return [];
	return items.filter((it) => {
		const { front, back } = faces(it);
		const hay = normalize(plain(front) + ' ' + plain(back));
		return words.every((w) => hay.includes(w));
	});
}

/** The deck of an item as written above a card: `Bíblia › Provérbios`. */
export function deckPath(item: QueueItem, base: string): string {
	return deckOf(item.card.file ?? '', base).split('/').join(' › ');
}
