import { SMALL_SAMPLE, TARGET_RETENTION, byType, hardest, load, studyDays } from '../core/stats';
import { belowTarget, cardsByType, frontText, loadWarning, logStart, percent, plural, reasonText, sampleText, seconds, SMALL_TEXT, studyTrendText, trendText } from '../core/dataText';
import type { QueueItem } from '../core/queue';
import type { RevlogEntry } from '../core/types';

export type DataTab = 'types' | 'cards' | 'load' | 'time';
const TABS: { id: DataTab; label: string }[] = [
	{ id: 'types', label: 'Types' },
	{ id: 'cards', label: 'Cards' },
	{ id: 'load', label: 'Load' },
	{ id: 'time', label: 'Time' },
];
/** a wide screen shows a month, a narrow one two weeks */
const WIDE = 700;
/** Days drawn by the Load and Time charts at this width. */
export const chartDays = (width: number): number => (width >= WIDE ? 30 : 14);

export interface DataSource {
	items(): QueueItem[];
	log(): RevlogEntry[];
	base: string;
	/** the deck and its subdecks, or undefined for every deck */
	deck?: string;
	openProgress(item: QueueItem): void;
	back(): void;
}

/** The data screen: where reviews go wrong, what is coming, how much time it takes. Four tabs in one root, for looking only. */
export class DataView {
	private tab: DataTab = 'types';
	/** the card type the Cards tab is filtered to; '' lists every type */
	private type = '';
	private body!: HTMLElement;
	private tabs: HTMLElement[] = [];
	/** days the charts were drawn with; 0 before the first draw */
	private days = 0;

	constructor(private src: DataSource) {}

	draw(root: HTMLElement): void {
		const col = root.createDiv({ cls: 'revisit-col revisit-data' });
		const head = col.createDiv({ cls: 'revisit-data-head' });
		head.createEl('button', { text: ['←', 'Manage'].join(' '), cls: 'revisit-quiet revisit-data-back' }).onclick = () => this.src.back();
		const title = head.createDiv({ cls: 'revisit-data-title' });
		title.createEl('h2', { text: "Where it's hard", cls: 'revisit-serif' });
		if (this.src.deck) title.createDiv({ text: this.src.deck, cls: 'revisit-muted' });
		const nav = col.createDiv({ cls: 'revisit-data-tabs', attr: { role: 'tablist' } });
		this.tabs = TABS.map((t) => {
			const b = nav.createEl('button', { text: t.label, attr: { role: 'tab' } });
			b.onclick = () => this.go(t.id);
			return b;
		});
		this.body = col.createDiv({ cls: 'revisit-data-body' });
		this.render(root);
	}

	/** The pane changed width: the screen is drawn again only when the charts would show another number of days. */
	resize(width: number): void {
		if (!this.days || chartDays(width) === this.days) return;
		this.render(this.body);
	}

	private go(tab: DataTab, type = ''): void {
		this.tab = tab;
		this.type = type;
		this.render(this.body);
	}

	private render(from: HTMLElement): void {
		this.tabs.forEach((b, i) => {
			const on = TABS[i]?.id === this.tab;
			b.toggleClass('is-active', on);
			b.setAttr('aria-selected', String(on));
		});
		this.body.empty();
		this.days = chartDays((from.closest('.revisit') ?? from).clientWidth);
		const o = { now: new Date(), deck: this.src.deck, items: this.src.items(), base: this.src.base };
		const log = this.src.log();
		if (this.tab === 'types') this.drawTypes(log, o);
		else if (this.tab === 'cards') this.drawCards(log, o);
		else if (this.tab === 'load') this.drawLoad(o, this.days);
		else this.drawTime(log, o, this.days);
	}

	// ---- Types ----

