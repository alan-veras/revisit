import { App, normalizePath, Notice, TAbstractFile, TFile, Vault } from 'obsidian';
import { inDeck } from '../core/decks';
import { COVERS_DIR, coverName, Look, Looks, LOOKS_FILE, looksOf, moveEntries, parseEntries, removeEntries, serializeEntries, setEntry } from '../core/looks';
import { remapClozes } from '../core/queue';
import { DAY_RE, isGeneratedDay, isHistoryDay } from '../core/history';
import { appendCard, deckPath, ensureIds, newId, parseCardFile, removeCard, replaceCard, SeenIds, serializeCard } from '../core/format';
import type { Card, CardState, RevlogEntry } from '../core/types';
import { DEVICES_DIR, isConflictPath, mergeLogs, mergeStates, newDeviceId, parseLogLines, parseStateText } from './data';

type NewCard = Omit<Card, 'start' | 'end' | 'file'>;

/** Everything Revisit keeps lives in one vault folder: card files, state.json and review-log.jsonl. */
export class Store {
	cards: Card[] = [];
	/** deck files with no card in them */
	emptyFiles: string[] = [];
	state: Record<string, CardState> = {};
	log: RevlogEntry[] = [];
	/** the backgrounds of the deck tiles; a picture that is not there is left out */
	looks: Looks = new Map();
	/** writes of the looks run one at a time */
	private lookWrite: Promise<unknown> = Promise.resolve();
	/** only what THIS device wrote: the file it saves; the merged `state` is never written back */
	private own: Record<string, CardState> = {};
	private lastSaved: string | null = null;
	/** card loads run one at a time: two of them at once could give the same card two ids */
	private loading: Promise<void> = Promise.resolve();

	constructor(
		private app: App,
		private folder: () => string,
		/** the history folder, inside the Revisit folder; its day files are never decks */
		private history: () => string = () => 'History',
	) {}

	/** this device's id: kept per device (local storage never syncs) */
	get deviceId(): string {
		if (this.id) return this.id;
		const saved: unknown = this.app.loadLocalStorage('revisit-device');
		if (typeof saved === 'string' && saved) this.id = saved;
		else {
			this.id = newDeviceId();
			this.app.saveLocalStorage('revisit-device', this.id);
		}
		return this.id;
	}
	private id = '';

	/** true for files this plugin writes for other devices or for itself under devices/ */
	isDevicePath(path: string): boolean {
		return path.startsWith(`${this.base}/${DEVICES_DIR}/`);
	}
	isOwnPath(path: string): boolean {
		return path.startsWith(`${this.base}/${DEVICES_DIR}/${this.deviceId}/`);
	}
	private get ownDir(): string {
		return `${DEVICES_DIR}/${this.deviceId}`;
	}

	/** a day file of the history (`<history>/YYYY-MM-DD.md`); other files in that folder are decks like any */
	isHistoryDay(path: string): boolean {
		return isHistoryDay(path, this.historyDir);
	}

	/** Deck paths Revisit keeps for itself: `devices` and the day files of the history. */
	isReservedDeck(deck: string): boolean {
		const d = deck.toLowerCase();
		const h = this.history().toLowerCase();
		return d === DEVICES_DIR || (d.startsWith(`${h}/`) && DAY_RE.test(d.slice(h.length + 1)));
	}
	get historyDir(): string {
		return normalizePath(`${this.base}/${this.history()}`);
	}

	private get base(): string {
		return normalizePath(this.folder());
	}
	private path(name: string): string {
		return `${this.base}/${name}`;
	}

	/** The state file of a folder first; when it is unreadable, the last good copy written before it. */
	private async readState(dir: string): Promise<Record<string, CardState>> {
		const adapter = this.app.vault.adapter;
		for (const name of ['state.json', 'state.backup.json']) {
			const path = dir ? `${this.base}/${dir}/${name}` : this.path(name);
			try {
				if (await adapter.exists(path)) return parseStateText(await adapter.read(path));
			} catch (e) {
				new Notice(`Time to Revisit: ${path} is unreadable (${e instanceof Error ? e.message : String(e)}); trying the backup.`);
			}
		}
		return {};
	}

