/** Just enough of Obsidian's DOM helpers to draw a screen of the review view in node. */
export class El {
	children: El[] = [];
	text: string;
	cls: string;
	onclick: ((ev?: unknown) => unknown) | null = null;
	constructor(
		readonly tag = 'div',
		o: { text?: string; cls?: string } = {},
	) {
		this.text = o.text ?? '';
		this.cls = o.cls ?? '';
	}
	private add(e: El): El {
		this.children.push(e);
		return e;
	}
	createEl(tag: string, o?: { text?: string; cls?: string }): El {
		return this.add(new El(tag, o));
	}
	createDiv(o?: { text?: string; cls?: string }): El {
		return this.add(new El('div', o));
	}
	createSpan(o?: { text?: string; cls?: string }): El {
		return this.add(new El('span', o));
	}
	focused = false;
	addClass(c: string): void {
		this.cls += ' ' + c;
	}
	focus(): void {
		this.focused = true;
	}
	querySelector(): null {
		return null;
	}
	setText(t: string): void {
		this.text = t;
	}
	all(): El[] {
		return [this, ...this.children.flatMap((c) => c.all())];
	}
	texts(): string[] {
		return this.all().map((e) => e.text).filter(Boolean);
	}
	find(text: string): El | undefined {
		return this.all().find((e) => e.text === text);
	}
}
