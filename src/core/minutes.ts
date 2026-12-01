const MAX_MINUTES = 180;

/** A typed length: whole minutes from 1 to 180; null when it is not one. */
export function parseMinutes(text: string): number | null {
	const n = Math.round(Number(text));
	return n >= 1 ? Math.min(MAX_MINUTES, n) : null;
}