	private async readLog(dir: string, quiet = false): Promise<RevlogEntry[]> {
		const path = dir ? `${this.base}/${dir}/review-log.jsonl` : this.path('review-log.jsonl');
		if (!(await this.app.vault.adapter.exists(path))) return [];
		const parsed = parseLogLines(await this.app.vault.adapter.read(path));
		if (parsed.bad && !quiet) new Notice(`Time to Revisit: ${parsed.bad} unreadable line(s) ignored in ${path}.`);
		// the folder tells the devices apart when old lines are grouped into sessions
		return parsed.entries.map((e) => ({ ...e, dev: dir }));
	}

	/** Device folders under devices/ (conflict copies skipped). */
	private async deviceDirs(): Promise<string[]> {
		const root = `${this.base}/${DEVICES_DIR}`;
		if (!(await this.app.vault.adapter.exists(root))) return [];
		const { folders } = await this.app.vault.adapter.list(root);
		return folders
			.filter((f) => !isConflictPath(f))
			.map((f) => `${DEVICES_DIR}/${f.split('/').pop() ?? ''}`)
			.sort();
	}

	/** State and log of every layer: the legacy root files and each device. Used on open and when another device's files change. */
	async loadShared(): Promise<void> {
		const dirs = ['', ...(await this.deviceDirs())];
		const states = await Promise.all(dirs.map((d) => this.readState(d)));
		const logs = await Promise.all(dirs.map((d) => this.readLog(d)));
		this.state = mergeStates(states);
		this.log = mergeLogs(logs);
		const own = dirs.indexOf(this.ownDir);
		this.own = own >= 0 ? { ...states[own] } : {};
		this.lastSaved = own >= 0 ? JSON.stringify(states[own]) : null;
	}

	/** The logs of every device as they are on disk now, merged; read only, so a session in flight is untouched. */
	async readAllLogs(): Promise<RevlogEntry[]> {
		const dirs = ['', ...(await this.deviceDirs())];
		return mergeLogs(await Promise.all(dirs.map((d) => this.readLog(d, true))));
	}

	/** Days whose file in the history folder was written by Revisit (notes with a date for a name are left out). */
	async historyDays(): Promise<string[]> {
		const dir = this.historyDir;
		const { adapter } = this.app.vault;
		if (!(await adapter.exists(dir))) return [];
		const days: string[] = [];
		for (const f of (await adapter.list(dir)).files) {
			if (!isHistoryDay(f, dir)) continue;
			const day = f.slice(dir.length + 1, -3);
			const text = await adapter.read(f);
			if (text.trim() && isGeneratedDay(text, day)) days.push(day);
		}
		return days;
	}

	/** The day of a history file path, or null. */
	private dayOf(path: string): string | null {
		return this.isHistoryDay(path) ? path.slice(this.historyDir.length + 1, -3) : null;
	}

	/** Reads everything: state, log and cards. Used on open; during a session only the cards are read again, so a grade in flight is never overwritten. */
	async load(): Promise<void> {
		await this.loadShared();
		await this.loadCards();
	}

	loadCards(): Promise<void> {
		this.loading = this.loading.catch(() => undefined).then(() => this.readCards());
		return this.loading;
	}

	/** Markdown files under the Revisit folder only: the rest of the vault is never listed. */
	private folderFiles(): TFile[] {
		const files: TFile[] = [];
		const root = this.app.vault.getFolderByPath(this.base);
		if (root) Vault.recurseChildren(root, (f) => {
			if (f instanceof TFile && f.extension === 'md') files.push(f);
		});
		return files;
	}

