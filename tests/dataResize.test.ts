import { describe, expect, it, vi } from 'vitest';
import { chartDays, DataView } from '../src/ui/DataView';

describe('data screen on resize', () => {
	it('draws a month on a wide pane and two weeks on a narrow one', () => {
		expect(chartDays(699)).toBe(14);
		expect(chartDays(700)).toBe(30);
	});

	it('draws again only when the pane crosses the width that changes the days', () => {
		const view = new DataView({ items: () => [], log: () => [], base: 'Revisit', openProgress: () => {}, back: () => {} });
		const inner = view as unknown as { days: number; render: () => void };
		const render = vi.spyOn(inner, 'render').mockImplementation(() => {});
		view.resize(900);
		// not drawn yet: nothing to redo
		expect(render).not.toHaveBeenCalled();
		inner.days = 14;
		view.resize(500);
		expect(render).not.toHaveBeenCalled();
		view.resize(900);
		expect(render).toHaveBeenCalledTimes(1);
	});
});
