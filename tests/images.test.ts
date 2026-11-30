import { describe, expect, it } from 'vitest';
import { plain } from '../src/core/decks';
import { hasImage } from '../src/core/format';
import { shortText } from '../src/core/history';

describe('picture fronts', () => {
	it('are recognised and never named by their file', () => {
		for (const md of ['![[Pasted image 1.png]]', '![[a/b.JPG|300]]', '![flag](https://x.org/f_(1).png)', '![](<my files/a.webp>)']) {
			expect(hasImage(md)).toBe(true);
			expect(plain(md)).toBe('(image)');
			expect(shortText(md)).toBe('(image)');
		}
		expect(plain('Which flag? ![[br.svg]]')).toBe('Which flag? (image)');
	});
	it('leave links and note embeds alone', () => {
		for (const md of ['[[photo.png]]', '![[Some note]]', 'a [site](https://x.org)']) expect(hasImage(md)).toBe(false);
	});
});
