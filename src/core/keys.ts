/** The 0 of the numeric keypad, with Num Lock on (`0`) or off (`Insert`); the 0 of the top row is not it. */
export function isNumpadZero(e: { code: string; key: string }): boolean {
	return e.code === 'Numpad0' && (e.key === '0' || e.key === 'Insert');
}
