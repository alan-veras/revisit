import { App, moment, normalizePath, PluginSettingTab, SettingDefinitionItem } from 'obsidian';
import type { HistoryLang } from './core/history';
import type RevisitPlugin from './main';
import { dailyNotePath } from './store/history';

export interface RevisitSettings {
	folder: string;
	retention: number;
	/** inside the cards folder */
	historyFolder: string;
	historyLang: HistoryLang;
	/** moment format, without `.md`; empty: no daily line */
	dailyPath: string;
	dailyHeading: string;
}

export const DEFAULT_SETTINGS: RevisitSettings = { folder: 'Revisit', retention: 0.9, historyFolder: 'History', historyLang: 'en', dailyPath: '', dailyHeading: 'Revisit' };

const TEXT_KEYS = ['historyFolder', 'dailyPath', 'dailyHeading'] as const;

export class RevisitSettingTab extends PluginSettingTab {
	/** the folder being typed: it only counts once typing stops, so a half-typed parent folder is never read (nor given card ids) */
	private pendingFolder: string | null = null;
	private folderTimer = 0;

	constructor(
		app: App,
		private plugin: RevisitPlugin,
	) {
		super(app, plugin);
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		const today = dailyNotePath({ dailyPath: this.plugin.settings.dailyPath, formatDay: (_, t) => normalizePath(moment().format(t)) }, '');
		return [
			{
				type: 'group',
				items: [
					{
						name: 'Cards folder',
						desc: 'Where the card files, the state and the review log live.',
						control: { type: 'text', key: 'folder', placeholder: DEFAULT_SETTINGS.folder },
					},
					{
						name: 'Desired retention, in %',
						desc: 'Chance of remembering on the review day. Higher reviews more often; FSRS advises against going above 95.',
						control: { type: 'slider', key: 'retention', min: 70, max: 95, step: 1 },
					},
				],
			},
			{
				type: 'group',
				heading: 'History',
				items: [
					{
						name: 'History folder',
						desc: 'Inside the cards folder. Each day gets a file with its sessions, rebuilt from the review log.',
						control: { type: 'text', key: 'historyFolder', placeholder: DEFAULT_SETTINGS.historyFolder },
					},
					{
						name: 'Language',
						desc: 'Of the history files and the daily note line.',
						control: { type: 'dropdown', key: 'historyLang', options: { en: 'English', pt: 'Português' } },
					},
					{
						name: 'Daily note path',
						desc: `Date format of your daily notes, without .md, for example YYYY/[Daily]/YYYY-MM-DD. Daily notes that exist get one line with the day's reviews. Empty turns it off.${today ? ` Today: ${today}` : ''}`,
						control: { type: 'text', key: 'dailyPath', placeholder: 'YYYY-MM-DD' },
					},
					{
						name: 'Daily heading',
						desc: 'The section of the daily note that holds the line. Added at the end of the note when missing.',
						control: { type: 'text', key: 'dailyHeading', placeholder: DEFAULT_SETTINGS.dailyHeading },
					},
				],
			},
		];
	}

	getControlValue(key: string): unknown {
		const s = this.plugin.settings;
		if (key === 'folder' && this.pendingFolder !== null) return this.pendingFolder;
		return key === 'retention' ? Math.round(s.retention * 100) : s[key as keyof RevisitSettings];
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		const s = this.plugin.settings;
		if (key === 'folder') {
			this.pendingFolder = String(value);
			window.clearTimeout(this.folderTimer);
			this.folderTimer = window.setTimeout(() => {
				s.folder = (this.pendingFolder ?? '').trim().replace(/\/+$/, '') || DEFAULT_SETTINGS.folder;
				this.pendingFolder = null;
				void this.plugin.saveSettings();
			}, 1000);
			return;
		} else if (key === 'retention') s.retention = Math.min(95, Math.max(70, Number(value) || 90)) / 100;
		else if (key === 'historyLang') s.historyLang = value === 'pt' ? 'pt' : 'en';
		// kept as typed (a space in the middle of a path is being typed); trimmed where used
		else if ((TEXT_KEYS as readonly string[]).includes(key)) s[key as (typeof TEXT_KEYS)[number]] = String(value);
		await this.plugin.saveSettings();
	}

	hide(): void {
		// closing the settings right after typing still saves the folder
		if (this.pendingFolder !== null) {
			window.clearTimeout(this.folderTimer);
			this.plugin.settings.folder = this.pendingFolder.trim().replace(/\/+$/, '') || DEFAULT_SETTINGS.folder;
			this.pendingFolder = null;
			void this.plugin.saveSettings();
		}
		super.hide();
	}
}
