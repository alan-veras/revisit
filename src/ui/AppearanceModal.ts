import { App, FuzzySuggestModal, Modal, Notice, TFile } from 'obsidian';
import { COLORS, IMAGE_EXTENSIONS, Look } from '../core/looks';

/** A picture of the vault, found by typing. */
class ImagePicker extends FuzzySuggestModal<TFile> {
	constructor(
		app: App,
		private pick: (path: string) => void,
	) {
		super(app);
		this.setPlaceholder('Image from vault…');
	}

	getItems(): TFile[] {
		return this.app.vault.getFiles().filter((f) => IMAGE_EXTENSIONS.includes(f.extension.toLowerCase()));
	}

	getItemText(file: TFile): string {
		return file.path;
	}

	onChooseItem(file: TFile): void {
		this.pick(file.path);
	}
}

/** The background of a deck's tile: a colour, a picture of the vault or of this device, or none. */
export class AppearanceModal extends Modal {
	constructor(
		app: App,
		private name: string,
		private current: Look | undefined,
		private set: (look: Look | null) => Promise<void>,
		/** copies a picture of the device into the cards folder; gives its vault path */
		private copy: (file: File) => Promise<string>,
	) {
		super(app);
	}

	onOpen(): void {
		this.titleEl.setText(`Appearance · ${this.name}`);
		const el = this.contentEl;
		const swatches = el.createDiv({ cls: 'revisit-swatches' });
		for (const [label, color] of COLORS) {
			const on = this.current?.color === color;
			const b = swatches.createEl('button', { cls: 'revisit-swatch' + (on ? ' is-on' : ''), attr: { 'aria-label': label, 'aria-pressed': String(on) } });
			b.setCssProps({ '--rv-color': color });
			b.onclick = () => this.choose(() => Promise.resolve({ color }));
		}
		const actions = el.createDiv({ cls: 'revisit-looks-actions' });
		actions.createEl('button', { text: 'Image from vault…' }).onclick = () => {
			this.close();
			new ImagePicker(this.app, (image) => this.choose(() => Promise.resolve({ image }))).open();
		};
		const input = el.createEl('input', { type: 'file', cls: 'revisit-file', attr: { accept: 'image/*' } });
		input.onchange = () => {
			const file = input.files?.[0];
			if (file) this.choose(async () => ({ image: await this.copy(file) }));
		};
		actions.createEl('button', { text: 'Image from this device…' }).onclick = () => input.click();
		actions.createEl('button', { text: 'Remove', cls: 'revisit-looks-remove' }).onclick = () => this.choose(() => Promise.resolve(null));
	}

	private choose(look: () => Promise<Look | null>): void {
		this.close();
		void look()
			.then(this.set)
			.catch((e: unknown) => new Notice(`Time to Revisit: could not change the appearance (${e instanceof Error ? e.message : String(e)}).`));
	}
}
