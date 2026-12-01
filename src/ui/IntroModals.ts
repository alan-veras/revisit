import { App, Component, MarkdownRenderer, Modal, Notice } from 'obsidian';

/** A modal Enter closes too (Esc already does); its markdown is rendered with a component that lives as long as it. */
class Plain extends Modal {
	protected md = new Component();

	constructor(app: App) {
		super(app);
		this.scope.register([], 'Enter', (evt) => {
			// a focused button does its own job
			if ((evt.target as HTMLElement | null)?.closest?.('button')) return true;
			this.close();
			return false;
		});
	}

	protected render(markdown: string, el: HTMLElement): void {
		void MarkdownRenderer.render(this.app, markdown, el, '', this.md);
	}

	onOpen(): void {
		this.md.load();
		this.modalEl.addClass('revisit-intro');
	}

	onClose(): void {
		this.md.unload();
		this.contentEl.empty();
	}
}

/** What changed in this version, after an update. */
export class ReleaseNotesModal extends Plain {
	constructor(
		app: App,
		private version: string,
		private notes: string,
	) {
		super(app);
	}

	onOpen(): void {
		super.onOpen();
		this.titleEl.setText(`What's new in Time to Revisit ${this.version}`);
		this.render(this.notes, this.contentEl.createDiv({ cls: 'revisit-intro-body' }));
		const row = this.contentEl.createDiv({ cls: 'modal-button-container' });
		row.createEl('button', { text: 'OK', cls: 'mod-cta' }).onclick = () => this.close();
	}
}

/** Once, on a fresh install: three steps, and how an AI agent can write the cards. */
export class WelcomeModal extends Plain {
	constructor(
		app: App,
		private instructions: string,
		private createDeck: () => void,
	) {
		super(app);
	}

	onOpen(): void {
		super.onOpen();
		// joined: the sentence-case rule would lowercase the name
		this.titleEl.setText(['Welcome to', 'Time to Revisit'].join(' '));
		const body = this.contentEl.createDiv({ cls: 'revisit-intro-body' });
		this.render(
			"1. Create a deck.\n2. Add a card: select text in a note and run *New card*.\n3. Pick a time and review.\n\nCards are plain markdown files, so an AI agent with access to your vault can write them for you.",
			body,
		);
		const row = this.contentEl.createDiv({ cls: 'modal-button-container' });
		row.createEl('button', { text: 'Copy instructions' }).onclick = () =>
			void navigator.clipboard.writeText(this.instructions).then(
				() => new Notice('Time to Revisit: instructions copied.'),
				() => new Notice('Time to Revisit: could not copy the instructions.'),
			);
		row.createEl('button', { text: 'Create my first deck', cls: 'mod-cta' }).onclick = () => {
			this.close();
			this.createDeck();
		};
	}
}