	private drawTypes(log: RevlogEntry[], o: Opts): void {
		const b = this.body;
		b.createDiv({ text: `Right answers on mature cards, last 30 days, against the ${percent(TARGET_RETENTION)} target (the mark). Tap a type to see its cards.`, cls: 'revisit-muted' });
		const rows = byType(log, o);
		if (!rows.length) b.createDiv({ text: 'No reviews in the last 30 days.', cls: 'revisit-data-card' });
		const cards = cardsByType(log, o);
		for (const s of rows) {
			const row = b.createEl('button', { cls: 'revisit-data-card revisit-data-type' });
			const top = row.createDiv({ cls: 'revisit-data-line' });
			top.createEl('b', { text: s.type });
			const cardsN = cards.get(s.type) ?? 0;
			top.createSpan({ text: s.small || s.retention === null ? `${plural(s.n, 'review')} · ${plural(cardsN, 'card')}` : percent(s.retention), cls: s.small ? 'revisit-muted' : '' });
			let foot: HTMLElement;
			if (s.small) {
				row.createDiv({ cls: 'revisit-data-track' });
				row.createDiv({ text: SMALL_TEXT, cls: 'revisit-muted' });
				foot = row.createDiv({ cls: 'revisit-data-line revisit-muted' });
				foot.createSpan({ text: `Again ${Math.round(s.again * s.n)} of ${s.n} · ${trendText(s.trend)}` });
			} else {
				const track = row.createDiv({ cls: 'revisit-data-track' });
				if (s.retention !== null) track.createDiv({ cls: 'revisit-data-fill' + (belowTarget(s.retention) ? ' is-low' : '') }).style.width = `${Math.round(s.retention * 100)}%`;
				track.createDiv({ cls: 'revisit-data-mark' }).style.left = `${TARGET_RETENTION * 100}%`;
				row.createDiv({ text: sampleText(s.matureN, s.n, cardsN, s.retention), cls: 'revisit-muted' });
				foot = row.createDiv({ cls: 'revisit-data-line revisit-muted' });
				const note = foot.createSpan();
				if (belowTarget(s.retention)) note.createSpan({ text: 'Below target', cls: 'revisit-data-warn' }).after(' · ');
				note.appendText(`median ${seconds(s.seconds)} · ${trendText(s.trend)}`);
			}
			foot.createSpan({ text: 'Cards ›' });
			row.onclick = () => this.go('cards', s.type);
		}
		b.createDiv({ text: 'Mature: the card had left learning. Sorted worst first; small samples last.', cls: 'revisit-muted revisit-data-note' });
	}

	// ---- Cards ----

	private drawCards(log: RevlogEntry[], o: Opts): void {
		const b = this.body;
		const byTypeAll = byType(log, { ...o, sinceDays: 'all' });
		// a type of the log (Types lists it) has its chip even with no card of it left
		const types = [...new Set([...this.src.items().map((it) => it.card.type), ...byTypeAll.map((s) => s.type)])].sort();
		const chips = b.createDiv({ cls: 'revisit-data-chips' });
		for (const name of ['', ...types]) {
			const chip = chips.createEl('button', { text: name || 'All', cls: name === this.type ? 'is-active' : '' });
			chip.onclick = () => this.go('cards', name);
		}
		b.createDiv({ text: "Listed at 3+ lapses, or 3x its type's median time. Tap one for its Progress; edit or split it from the card's ⋯.", cls: 'revisit-muted' });
		const typeSeconds = new Map(byTypeAll.map((s) => [s.type, s.seconds]));
		const found = hardest(this.src.items(), log, { ...o, type: this.type || undefined });
		if (!found.length) {
			const empty = b.createDiv({ cls: 'revisit-data-card' });
			empty.createEl('b', { text: `No ${this.type ? `${this.type} ` : ''}card is failing` });
			const reviews = log.length ? byTypeAll.filter((s) => !this.type || s.type === this.type).reduce((a, s) => a + s.n, 0) : 0;
			if (reviews < SMALL_SAMPLE) empty.createSpan({ text: `Only ${plural(reviews, 'review')} so far, so this can still change.`, cls: 'revisit-muted' });
			return;
		}
		const list = b.createDiv({ cls: 'revisit-data-list' });
		const cap = list.createDiv({ cls: 'revisit-data-row revisit-data-cap' });
		for (const label of ['Card', 'Type', 'Deck', 'Lapses', 'Median', 'Why it is listed']) cap.createSpan({ text: label });
		const byKey = new Map(this.src.items().map((it) => [it.key, it]));
		for (const c of found) {
			const item = byKey.get(c.key);
			const row = list.createEl('button', { cls: 'revisit-data-card revisit-data-row' });
			row.createSpan({ text: frontText(c.front), cls: 'revisit-data-front' });
			row.createSpan({ text: c.type, cls: 'revisit-muted revisit-data-type-col' });
			row.createSpan({ text: c.deck, cls: 'revisit-muted revisit-data-deck-col' });
			row.createSpan({ text: String(c.lapses), cls: 'revisit-data-num' });
			row.createSpan({ text: seconds(c.seconds), cls: 'revisit-data-num' });
			row.createSpan({ text: reasonText(c, typeSeconds.get(c.type) ?? null), cls: 'revisit-data-why' });
			row.createSpan({ text: `${c.type} · ${c.deck}`, cls: 'revisit-muted revisit-data-meta' });
			if (item) row.onclick = () => this.src.openProgress(item);
		}
	}

	// ---- Load ----

