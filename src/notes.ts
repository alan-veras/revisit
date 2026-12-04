/**
 * What changed, shown once after an update. The one source of the release notes:
 * every version in manifest.json needs an entry here before it is released (a test checks it).
 * Plain markdown, in the words of someone using Revisit.
 */
export const RELEASE_NOTES: Record<string, string> = {
	'1.12.0': `**Flip with the keypad.** The 0 of the numeric keypad flips the card, like Space, with Num Lock on or off.

**Sessions in the history.** A stop of more than 10 minutes now starts a new session in the history and in the daily note, even if the review was left open. Before, everything until you went back to the decks counted as one session. Run *Rebuild history* to fix the days already written.

**Data.** A type of card shows its retention only after 30 mature reviews, *Progress* counts forgotten cards the same way the *Data* screen does, and the charts switch between two weeks and a month when the pane is resized.`,
	'1.11.1': `**Data is a button inside every deck, All decks included.** Open a deck and press *Data* by *Show answers*: the numbers of that deck and its subdecks, or of every deck on *All decks*. It replaces the *Data* button that sat under the tiles in 1.11.0.`,
	'1.11.0': `**Where it is hard.** A new *Data* screen shows how you are doing, from your own reviews. Open it with *Data* beside *New deck* in *Manage decks*, or with *Data…* in the ⋯ of a deck to see just that deck and its subdecks.

**Types.** For each kind of card: how you graded it, how much of what you had learned you still recalled, and how that moved against the 30 days before. Tap a type to see its cards. With few reviews it says so instead of giving a number you cannot trust.

**Cards.** The cards you forget most, each with the reason: forgotten often, slow to answer, or a type that is going badly. Tap one to open its *Progress*.

**Load.** The reviews due in the next two weeks, the ones already late, and a warning on the days that pile up.

**Time.** Minutes and days you studied in the last 30 days, against the 30 before.

**Each review now remembers its deck**, so a card you move later keeps its past where it was. Older reviews use the deck the card has today.`,
	'1.10.0': `**Look of the decks.** Each deck tile can have a colour or a picture: *Appearance*, in the ⋯ of a deck.

**Search cards.** A field under *Manage decks*, and inside an open deck: it looks at the front and the back, with no care for accents or capitals, and shows each card with its deck. The ⋯ of a card has a new *Progress…*.

**Progress of a card.** Its state and when it comes back, how many times you reviewed and forgot it, its interval, your chance of recalling it today, and a chart with a dot for each grade, higher as the card goes further ahead.

**The deck while you review.** On a computer, bring the pointer near the time line: the card's deck shows beside the ⏸.`,
	'1.9.2': `**A card you just graded no longer comes back at once.** When it was the last card left in learning, Good or Hard brought it right back. Now the session ends and tells you when it returns; *Keep going* still asks it if you want.`,
	'1.9.1': `**Time to Revisit is now under the GPL-3.0 license.** Nothing changes in how it works. Want to help? See CONTRIBUTING.md in the repository.`,
	'1.9.0': `**See what is in each deck.** Under its name, on *Which deck?* and *Manage decks*: how many cards are new, learning and in review, subdecks included. A missed day does not make them grow.

**Decks on the Done screen** goes back to *Which deck?*, with the same time and the deck you just reviewed selected (a session started in *Manage decks* still goes back there).`,
	'1.8.0': `**Revisit is now Time to Revisit.** Same plugin, same cards: only the name changed.`,
	'1.7.1': `**Manage decks is on the ribbon**, next to Revisit. *Which deck?* now looks like *Manage decks*, and a deck with subdecks opens into them, with a *Review* button for all of it.`,
	'1.7.0': `**A shorter way into a review.** Revisit now opens on *How much time?*: pick 2, 5 or 10 minutes (or *Other…*), then *Which deck?*, and the session starts at once. *All decks* is first and already selected, so Enter, Enter is enough. A deck with subdecks shows *N subdecks ›* to pick one of them.

**Nothing to do today?** A deck with no cards left says *All caught up.*, when the next card comes back, and offers *Review ahead* (or *More new cards*).

**Manage decks.** Everything you had on the Decks screen is still there: the card grid, menus, *New deck*, *Start* inside a deck. Open it from the folder icon in the corner, or the command, now called *Manage decks* (your hotkey still works).

**New icons** for Revisit, *Review* and *Manage decks*.

**Removed:** *~N min to clear*. You pick the time first now, before the deck.

**Also in 1.6:** cloze schedules stay with their highlights when you edit them; card ids are the same on every device; a learning step is asked a little early rather than ending a session with time left; the study day turns at 04:00; Easy always comes back at least a day after Good; pictures show on card fronts in the deck grid; and a touch screen can undo the grade that ended a session.`,
	'1.6.3': `**Easy comes back at least a day after Good**, and pictures now show on card fronts in the deck grid.`,
};

/** A ready prompt for an AI agent that can write files in the vault: the card format exactly as Time to Revisit reads it. */
export function agentInstructions(folder: string): string {
	return `Write flashcards for Time to Revisit, an Obsidian plugin, as markdown files in my vault.

Where: in the folder \`${folder}/\`. Each file is a deck: \`${folder}/Biology.md\` is the deck Biology, and \`${folder}/Biology/Cells.md\` is its subdeck Cells. Add to an existing deck file or create a new one. Do not use the folder \`${folder}/devices/\` or the history folder.

Format: cards separated by a line with only \`---\`. Each card has labelled fields at the start of a line:

Front: What does the mitochondrion make?
Back: ATP, the cell's energy currency.
Type: Question
Source: [[Cell biology]]

---

Front: The powerhouse of the cell is the ==mitochondrion==.
Back: It makes ATP.
Type: Cloze

Rules:
- Front and Back are required. A field can span several lines; it runs until the next label.
- Type is Question or Cloze. In a Cloze card, each ==highlight== in the Front becomes its own card.
- Source is optional: a [[link]] to the note the card came from.
- Do not write ids (\`^l…\` at the end of a card): Time to Revisit adds them.
- Never edit or create state.json, state.backup.json, review-log.jsonl or anything under devices/: that is the review schedule and history.
- Do not change the notes the cards come from.`;
}
