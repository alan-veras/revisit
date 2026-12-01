import { debounce, MarkdownView, moment, normalizePath, Notice, Plugin, TAbstractFile, TFile, TFolder, WorkspaceLeaf } from 'obsidian';
import { buildItems, buildQueue } from './core/queue';
import { Scheduler } from './core/scheduler';
import type { Card } from './core/types';
import { deckFor, sourceLink } from './core/format';
import { Store } from './store/store';
import { isConflictPath } from './store/data';
import { IMAGE_EXTENSIONS, LOOKS_FILE } from './core/looks';
import { historyFolder } from './core/history';
import { HistoryResult, writeHistory } from './store/history';
import { DEFAULT_SETTINGS, RevisitSettings, RevisitSettingTab } from './settings';
import { CreateModal, Draft } from './ui/CreateModal';
import { ReviewView, VIEW_TYPE_REVIEW } from './ui/ReviewView';
import { registerIcons } from './ui/icons';
import { ReleaseNotesModal, WelcomeModal } from './ui/IntroModals';
import { agentInstructions, RELEASE_NOTES } from './notes';
import { introFor } from './core/intro';

/** the version whose notes or welcome this device has seen */
const SEEN_KEY = 'revisit-seen-version';

export default class RevisitPlugin extends Plugin {
	settings: RevisitSettings = { ...DEFAULT_SETTINGS };
	store!: Store;
	scheduler!: Scheduler;
	/** data.json as read, so keys of older versions survive a save */
	private rawData: Record<string, unknown> = {};
	private statusEl: HTMLElement | null = null;
	/** history writes run one at a time */
	private writing: Promise<unknown> = Promise.resolve();

	async onload(): Promise<void> {
		this.rawData = ((await this.loadData()) as Record<string, unknown> | null) ?? {};
		const folder = typeof this.rawData.folder === 'string' && this.rawData.folder ? this.rawData.folder : DEFAULT_SETTINGS.folder;
		const retention = Number(this.rawData.retention);
		const text = (key: string, fallback: string) => (typeof this.rawData[key] === 'string' ? this.rawData[key] : fallback);
		this.settings = {
			folder,
			retention: retention >= 0.7 && retention <= 0.95 ? retention : DEFAULT_SETTINGS.retention,
			historyFolder: text('historyFolder', DEFAULT_SETTINGS.historyFolder),
			dailyPath: text('dailyPath', DEFAULT_SETTINGS.dailyPath),
			dailyHeading: text('dailyHeading', DEFAULT_SETTINGS.dailyHeading),
		};
		this.scheduler = new Scheduler(this.settings.retention);
		this.store = new Store(
			this.app,
			() => this.settings.folder,
			() => historyFolder(this.settings.historyFolder, DEFAULT_SETTINGS.historyFolder),
		);

		registerIcons();
		this.registerView(VIEW_TYPE_REVIEW, (leaf: WorkspaceLeaf) => new ReviewView(leaf, this));
		this.addSettingTab(new RevisitSettingTab(this.app, this));
		this.addRibbonIcon('revisit-icon', 'Time to Revisit', () => void this.openReview());
		this.addRibbonIcon('revisit-icon-decks', 'Manage decks', () => void this.openDecks());
		this.statusEl = this.addStatusBarItem();
		this.statusEl.addClass('mod-clickable');
		this.statusEl.onclick = () => void this.openReview();
		this.watchClock();

		this.addCommand({ id: 'review', name: 'Review', icon: 'revisit-icon-review', callback: () => void this.openReview() });
		this.addCommand({ id: 'new-card', name: 'New card', callback: () => void this.createFromEditor() });
		// the id stays `decks`, so hotkeys set before the rename keep working
		this.addCommand({ id: 'decks', name: 'Manage decks', icon: 'revisit-icon-decks', callback: () => void this.openDecks() });
		this.addCommand({ id: 'release-notes', name: 'Release notes', callback: () => this.showNotes() });
		this.addCommand({
			id: 'rebuild-history',
			name: 'Rebuild history',
			callback: () =>
				void this.writeHistory().then((r) => {
					const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
					if (r) new Notice(`Time to Revisit: history rebuilt, ${count(r.days, 'day')} and ${count(r.dailies, 'daily note')}.`);
				}),
		});
		this.registerEvent(
			this.app.workspace.on('editor-menu', (menu, editor) => {
				const title = editor.getSelection() ? 'New card from selection' : 'New card';
				menu.addItem((i) => i.setTitle(title).setIcon('layers').onClick(() => void this.createFromEditor()));
			}),
		);
		// read before anything is saved: no data.json yet is a sign of a fresh install
		const hadData = Object.keys(this.rawData).length > 0;
		this.app.workspace.onLayoutReady(() => {
			void this.refresh().then(() => this.intro(hadData));
			// a card file edited by hand is read again
			const changed = (f: unknown) => {
				if (!(f instanceof TFile) || !f.path.startsWith(normalizePath(this.settings.folder) + '/') || isConflictPath(f.path)) return;
				if (this.store.isDevicePath(f.path)) this.reloadShared(f.path);
				else if (f.extension === 'md') void this.store.loadCards().then(() => this.updateStatus());
			};
			// the looks written by another device, or a picture added, moved or removed
			const looks = (f: TAbstractFile) => {
				if (!(f instanceof TFile) || !(IMAGE_EXTENSIONS.includes(f.extension) || f.path === normalizePath(`${this.settings.folder}/${LOOKS_FILE}`))) return;
				void this.store.loadLooks().then((redraw) => {
					if (redraw) this.views().forEach((v) => v.looksChanged());
				});
			};
			this.registerEvent(this.app.vault.on('modify', looks));
			this.registerEvent(this.app.vault.on('create', looks));
			this.registerEvent(this.app.vault.on('delete', looks));
			this.registerEvent(this.app.vault.on('rename', looks));
			this.registerEvent(this.app.vault.on('modify', changed));
			this.registerEvent(this.app.vault.on('create', changed));

			// a card file or folder moved or removed: the decks follow. Once for a whole folder.
			const reload = debounce(() => void this.store.loadCards().then(() => this.cardsMoved()), 100, true);
			const moved = (f: TAbstractFile, oldPath = f.path) => {
				const base = normalizePath(this.settings.folder);
				const paths = [f.path, oldPath].filter((p) => p === base || p.startsWith(base + '/'));
				if (!paths.length || !(f instanceof TFolder || paths.some((p) => p.endsWith('.md') || this.store.isDevicePath(p)))) return;
				const device = paths.find((p) => this.store.isDevicePath(p));
				if (device) this.reloadShared(device);
				if (paths.some((p) => !this.store.isDevicePath(p))) reload();
			};
			this.registerEvent(this.app.vault.on('rename', moved));
			this.registerEvent(this.app.vault.on('delete', (f) => moved(f)));
		});
	}

