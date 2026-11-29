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

export interface HistoryResult {
	days: number;
	dailies: number;
	/** `day: reason` of each day that could not be written */
	failed: string[];
}

/** The daily note of `day`, with `.md`, or null when the setting is empty. */
export function dailyNotePath(o: Pick<HistoryOptions, 'dailyPath' | 'formatDay'>, day: string): string | null {
	const template = o.dailyPath.trim();
	if (!template) return null;
	const path = o.formatDay(day, template).replace(/^\/+/, '');
	return path.endsWith('.md') ? path : `${path}.md`;
}

/**
 * Writes the history file of each day (when none are given: every day of the log) and the line of each daily note that exists; daily notes are never created. The logs are read from disk
 * first, so lines another device synced during a session count. A day a session asks for that has no review left
 * (all undone) keeps only its title and loses its daily line. Only files Revisit wrote are replaced; any other is
 * reported in `failed`. A day that fails does not stop the others.
 */
export async function writeHistory(app: App, store: Store, o: HistoryOptions, days?: string[]): Promise<HistoryResult> {
	const byDay = sessionsByDay(await store.readAllLogs());
	const existing = new Set(await store.historyDays());
	const all = days ?? [...byDay.keys()].sort();
	const result: HistoryResult = { days: 0, dailies: 0, failed: [] };
	for (const day of all) {
		try {
			const list = byDay.get(day) ?? [];
			const target = `${store.historyDir}/${day}`;
			// a day with no review is emptied only when a session asks for it (an undo): a Rebuild could be running
			// before another device's log has synced, and must not wipe that day
			if (!list.length && (!days || !existing.has(day))) continue;
			await store.writeHistoryFile(`${target}.md`, renderDay(day, list, store.cards, o.lang));
			result.days++;
			const path = dailyNotePath(o, day);
			const daily = path ? app.vault.getFileByPath(path) : null;
			if (!daily) continue;
			const line = list.length ? dailyLine(target, list, o.lang) : null;
			await app.vault.process(daily, (text) => updateDaily(text, o.dailyHeading, target, line));
			result.dailies++;
		} catch (e) {
			result.failed.push(`${day}: ${e instanceof Error ? e.message : String(e)}`);
		}
	}
	return result;
}
