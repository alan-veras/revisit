import type { App } from 'obsidian';
import { dailyLine, HistoryLang, renderDay, sessionsByDay, updateDaily } from '../core/history';
import type { Store } from './store';

export interface HistoryOptions {
	lang: HistoryLang;
	/** moment format of the daily note path, without `.md`; empty leaves dailies alone */
	dailyPath: string;
	dailyHeading: string;
	/** `YYYY-MM-DD` → the daily note path, from the template */
	formatDay: (day: string, template: string) => string;
}

/** The daily note of `day`, with `.md`, or null when the setting is empty. */
export function dailyNotePath(o: Pick<HistoryOptions, 'dailyPath' | 'formatDay'>, day: string): string | null {
	const template = o.dailyPath.trim();
	if (!template) return null;
	const path = o.formatDay(day, template).replace(/^\/+/, '');
	return path.endsWith('.md') ? path : `${path}.md`;
}

/**
 * Writes the history file of each day (all days of the log when none are given) and the line of each
 * daily note that exists. Daily notes are never created. Returns how many days were written.
 */
export async function writeHistory(app: App, store: Store, o: HistoryOptions, days?: string[]): Promise<number> {
	const byDay = sessionsByDay(store.log);
	let written = 0;
	for (const day of days ?? [...byDay.keys()]) {
		const list = byDay.get(day);
		if (!list?.length) continue;
		const target = `${store.historyDir}/${day}`;
		await store.writeHistoryFile(`${target}.md`, renderDay(day, list, store.cards, o.lang));
		written++;
		const path = dailyNotePath(o, day);
		const daily = path ? app.vault.getFileByPath(path) : null;
		if (!daily) continue;
		const line = dailyLine(target, list, o.lang);
		await app.vault.process(daily, (text) => updateDaily(text, o.dailyHeading.trim() || 'Revisit', target, line));
	}
	return written;
}