	private drawLoad(o: Opts, days: number): void {
		const b = this.body;
		const l = load(this.src.items(), o.now, days, undefined, o.deck, o.base);
		const stats = b.createDiv({ cls: 'revisit-data-stats' });
		this.stat(stats, 'Overdue now', String(l.overdue));
		this.stat(stats, `Next ${days} days`, String(l.total));
		const warn = loadWarning(l);
		if (warn) {
			const card = b.createDiv({ cls: 'revisit-data-card' });
			card.createEl('b', { text: warn.title });
			card.createSpan({ text: warn.detail, cls: 'revisit-muted' });
		}
		const card = b.createDiv({ cls: 'revisit-data-card' });
		const head = card.createDiv({ cls: 'revisit-data-line revisit-muted' });
		head.createSpan({ text: `Reviews due per day${days > 14 ? `, next ${days} days` : ''}` });
		if (l.limit > 0) head.createSpan({ text: `- - limit ${l.limit}` });
		const top = Math.max(l.limit, ...l.days.map((d) => d.count), 1);
		const plot = this.plot(card, l.days.map((d, i) => ({ value: d.count, date: d.date, cls: d.over ? 'is-over' : i === 0 ? 'is-today' : '' })), top);
		if (l.limit > 0) plot.createDiv({ cls: 'revisit-data-limit' }).style.bottom = `${(l.limit / top) * 100}%`;
		const key = card.createDiv({ cls: 'revisit-muted revisit-data-key' });
		key.createSpan({ text: 'today, with overdue', cls: 'is-today' });
		key.createSpan({ text: 'over the limit', cls: 'is-over' });
		b.createDiv({ text: 'The forecast counts each active card by its due date.', cls: 'revisit-muted revisit-data-note' });
	}

	// ---- Time ----

	private drawTime(log: RevlogEntry[], o: Opts, days: number): void {
		const b = this.body;
		b.createDiv({ text: 'Time spent reviewing and days missed, so a slip shows before the pile grows.', cls: 'revisit-muted' });
		const scope = { deck: o.deck, items: o.items, base: o.base };
		const s = studyDays(log, o.now, days, scope);
		const stats = b.createDiv({ cls: 'revisit-data-stats' });
		this.stat(stats, `Days studied, last ${days}`, String(s.studied));
		this.stat(stats, 'Median a day', s.median === null ? '—' : `${Math.round(s.median)} min`);
		const card = b.createDiv({ cls: 'revisit-data-card' });
		card.createSpan({ text: `Minutes per day${days > 14 ? `, last ${days} days` : ''}`, cls: 'revisit-muted' });
		if (!s.studied) card.createDiv({ text: 'No review in this period.' });
		else this.plot(card, s.days.map((d) => ({ value: Math.round(d.minutes), date: d.date, cls: d.minutes > 0 ? '' : 'is-none' })), Math.max(...s.days.map((d) => d.minutes), 1));
		card.createSpan({ text: 'Grey line: a day with no reviews.', cls: 'revisit-muted' });
		const month = studyDays(log, o.now, 30, scope);
		const t = studyTrendText(month, logStart(log, scope));
		const trend = b.createDiv({ cls: 'revisit-data-card' });
		trend.createEl('b', { text: t.title });
		trend.createSpan({ text: t.detail, cls: 'revisit-muted' });
		b.createDiv({ text: 'Minutes add up the seconds of each review per day, as the day starts for the app; a review counts 2 minutes at most.', cls: 'revisit-muted revisit-data-note' });
	}

	// ---- shared ----

	private stat(parent: HTMLElement, label: string, value: string): void {
		const s = parent.createDiv({ cls: 'revisit-data-card' });
		s.createSpan({ text: label, cls: 'revisit-muted' });
		s.createEl('b', { text: value });
	}

	/** Bars with their number above and a weekday initial under; heights are shares of `top`. Returns the plot, for a line over it. */
	private plot(parent: HTMLElement, bars: { value: number; date: Date; cls: string }[], top: number): HTMLElement {
		const wrap = parent.createDiv({ cls: 'revisit-data-chart' });
		const plot = wrap.createDiv({ cls: 'revisit-data-plot' });
		const names = wrap.createDiv({ cls: 'revisit-data-days' });
		for (const bar of bars) {
			const col = plot.createDiv({ cls: `revisit-data-col ${bar.cls}` });
			const h = (bar.value / top) * 100;
			col.createDiv({ cls: 'revisit-data-bar' }).style.height = bar.value ? `${h}%` : '';
			col.createSpan({ text: String(bar.value), cls: 'revisit-data-count' }).style.bottom = `${h}%`;
			names.createSpan({ text: bar.date.toLocaleDateString('en-GB', { weekday: 'narrow' }), cls: bar.cls });
		}
		return plot;
	}
}

type Opts = { now: Date; deck: string | undefined; items: QueueItem[]; base: string };