	private async readCards(): Promise<void> {
		const all = this.folderFiles().filter((f) => !this.isDevicePath(f.path));
		await this.reportConflicts(all.filter((f) => isConflictPath(f.path)));
		const files = all.filter((f) => !isConflictPath(f.path));
		const texts = await Promise.all(files.map((f) => this.app.vault.cachedRead(f)));
		const taken = new Set<string>();
		texts.forEach((t) => parseCardFile(t).forEach((c) => c.id && taken.add(c.id)));
		// ids are checked in path order, so every device gives the same ones
		const seen: SeenIds = new Map();
		const renamed: [string, string][] = [];
		const byPath = [...files.keys()].sort((a, b) => ((files[a]?.path ?? '') < (files[b]?.path ?? '') ? -1 : 1));
		for (const i of byPath) {
			const file = files[i];
			if (!file) continue;
			const text = texts[i] ?? '';
			// tried on a copy first: the file is written only when it needs ids, and then from what it holds when written
			const dry = ensureIds(text, new Set(taken), new Map(seen), file.path);
			if (!dry.added) {
				ensureIds(text, taken, seen, file.path);
				continue;
			}
			// the schedules are saved before the new ids: a crash or a sync in between never loses them
			await this.copySchedules(dry.renamed);
			let written = text;
			await this.app.vault.process(file, (now) => {
				const fixed = ensureIds(now, taken, seen, file.path);
				renamed.push(...fixed.renamed);
				return (written = fixed.text);
			});
			texts[i] = written;
		}
		// a file changed since the dry run may have been given other ids
		await this.copySchedules(renamed);
		this.cards = [];
		const empty: string[] = [];
		for (const [i, file] of files.entries()) {
			const text = texts[i] ?? '';
			const cards = parseCardFile(text);
			// a day file the history wrote is not a deck; any other file there, with a date for a name or not, is
			const day = this.dayOf(file.path);
			if (day && text.trim() && isGeneratedDay(text, day)) continue;
			for (const c of cards) this.cards.push({ ...c, file: file.path });
			if (!cards.length && !file.path.includes('.backup-')) empty.push(file.path);
		}
		this.emptyFiles = empty;
		await this.loadLooks();
	}

	/** Reads the looks again; true when what the tiles show changed. A file that cannot be read shows none. */
	async loadLooks(): Promise<boolean> {
		const before = JSON.stringify([...this.looks]);
		let looks: Looks = new Map();
		try {
			const { adapter } = this.app.vault;
			if (await adapter.exists(this.path(LOOKS_FILE))) {
				looks = looksOf(parseEntries(await adapter.read(this.path(LOOKS_FILE))));
				for (const [deck, look] of looks) if (look.image !== undefined && !(await adapter.exists(look.image))) looks.delete(deck);
			}
		} catch {
			looks = new Map();
		}
		this.looks = looks;
		return JSON.stringify([...looks]) !== before;
	}

	/** Changes decks.json from what it holds now (another device may have written it); written only when it changes. */
	private changeLooks(change: (entries: Map<string, unknown>) => Map<string, unknown>): Promise<void> {
		const run = this.lookWrite.then(async () => {
			const { adapter } = this.app.vault;
			const path = this.path(LOOKS_FILE);
			// unreadable: this throws, and the file is left as it is
			const entries = (await adapter.exists(path)) ? parseEntries(await adapter.read(path)) : new Map<string, unknown>();
			const next = serializeEntries(change(entries));
			if (next === serializeEntries(entries)) return;
			await this.ensureFolder(path);
			await adapter.write(path, next);
		});
		this.lookWrite = run.catch(() => undefined);
		return run;
	}

	async setLook(deck: string, look: Look | null): Promise<void> {
		await this.changeLooks((e) => setEntry(e, deck, look));
		await this.loadLooks();
	}

	/** A picture of this device copied into the cards folder, under a name not taken; gives its vault path. */
	async addCover(name: string, mime: string, data: ArrayBuffer): Promise<string> {
		const { adapter } = this.app.vault;
		const dir = this.path(COVERS_DIR);
		await this.ensureFolder(dir);
		// a hidden folder is not indexed by the vault: the adapter makes it
		if (!(await adapter.exists(dir))) await adapter.mkdir(dir);
		const taken = (await adapter.list(dir)).files.map((f) => f.slice(f.lastIndexOf('/') + 1));
		const path = `${dir}/${coverName(name, mime, taken)}`;
		await adapter.writeBinary(path, data);
		return path;
	}

