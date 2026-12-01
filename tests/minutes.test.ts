import { describe, expect, it } from 'vitest';
import { parseMinutes } from '../src/core/minutes';

describe('parseMinutes', () => {
	it('reads whole minutes from 1 to 180', () => {
		expect(parseMinutes('25')).toBe(25);
		expect(parseMinutes('7.6')).toBe(8);
		expect(parseMinutes('999')).toBe(180);
	});

	it('refuses what is not a length', () => {
		for (const text of ['', ' ', '0', '-5', 'abc']) expect(parseMinutes(text)).toBeNull();
	});
});
