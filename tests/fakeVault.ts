/** A vault in memory, path → text, for the store. `onModify` runs inside a write, before it lands. */
export function fakeVault(TFile: unknown, files: Map<string, string>, onModify: (path: string) => void = () => undefined) {
	const File = TFile as new (path: string) => { path: string };
	const md = () => [...files.keys()].filter((k) => k.endsWith('.md'));
	return {
		vault: {
			getFolderByPath: () => ({ files: md().map((p) => new File(p)) }),
			getFileByPath: (p: string) => (files.has(p) ? new File(p) : null),
			getAbstractFileByPath: (p: string) => (files.has(p) ? new File(p) : null),
			cachedRead: (f: { path: string }) => Promise.resolve(files.get(f.path) ?? ''),
			read: (f: { path: string }) => Promise.resolve(files.get(f.path) ?? ''),
			modify: async (f: { path: string }, t: string) => {
				await Promise.resolve();
				onModify(f.path);
				files.set(f.path, t);
			},
			process: async (f: { path: string }, fn: (t: string) => string) => {
				await Promise.resolve();
				onModify(f.path);
				const out = fn(files.get(f.path) ?? '');
				files.set(f.path, out);
				return out;
			},
			create: (p: string, t: string) => Promise.resolve(void files.set(p, t)),
			createFolder: () => Promise.resolve(),
			adapter: {
				exists: (p: string) => Promise.resolve(files.has(p) || [...files.keys()].some((k) => k.startsWith(p + '/'))),
				read: (p: string) => Promise.resolve(files.get(p) ?? ''),
				write: (p: string, t: string) => Promise.resolve(void files.set(p, t)),
				append: (p: string, t: string) => Promise.resolve(void files.set(p, (files.get(p) ?? '') + t)),
				list: (p: string) => Promise.resolve({ files: [...files.keys()].filter((k) => k.startsWith(p + '/') && !k.slice(p.length + 1).includes('/')), folders: [] }),
			},
		},
		loadLocalStorage: () => 'aaaaaa',
		saveLocalStorage: () => undefined,
	} as never;
}