	/** The looks follow a deck renamed or deleted; failing here never undoes that. */
	private async followDeck(change: (entries: Map<string, unknown>) => Map<string, unknown>): Promise<void> {
		try {
			await this.changeLooks(change);
		} catch (e) {
			new Notice(`Time to Revisit: could not update ${LOOKS_FILE} (${e instanceof Error ? e.message : String(e)}).`);
		}
	}

	/**
	 * A card given a new id (it shared one with another card) takes a copy of the schedule of its old id, highlights
	 * included: which of the two got the new id is a guess, so both keep the progress. A schedule already there stays.
	 */
	private async copySchedules(renamed: [string, string][]): Promise<void> {
		let copied = 0;
		for (const [from, to] of renamed)
			for (const [key, entry] of Object.entries(this.state)) {
				if (key !== from && !key.startsWith(`${from}-`)) continue;
				const target = to + key.slice(from.length);
				if (this.state[target]) continue;
				this.setEntry(target, { ...entry });
				copied++;
			}
		if (copied) await this.saveState();
	}

	/** sync conflict copies already reported in this run */
	private reported = new Set<string>();

	/** A sync conflict copy is never read; one that holds cards is said once, so its cards can be merged by hand. */
	private async reportConflicts(files: TFile[]): Promise<void> {
		for (const f of files) {
			if (this.reported.has(f.path)) continue;
			this.reported.add(f.path);
			if (parseCardFile(await this.app.vault.cachedRead(f)).length) new Notice(`Time to Revisit: ${f.path} is a sync conflict copy with cards, which are not read. Move what is missing into its deck, then delete it.`);
		}
	}

	/** Writes a day file of the history when its text changed. Only a file Revisit wrote (or an empty one) is ever replaced. */
	async writeHistoryFile(path: string, text: string): Promise<void> {
		const { vault } = this.app;
		const day = this.dayOf(path) ?? '';
		// Revisit always ends the file with a newline: one cut short by a crash is ours when its last, partial line
		// begins a line of the new text, so a line someone added at the end is never taken for it
		const ours = (t: string) => {
			if (isGeneratedDay(t, day)) return true;
			const cut = t.lastIndexOf('\n') + 1;
			const tail = t.slice(cut);
			return cut > 0 && tail !== '' && text.split('\n').some((l) => l.startsWith(tail)) && isGeneratedDay(t.slice(0, cut), day);
		};
		const kept = () => new Error(`${path} is not a history file Time to Revisit wrote, so it is left as it is`);
		const file = vault.getFileByPath(path);
		if (file) {
			const old = await vault.read(file);
			if (!ours(old)) throw kept();
			if (old !== text) await vault.process(file, (cur) => (ours(cur) ? text : cur));
			return;
		}
		// just arrived by sync and not indexed yet: written through the adapter
		if (await vault.adapter.exists(path)) {
			const old = await vault.adapter.read(path);
			if (!ours(old)) throw kept();
			if (old !== text) await vault.adapter.write(path, text);
			return;
		}
		await this.ensureFolder(path);
		await vault.create(path, text);
	}

	/** A reserved name takes no card, unless a deck by that name already exists there (a file someone wrote). */
	private async refuseReserved(deck: string, file: TAbstractFile | null): Promise<void> {
		if (!this.isReservedDeck(deck)) return;
		if (file instanceof TFile) {
			const text = await this.app.vault.read(file);
			const day = this.dayOf(file.path);
			if (!(day && isGeneratedDay(text, day))) return;
		}
		throw new Error('That deck name is reserved.');
	}

	private async ensureFolder(path: string): Promise<void> {
		let cur = '';
		for (const p of path.split('/').slice(0, -1)) {
			cur = cur ? `${cur}/${p}` : p;
			if (!(await this.app.vault.adapter.exists(cur))) await this.app.vault.createFolder(cur);
		}
	}

