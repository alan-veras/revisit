import { describe, expect, it, vi } from 'vitest';

vi.mock('obsidian', () => ({
	Plugin: class {},
	ItemView: class {},
	Modal: class {},
	SuggestModal: class {},
	FuzzySuggestModal: class {},
	PluginSettingTab: class {},
	Setting: class {},
	Menu: class {},
	Notice: class {},
	Component: class {},
	Scope: class {},
	MarkdownRenderer: {},
	MarkdownView: class {},
	Platform: { isMobile: false, isMacOS: false },
	TFile: class {},
	TFolder: class {},
	TAbstractFile: class {},
	Vault: {},
	debounce: (f: unknown) => f,
	moment: () => ({ format: () => '' }),
	normalizePath: (p: string) => p,
	setIcon: () => undefined,
}));

const { default: RevisitPlugin } = await import('../src/main');

describe('the status bar count', () => {
	it('follows the clock (midnight, a learning step falling due), not only events', () => {
		const ticks: [() => void, number][] = [];
		vi.stubGlobal('window', { setInterval: (f: () => void, ms: number) => ticks.push([f, ms]) });
		const intervals: number[] = [];
		const plugin = Object.assign(Object.create(RevisitPlugin.prototype as object) as object, { registerInterval: (id: number) => intervals.push(id) }) as unknown as { onload: () => Promise<void>; updateStatus: () => void; watchClock: () => void };
		const update = vi.fn();
		plugin.updateStatus = update;
		plugin.watchClock();
		expect(intervals).toHaveLength(1);
		expect(ticks[0]?.[1]).toBe(60_000);
		ticks[0]?.[0]();
		expect(update).toHaveBeenCalledOnce();
		vi.unstubAllGlobals();
	});
});
