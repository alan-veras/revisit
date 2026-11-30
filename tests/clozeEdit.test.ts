import { describe, expect, it, vi } from 'vitest';
import { buildItems, faces, remapClozes } from '../src/core/queue';
import { freshCard, State, toStored } from '../src/core/scheduler';
import type { Card, CardState } from '../src/core/types';
import { mergeStates } from '../src/store/data';
import { serializeCard } from '../src/core/format';

const files = vi.hoisted(() => new Map<string, string>());
vi.mock('obsidian', () => ({
	normalizePath: (p: string) => p,
	Notice: class {},
	TFile: class {
		constructor(readonly path = '') {}
	},
	Vault: { recurseChildren: () => undefined },
}));

const { TFile } = await import('obsidian');
const { Store } = await import('../src/store/store');

const now = new Date(2026, 10, 30, 12, 0);
const ID = 'ldddd1';
const reviewed = (stability: number, last: string): CardState => ({
	st: 'active',
	fsrs: toStored({ ...freshCard(now), state: State.Review, stability, difficulty: 5, reps: 4, scheduled_days: stability, last_review: new Date(last), due: new Date(2026, 11, 20) }),
});
const cloze = (front: string): Card => ({ id: ID, type: 'Cloze', front, back: '', topics: [], source: '', file: 'R/Geo.md', start: 0, end: 0 });
/** what each highlight asks, with its stability (null: new) */
const asked = (front: string, state: Record<string, CardState>) =>
	buildItems([cloze(front)], state).map((it) => [faces(it).back, it.fsrs?.stability ?? null]);
const apply = (state: Record<string, CardState>, changes: Record<string, CardState>) => ({ ...state, ...changes });

describe('editing the highlights of a cloze', () => {
	it('keeps each schedule with its highlight when one is added in front', () => {
		const state = { [ID]: reviewed(30, '2026-11-20T12:00:00Z') };
		const changes = remapClozes(ID, 'Paris is the capital of ==France==', '==Paris== is the capital of ==France==', state, now);
		expect(asked('==Paris== is the capital of ==France==', apply(state, changes))).toEqual([['Paris', null], ['France', 30]]);
	});

	it('keeps them when one is removed from the middle, and a gone one never passes its schedule on', () => {
		const state = { [ID]: reviewed(10, '2026-11-20T12:00:00Z'), [`${ID}-c2`]: reviewed(20, '2026-11-21T12:00:00Z'), [`${ID}-c3`]: reviewed(30, '2026-11-22T12:00:00Z') };
		const changes = remapClozes(ID, '==a== ==b== ==c==', '==a== ==c==', state, now);
		const after = apply(state, changes);
		expect(asked('==a== ==c==', after)).toEqual([['a', 10], ['c', 30]]);
		// a highlight added later at the third place starts new
		expect(asked('==a== ==c== ==d==', after)).toEqual([['a', 10], ['c', 30], ['d', null]]);
	});

	it('changes nothing when the highlights stay as they were', () => {
		const state = { [ID]: reviewed(10, '2026-11-20T12:00:00Z'), [`${ID}-c2`]: reviewed(20, '2026-11-21T12:00:00Z') };
		expect(remapClozes(ID, 'The ==a== and ==b==', 'Now ==a== then ==b==', state, now)).toEqual({});
	});

	it('keeps a suspended card suspended', () => {
		const state: Record<string, CardState> = { [ID]: { ...reviewed(30, '2026-11-20T12:00:00Z'), st: 'suspended' } };
		const after = apply(state, remapClozes(ID, '==France==', '==Paris== ==France==', state, now));
		expect(buildItems([cloze('==Paris== ==France==')], after).every((it) => it.suspended)).toBe(true);
	});

	it('wins over the old places still kept by other devices, until a later grade', () => {
		// b was graded after a: by last review alone, the old places would come back on merge
		const old = { [ID]: reviewed(10, '2026-11-25T12:00:00Z'), [`${ID}-c2`]: reviewed(20, '2026-11-21T12:00:00Z') };
		const edited = remapClozes(ID, '==a== ==b==', '==b== ==a==', old, now);
		const merged = mergeStates([old, edited]);
		expect(asked('==b== ==a==', merged)).toEqual([['b', 20], ['a', 10]]);
		expect(mergeStates([edited, old])).toEqual(merged);
		const added = remapClozes(ID, '==France==', '==Paris== ==France==', { [ID]: reviewed(30, '2026-11-20T12:00:00Z') }, now);
		expect(asked('==Paris== ==France==', mergeStates([{ [ID]: reviewed(30, '2026-11-20T12:00:00Z') }, added]))).toEqual([['Paris', null], ['France', 30]]);
		// a grade after the edit wins again
		const later = { [ID]: reviewed(2, '2026-12-01T12:00:00Z') };
		expect(asked('==Paris== ==France==', mergeStates([added, later]))).toEqual([['Paris', 2], ['France', 30]]);
	});

	it('is done by the store when a cloze is edited', async () => {
		const card = cloze('Paris is the capital of ==France==');
		files.set('R/Geo.md', serializeCard(card));
		const file = new (TFile as unknown as new (p: string) => object)('R/Geo.md');
		const app = {
			vault: {
				getAbstractFileByPath: (p: string) => (p === 'R/Geo.md' ? file : null),
				process: (_: unknown, fn: (t: string) => string) => Promise.resolve(void files.set('R/Geo.md', fn(files.get('R/Geo.md') ?? ''))),
				adapter: { exists: () => Promise.resolve(false), write: (p: string, t: string) => Promise.resolve(void files.set(p, t)) },
				createFolder: () => Promise.resolve(),
			},
			loadLocalStorage: () => 'aaaaaa',
			saveLocalStorage: () => undefined,
		};
		const store = new Store(app as never, () => 'R');
		store.state = { [ID]: reviewed(30, '2026-11-20T12:00:00Z') };
		store.loadCards = () => Promise.resolve();
		await store.updateCard(card, { ...card, front: '==Paris== is the capital of ==France==' });
		expect(asked('==Paris== is the capital of ==France==', store.state)).toEqual([['Paris', null], ['France', 30]]);
		const saved = JSON.parse(files.get('R/devices/aaaaaa/state.json') ?? '{}') as Record<string, CardState>;
		expect(asked('==Paris== is the capital of ==France==', mergeStates([{ [ID]: reviewed(30, '2026-11-20T12:00:00Z') }, saved]))).toEqual([['Paris', null], ['France', 30]]);
	});
});
