/** What to show once a version is loaded on a device: nothing, the welcome or the release notes. */
export function introFor(o: { version: string; seen: string | null; hadData: boolean; hasCards: boolean; hasNotes: boolean }): 'none' | 'welcome' | 'notes' {
	if (o.seen === o.version) return 'none';
	// fresh: no settings saved and no cards (a vault with cards synced from another device is not)
	if (o.seen === null && !o.hadData && !o.hasCards) return 'welcome';
	return o.hasNotes ? 'notes' : 'none';
}
