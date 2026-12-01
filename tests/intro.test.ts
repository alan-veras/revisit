import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { introFor } from '../src/core/intro';
import { agentInstructions, RELEASE_NOTES } from '../src/notes';
import { clozes, parseCardFile } from '../src/core/format';

const base = { version: '1.7.0', seen: null, hadData: false, hasCards: false, hasNotes: true };

describe('release notes', () => {
	it('exist for the version in manifest.json: a release cannot be cut without them', () => {
		const { version } = JSON.parse(readFileSync('manifest.json', 'utf8')) as { version: string };
		expect(RELEASE_NOTES[version]?.trim()).toBeTruthy();
	});

	it('are shown once per version, only after an update', () => {
		// a 1.6 user: settings or cards, but nothing seen yet
		expect(introFor({ ...base, hadData: true })).toBe('notes');
		expect(introFor({ ...base, hasCards: true })).toBe('notes');
		expect(introFor({ ...base, seen: '1.6.3' })).toBe('notes');
		expect(introFor({ ...base, seen: '1.7.0' })).toBe('none');
		expect(introFor({ ...base, seen: '1.6.3', hasNotes: false })).toBe('none');
	});
});

describe('the welcome', () => {
	it('is for a fresh install only, never with the release notes', () => {
		expect(introFor(base)).toBe('welcome');
		// cards synced from another device: not fresh
		expect(introFor({ ...base, hasCards: true })).not.toBe('welcome');
		expect(introFor({ ...base, seen: '1.7.0' })).toBe('none');
	});

	it('copies instructions whose sample cards Revisit reads, the cloze included', () => {
		const text = agentInstructions('Revisit');
		expect(text).toContain('`Revisit/`');
		expect(text).not.toMatch(/\bCLI\b/);
		const sample = text.slice(text.indexOf('Front:'), text.indexOf('\n\nRules:'));
		const cards = parseCardFile(sample);
		expect(cards.map((c) => c.type)).toEqual(['Question', 'Cloze']);
		expect(cards[0]?.source).toBe('[[Cell biology]]');
		expect(clozes(cards[1]?.front ?? '')).toEqual(['mitochondrion']);
	});
});
