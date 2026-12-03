import { describe, expect, it } from 'vitest';
import { parseLogLines } from '../src/store/data';

describe('deck in a log line', () => {
	it('is read when present and absent in older lines', () => {
		const text = [
			JSON.stringify({ id: 'a', t: '2026-12-01T10:00:00.000Z', grade: 3, seconds: 4, type: 'Question', new: false, extra: false, deck: 'AWS/EC2' }),
			JSON.stringify({ id: 'b', t: '2026-12-01T10:01:00.000Z', grade: 3, seconds: 4, type: 'Question', new: false, extra: false }),
		].join('\n');
		const { entries, bad } = parseLogLines(text);
		expect(bad).toBe(0);
		expect(entries[0]?.deck).toBe('AWS/EC2');
		expect(entries[1]).not.toHaveProperty('deck');
	});

	it('survives a round trip through JSON', () => {
		const line = { id: 'a', t: '2026-12-01T10:00:00.000Z', grade: 3, seconds: 4, type: 'Cloze', new: true, extra: false, deck: 'Bible/John' };
		expect(parseLogLines(JSON.stringify(line)).entries[0]).toEqual(line);
	});

	it('reads the type names of the first versions in English', () => {
		const text = ['Pergunta', 'Questão', 'Lacuna', 'Referência'].map((tipo, i) => JSON.stringify({ id: `c${i}`, t: '2026-11-02T10:31:31.889Z', nota: 3, segundos: 4, tipo, novo: false, extra: false })).join('\n');
		expect(parseLogLines(text).entries.map((x) => x.type)).toEqual(['Question', 'Question', 'Cloze', 'Reference']);
	});
});
