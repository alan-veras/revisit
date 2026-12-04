import { describe, expect, it } from 'vitest';
import { isNumpadZero } from '../src/core/keys';

describe('isNumpadZero', () => {
	it('is the keypad 0 with Num Lock on or off', () => {
		expect(isNumpadZero({ code: 'Numpad0', key: '0' })).toBe(true);
		expect(isNumpadZero({ code: 'Numpad0', key: 'Insert' })).toBe(true);
	});

	it('is not the 0 of the top row nor the Insert key', () => {
		expect(isNumpadZero({ code: 'Digit0', key: '0' })).toBe(false);
		expect(isNumpadZero({ code: 'Insert', key: 'Insert' })).toBe(false);
	});
});