	/** An empty deck: its file, with no card yet. A deck that already exists is left as it is. */
	async createDeck(deck: string): Promise<void> {
		if (this.isReservedDeck(deck)) throw new Error('That deck name is reserved.');
		const path = this.path(`${deck}.md`);
		if (!(await this.app.vault.adapter.exists(path))) {
			await this.ensureFolder(path);
			await this.app.vault.create(path, '');
		}
		await this.loadCards();
	}

	/** `deck` is the path of an existing or new deck, used as it is; without it the first topic names the file. */
	async addCard(card: NewCard, deck?: string): Promise<string> {
		const taken = new Set(this.cards.map((c) => c.id).filter((x): x is string => !!x));
		const id = card.id ?? newId(taken);
		const block = serializeCard({ ...card, id });
		const path = deck ? this.path(`${deck}.md`) : deckPath(card.topics, this.base);
		const file = this.app.vault.getAbstractFileByPath(path);
		await this.refuseReserved(path.slice(this.base.length + 1, -3), file);
		if (file instanceof TFile) {
			await this.app.vault.process(file, (t) => appendCard(t, block));
		} else {
			await this.ensureFolder(path);
			await this.app.vault.create(path, appendCard('', block));
		}
		await this.loadCards();
		return id;
	}

	/** Runs `edit` on the card's current block, found again by id in case the file changed. */
	private async withCard(card: Card, edit: (text: string, fresh: Card) => string): Promise<void> {
		const file = card.file ? this.app.vault.getAbstractFileByPath(card.file) : null;
		if (!(file instanceof TFile)) throw new Error('Card file not found.');
		await this.app.vault.process(file, (text) => {
			const all = parseCardFile(text).filter((c) => c.id === card.id);
			// two blocks with one id (the same card twice): the one asked for, by its place
			const fresh = all.length > 1 ? all.find((c) => c.start === card.start) : all[0];
			if (!fresh) throw new Error(all.length ? 'Two cards in the file share its id; edit the file by hand.' : 'Card not found in the file.');
			return edit(text, fresh);
		});
		await this.loadCards();
	}

	async updateCard(card: Card, next: NewCard): Promise<void> {
		let moved: Record<string, CardState> = {};
		await this.withCard(card, (text, fresh) => {
			// the schedules of a cloze follow the text of their highlights, not their places
			if (card.id && fresh.type === 'Cloze' && next.type === 'Cloze') moved = remapClozes(card.id, fresh.front, next.front, this.state, new Date());
			return replaceCard(text, fresh, serializeCard({ ...next, id: card.id }));
		});
		if (!Object.keys(moved).length) return;
		for (const [key, entry] of Object.entries(moved)) this.setEntry(key, entry);
		await this.saveState();
	}

	/** The file and the folder of a deck, whichever exist. */
	private deckParts(deck: string): TAbstractFile[] {
		return [`${deck}.md`, deck].map((p) => this.app.vault.getAbstractFileByPath(this.path(p))).filter((f): f is TAbstractFile => !!f);
	}

	/** Renames or moves a deck with everything under it; cards keep their ids, so their schedule. Never merges two decks. */
	async renameDeck(from: string, to: string): Promise<void> {
		if (from === to) return;
		if (inDeck(to, from)) throw new Error('A deck cannot go inside itself.');
		if (this.isReservedDeck(to)) throw new Error('That name is reserved.');
		// a change of case only is the same deck, not a clash
		if (to.toLowerCase() !== from.toLowerCase() && this.deckParts(to).length) throw new Error('A deck with that name already exists there.');
		const parts = this.deckParts(from);
		await this.ensureFolder(this.path(`${to}.md`));
		for (const f of parts) await this.app.fileManager.renameFile(f, this.path(f instanceof TFile ? `${to}.md` : to));
		await this.followDeck((e) => moveEntries(e, from, to));
		await this.loadCards();
	}

