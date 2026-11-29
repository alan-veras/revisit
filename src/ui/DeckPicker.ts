import { App, SuggestModal } from 'obsidian';
import { subdeckName } from '../core/decks';

/** Where a card goes: one of the decks, or a new path typed with `/` between levels. */
export class DeckPicker extends SuggestModal<string> {
	constructor(
		app: App,
		private decks: string[],
		private pick: (deck: string) => void,
		/** the name of the top level (''), when it can be chosen */
		private top = '',
		/** names Revisit keeps for itself: never offered as a new deck */
		private reserved: (deck: string) => boolean = () => false,
	) {
		super(app);
		this.setPlaceholder('Move to deck…');
	}

	getSuggestions(query: string): string[] {
		const typed = query.split('/').map(subdeckName).filter(Boolean).join('/');
		const q = typed.toLowerCase();
		const found = this.decks.filter((d) => (d || this.top).toLowerCase().includes(q));
		return typed && !this.decks.some((d) => d.toLowerCase() === q) && !this.reserved(typed) ? [...found, typed] : found;
	}

	renderSuggestion(deck: string, el: HTMLElement): void {
		const name = deck ? deck.split('/').join(' › ') : this.top;
		el.setText(this.decks.includes(deck) ? name : `New deck: ${name}`);
	}

	onChooseSuggestion(deck: string): void {
		this.pick(deck);
	}
}
