import { addIcon } from 'obsidian';

/** Lucide-style strokes drawn on 24 units, scaled to Obsidian's 100 × 100 icon box. */
const icon = (paths: string) => `<g transform="scale(4.1667)" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${paths}</g>`;

// the id becomes a class of the svg: prefixed so it never meets a class of styles.css
export const ICONS: Record<string, string> = {
	// a card inside a return arrow: the plugin, its ribbon icon and its tab
	'revisit-icon': '<path d="M20.5 12a8.5 8.5 0 1 1-2.6-6.1"/><path d="M18.5 2.5v3.8h-3.8"/><rect x="8.5" y="8" width="7" height="8" rx="1.5"/>',
	// a card with a play triangle: Review
	'revisit-icon-review': '<rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M10 8.5l5.5 3.5-5.5 3.5z"/>',
	// a folder holding cards: Manage decks
	'revisit-icon-decks': '<path d="M3 19V6a2 2 0 0 1 2-2h4l2.5 3H19a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M7 12.5h10M7 16h6"/>',
};

export function registerIcons(): void {
	for (const [id, paths] of Object.entries(ICONS)) addIcon(id, icon(paths));
}