	/** Once per version on this device: the welcome on a fresh install, the release notes after an update. Never over a session. */
	private intro(hadData: boolean): void {
		if (this.views().some((v) => v.reviewing)) return;
		const seen: unknown = this.app.loadLocalStorage(SEEN_KEY);
		const hasCards = this.store.cards.length > 0 || this.store.emptyFiles.length > 0;
		const what = introFor({ version: this.manifest.version, seen: typeof seen === 'string' ? seen : null, hadData, hasCards, hasNotes: !!RELEASE_NOTES[this.manifest.version] });
		if (what === 'none') return;
		this.app.saveLocalStorage(SEEN_KEY, this.manifest.version);
		if (what === 'welcome') new WelcomeModal(this.app, agentInstructions(normalizePath(this.settings.folder)), () => void this.newDeck()).open();
		else this.showNotes();
	}

	private showNotes(): void {
		const { version } = this.manifest;
		const notes = RELEASE_NOTES[version];
		if (notes) new ReleaseNotesModal(this.app, version, notes).open();
		else new Notice(`Time to Revisit: no release notes for ${version}.`);
	}

	/** Manage decks, asking the name of a new deck. */
	private async newDeck(): Promise<void> {
		await this.openDecks();
		const view = this.app.workspace.getLeavesOfType(VIEW_TYPE_REVIEW)[0]?.view;
		if (view instanceof ReviewView) view.newDeck();
	}

	private views(): ReviewView[] {
		return this.app.workspace.getLeavesOfType(VIEW_TYPE_REVIEW).flatMap((l) => (l.view instanceof ReviewView ? [l.view] : []));
	}

	/** Another device's state or log: read again, but never in the middle of a session. */
	private reloadShared(path: string): void {
		if (!this.store.isOwnPath(path) && !this.views().some((v) => v.reviewing)) void this.store.loadShared().then(() => this.updateStatus());
	}

	private cardsMoved(): void {
		this.updateStatus();
		this.views().forEach((v) => v.cardsMoved());
	}

