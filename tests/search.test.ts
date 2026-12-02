import { describe, expect, it } from 'vitest';
import { buildItems } from '../src/core/queue';
import { deckPath, normalize, searchItems } from '../src/core/search';
import { Card } from '../src/core/types';

const card = (id: string, extra: Partial<Card> = {}): Card => ({ id, type: 'Question', front: `q ${id}`, back: `a ${id}`, topics: [], source: '', start: 0, end: 0, file: 'Revisit/Bíblia/Provérbios.md', ...extra });

describe('search', () => {
	it('ignores accents, capitals and extra spaces', () => {
		expect(normalize('  PROVÉRBIOS   três ')).toBe('proverbios tres');
	});
	it('finds a word on the front or on the back', () => {
		const items = buildItems([card('l1', { front: 'Provérbios 3:5', back: 'Confie' }), card('l2', { front: 'x', back: 'sabedoria' }), card('l3')], {});
		expect(searchItems(items, 'proverbios').map((i) => i.key)).toEqual(['l1']);
		expect(searchItems(items, 'SABEDORIA').map((i) => i.key)).toEqual(['l2']);
	});
	it('wants every word, and nothing typed finds nothing', () => {
		const items = buildItems([card('l1', { front: 'um dois' })], {});
		expect(searchItems(items, 'um tres')).toEqual([]);
		expect(searchItems(items, 'dois um')).toHaveLength(1);
		expect(searchItems(items, '   ')).toEqual([]);
	});
	it('finds each highlight of a cloze as its own item', () => {
		const items = buildItems([card('lc', { type: 'Cloze', front: '==Davi== e ==Golias==', back: '' })], {});
		expect(searchItems(items, 'golias').length).toBeGreaterThan(0);
		expect(searchItems(items, 'davi').map((i) => i.key)).toContain('lc');
	});
	it('writes the deck of an item with ›', () => {
		const [item] = buildItems([card('l1')], {});
		expect(deckPath(item!, 'Revisit')).toBe('Bíblia › Provérbios');
	});
});
