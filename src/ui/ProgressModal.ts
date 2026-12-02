import { App, Modal } from 'obsidian';
import { cardLog, height, summarize } from '../core/progress';
import { QueueItem, faces } from '../core/queue';
import { plain } from '../core/decks';
import { dueLabel, isNew, Scheduler, State } from '../core/scheduler';
import { deckPath } from '../core/search';
import { GRADES, RevlogEntry } from '../core/types';

const W = 400;
const H = 170;
const PAD = { l: 34, r: 10, t: 10, b: 22 };
const DAY = 86_400_000;

const fmt = (t: number) => new Date(t).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** How one card is doing: its state, its numbers, and a point on a chart for each grade it got. For looking only. */
export class ProgressModal extends Modal {
	constructor(
		app: App,
		private item: QueueItem,
		private log: RevlogEntry[],
		private scheduler: Scheduler,
		private base: string,
	) {
		super(app);
	}

	onOpen(): void {
		const { item, contentEl } = this;
		const now = new Date();
		this.modalEl.addClass('revisit-progress');
		this.titleEl.setText(plain(faces(item).front) || 'Card');
		const p = summarize(cardLog(this.log, item.key), item.fsrs);
		contentEl.createDiv({ text: deckPath(item, this.base), cls: 'revisit-progress-deck' });
		const fresh = isNew(item.fsrs);
		const state = contentEl.createDiv({ cls: 'revisit-progress-state' });
		state.createSpan({ text: p.state, cls: `revisit-dot ${fresh ? 'is-new' : p.state === 'Review' ? 'is-review' : 'is-learning'}` });
		if (!fresh && item.fsrs) {
			const when = dueLabel(item.fsrs, now);
			state.createSpan({ text: item.fsrs.due <= now ? ' · due now' : when === 'tomorrow' ? ' · returns tomorrow' : ` · returns in ${when}`, cls: 'revisit-muted' });
		}
		if (fresh || !item.fsrs) {
			contentEl.createDiv({ text: 'Not reviewed yet.', cls: 'revisit-muted' });
			return;
		}
		const stats = contentEl.createDiv({ cls: 'revisit-progress-stats' });
		const stat = (label: string, value: string) => {
			const s = stats.createDiv({ cls: 'revisit-progress-stat' });
			s.createEl('small', { text: label });
			s.createDiv({ text: value });
		};
		stat('Reviewed', plural(p.reviews, 'time'));
		stat('Forgotten', plural(p.lapses, 'time'));
		stat('Interval', item.fsrs.state === State.Review ? plural(p.interval, 'day') : '—');
		stat('Recall today', `${Math.round(this.scheduler.retrievability(item.fsrs, now) * 100)}%`);
		if (!p.points.length) return void contentEl.createDiv({ text: 'No grades in the log.', cls: 'revisit-muted' });
		this.chart(contentEl, p.points);
		contentEl.createDiv({ text: 'Last reviews', cls: 'revisit-progress-title' });
		const list = contentEl.createDiv({ cls: 'revisit-progress-log' });
		for (const e of p.last.slice(0, 6)) {
			list.createDiv({ text: fmt(e.t) });
			list.createDiv({ text: GRADES.find((g) => g.grade === e.grade)?.name ?? '', cls: `revisit-pg${e.grade}` });
		}
	}

	onClose(): void {
		this.contentEl.empty();
	}

	/** One dot per grade: when, and how far ahead the grade put the card (a day at the bottom, a year at the top). */
	private chart(parent: HTMLElement, points: { t: number; grade: number; interval: number }[]): void {
		const legend = parent.createDiv({ cls: 'revisit-progress-legend' });
		for (const { grade, name } of GRADES) legend.createSpan({ text: name, cls: `revisit-pg${grade}` });
		const svg = parent.createDiv().createSvg('svg', { attr: { viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img', 'aria-label': 'Interval gained by each review' } });
		const t0 = points[0]?.t ?? 0;
		const span = Math.max(DAY, (points[points.length - 1]?.t ?? 0) - t0);
		const x = (t: number) => PAD.l + ((W - PAD.l - PAD.r) * (t - t0)) / span;
		const y = (days: number) => PAD.t + (H - PAD.t - PAD.b) * (1 - height(days));
		for (const d of [1, 7, 30, 365]) {
			svg.createSvg('line', { attr: { x1: PAD.l, x2: W - PAD.r, y1: y(d), y2: y(d), class: 'revisit-progress-grid' } });
			svg.createSvg('text', { attr: { x: PAD.l - 6, y: y(d) + 4, 'text-anchor': 'end', class: 'revisit-progress-axis' } }).textContent = `${d}d`;
		}
		svg.createSvg('polyline', { attr: { points: points.map((p) => `${x(p.t).toFixed(1)},${y(p.interval).toFixed(1)}`).join(' '), class: 'revisit-progress-line' } });
		for (const p of points) {
			const dot = svg.createSvg('circle', { attr: { cx: x(p.t).toFixed(1), cy: y(p.interval).toFixed(1), r: 5, class: `revisit-progress-dot revisit-pg${p.grade}` } });
			dot.createSvg('title').textContent = `${fmt(p.t)}: ${GRADES.find((g) => g.grade === p.grade)?.name ?? ''}, ${p.interval}d`;
		}
		svg.createSvg('text', { attr: { x: PAD.l, y: H - 6, class: 'revisit-progress-axis' } }).textContent = fmt(t0);
		svg.createSvg('text', { attr: { x: W - PAD.r, y: H - 6, 'text-anchor': 'end', class: 'revisit-progress-axis' } }).textContent = fmt(t0 + span);
	}
}