	/**
	 * The history files of `days` (every day when none are given) and their daily note lines.
	 * Returns what was written, or null when it failed as a whole; failed days get a notice.
	 */
	writeHistory(days?: string[], emptyable: string[] = []): Promise<HistoryResult | null> {
		const { dailyPath, dailyHeading } = this.settings;
		const run = this.writing.then(() =>
			writeHistory(this.app, this.store, { dailyPath, dailyHeading, formatDay: (day, template) => normalizePath(moment(day, 'YYYY-MM-DD').format(template)) }, days, emptyable),
		);
		const done = run.then(
			(r) => {
				if (r.failed.length) new Notice(`Time to Revisit: could not write the history of ${r.failed.join('; ')}.`);
				return r;
			},
			(e: unknown) => {
				new Notice(`Time to Revisit: could not write the history (${e instanceof Error ? e.message : String(e)}).`);
				return null;
			},
		);
		this.writing = done;
		return done;
	}

	async saveSettings(): Promise<void> {
		this.scheduler = new Scheduler(this.settings.retention);
		await this.saveData({ ...this.rawData, ...this.settings });
		await this.refresh();
	}

	async refresh(): Promise<void> {
		await this.store.load();
		this.updateStatus();
	}

	/** The count changes with the clock too (a new day, a learning step falling due), not only with events. */
	watchClock(): void {
		this.registerInterval(window.setInterval(() => this.updateStatus(), 60_000));
	}

	updateStatus(): void {
		if (!this.statusEl) return;
		const items = buildItems(this.store.cards, this.store.state);
		const n = buildQueue(items, { now: new Date(), log: this.store.log, retrievability: (c, now) => this.scheduler.retrievability(c, now) }).length;
		this.statusEl.setText(n ? `Time to Revisit: ${n}` : 'Time to Revisit');
	}

	async openReview(): Promise<void> {
		const { workspace } = this.app;
		const open = workspace.getLeavesOfType(VIEW_TYPE_REVIEW)[0];
		const leaf = open ?? workspace.getLeaf('tab');
		// a new view starts itself when it opens; one already open goes back to Start, unless a session is running
		if (!open) await leaf.setViewState({ type: VIEW_TYPE_REVIEW, active: true });
		else if (open.view instanceof ReviewView && !open.view.reviewing) await open.view.begin();
		await workspace.revealLeaf(leaf);
	}

	async openDecks(): Promise<void> {
		await this.openReview();
		const view = this.app.workspace.getLeavesOfType(VIEW_TYPE_REVIEW)[0]?.view;
		if (view instanceof ReviewView) view.showDecks();
	}

	/** The create window: a new card (in `deck`, a deck path, when given), or the edit of `card`. */
	openCreate(o: { card?: Card; deck?: string; draft?: Partial<Draft>; onSaved?: () => void }): void {
		const { card, deck } = o;
		const draft: Draft = { front: card?.front ?? '', back: card?.back ?? '', topics: card?.topics ?? [], source: card?.source ?? '', context: '', ...(card ? { card } : {}), ...(deck ? { topics: [deck.split('/').join(' > ')], title: `New card · ${deck.split('/').join(' › ')}` } : {}), ...o.draft };
		new CreateModal(this.app, draft, async (r) => {
			// editing keeps the type of kinds the UI no longer offers (Reference, Problem)
			const type = card && card.type !== 'Question' && card.type !== 'Cloze' ? card.type : r.type;
			const fields = { type, front: r.front, back: r.back, topics: draft.topics, source: draft.source };
			if (card) await this.store.updateCard(card, { ...card, ...fields, id: card.id });
			else {
				const id = await this.store.addCard({ id: null, ...fields }, deck);
				new Notice(`Time to Revisit: card created (^${id})`);
			}
			this.updateStatus();
			o.onSaved?.();
		}).open();
	}

	/** A new card from the active note: the selection goes to Back, the deck comes from the note's top-level folder. */
	private createFromEditor(): void {
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		const file = view?.file ?? null;
		if (file && file.path.startsWith(normalizePath(this.settings.folder) + '/')) {
			new Notice('Time to Revisit: open the source note, not a card file.');
			return;
		}
		const editor = view?.editor;
		const selection = editor?.getSelection().trim() ?? '';
		const from = editor?.getCursor('from');
		const to = editor?.getCursor('to');
		const context = editor && from && to ? Array.from({ length: to.line - from.line + 1 }, (_, i) => editor.getLine(from.line + i)).join('\n') : '';
		const deck = deckFor(file?.path ?? null);
		this.openCreate({ draft: { back: selection, context, topics: deck ? [deck] : [], source: sourceLink(file?.path ?? null) } });
	}
}