	/** To the trash, as Obsidian is set to do it. The schedule stays, so a restored deck keeps its progress. */
	async deleteDeck(deck: string): Promise<void> {
		for (const f of this.deckParts(deck)) await this.app.fileManager.trashFile(f);
		await this.followDeck((e) => removeEntries(e, deck));
		await this.loadCards();
	}

	/** The same block, with its id, goes to the file of `deck`: the schedule is kept by id, so it follows. */
	async moveCard(card: Card, deck: string): Promise<void> {
		const to = this.path(`${deck}.md`);
		if (!card.id || card.file === to) return;
		const fresh = this.cards.find((c) => c.id === card.id && c.file === card.file && c.start === card.start) ?? card;
		const block = serializeCard({ ...fresh, topics: [deck.split('/').join(' > ')] });
		const file = this.app.vault.getAbstractFileByPath(to);
		await this.refuseReserved(deck, file);
		// written to the new file first: a failure halfway leaves a copy, never a lost card
		if (file instanceof TFile) await this.app.vault.process(file, (t) => appendCard(t, block));
		else {
			await this.ensureFolder(to);
			await this.app.vault.create(to, appendCard('', block));
		}
		await this.withCard(fresh, (text, found) => removeCard(text, found));
	}

	async deleteCard(card: Card): Promise<void> {
		await this.withCard(card, (text, fresh) => removeCard(text, fresh));
		for (const k of Object.keys(this.state)) if (card.id && (k === card.id || k.startsWith(card.id + '-'))) this.setEntry(k, undefined);
		await this.saveState();
	}

	/** A grade (or the undo of one) on this device: lands in the merged state and in this device's own file. */
	setEntry(key: string, entry: CardState | undefined): void {
		if (entry) {
			this.state[key] = entry;
			this.own[key] = entry;
		} else {
			delete this.state[key];
			delete this.own[key];
		}
	}

	async saveState(): Promise<void> {
		const next = JSON.stringify(this.own);
		if (next === this.lastSaved) return;
		await this.ensureFolder(this.path(`${this.ownDir}/state.json`));
		// the copy written before this one is the recovery point if the write dies halfway
		if (this.lastSaved !== null) await this.app.vault.adapter.write(this.path(`${this.ownDir}/state.backup.json`), this.lastSaved).catch(() => undefined);
		await this.app.vault.adapter.write(this.path(`${this.ownDir}/state.json`), next);
		this.lastSaved = next;
	}

	private get ownLog(): string {
		return this.path(`${this.ownDir}/review-log.jsonl`);
	}

	async appendLog(entry: RevlogEntry): Promise<void> {
		const line: RevlogEntry = { ...entry };
		delete line.dev;
		this.log.push({ ...line, dev: this.ownDir });
		await this.ensureFolder(this.ownLog);
		// a line cut short by a crash must not take this one with it: once per run, the file is checked for its last newline
		const { adapter } = this.app.vault;
		let start = '';
		if (!this.logEndChecked && (await adapter.exists(this.ownLog))) {
			const old = await adapter.read(this.ownLog);
			if (old && !old.endsWith('\n')) start = '\n';
		}
		await adapter.append(this.ownLog, start + JSON.stringify(line) + '\n');
		this.logEndChecked = true;
	}
	private logEndChecked = false;

	/** Takes back the last line of THIS device's log (undo) when it is the grade of `id`; every other line keeps its bytes. */
	async popLog(id: string): Promise<void> {
		const path = this.ownLog;
		if (!(await this.app.vault.adapter.exists(path))) return;
		const lines = (await this.app.vault.adapter.read(path)).split('\n');
		while (lines.length && !(lines[lines.length - 1] ?? '').trim()) lines.pop();
		const last = lines[lines.length - 1];
		if (last === undefined || !last.includes(`"id":"${id}"`)) return;
		lines.pop();
		const gone = parseLogLines(last).entries[0];
		const i = this.log.findLastIndex((e) => e.id === id && (!gone || e.t === gone.t));
		if (i >= 0) this.log.splice(i, 1);
		await this.app.vault.adapter.write(path, lines.map((l) => l + '\n').join(''));
	}
}
