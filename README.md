# Revisit

Flashcards that become a habit: pick your time, pick a deck, review.

Revisit is a spaced repetition plugin for Obsidian built around one small daily session. It is for people who want to remember what they read and write in their vault, and who have tried flashcards before and watched the pile of due cards grow until they stopped. There is no deck to set up, no pile of due cards to stare at and no syntax to learn.

![A card being reviewed in Revisit: question, answer and the four colored grade buttons with their next intervals](docs/screenshots/3-answer.png)

## Why Revisit

**1. Two taps, then you are in.** Revisit opens on *How much time?* (2, 5 or 10 minutes, keys 1 to 3, or a length of your own), then *Which deck?*, and the session starts. The session ends by itself when the time is up. Small, fixed sessions are easy to repeat every day, and repeating is what matters: in a study of 96 people doing a daily behaviour, habit strength rose with repetition, and missing a single day did not significantly hurt it ([Lally et al., 2010](https://doi.org/10.1002/ejsp.674)). The same study found the time to form a habit varied a lot, from 18 to 254 days, so the point is to make the daily step cheap, not to promise a number.

**2. No debt.** There is no overdue counter on the screens you review from: you choose a time, not a pile to count. After a missed day you see the cards that are due, for the time you chose, and the rest simply waits. When the time is up, *Keep going?* offers 2, 5 or 10 more minutes. It is your choice, never a demand.

**3. Cards take seconds to make.** Select text, run `New card`, type the question, press `Ctrl+Enter`. A short selection with an empty front becomes a cloze on its own. There is no deck to choose: cards are grouped by the top-level folder of the note. Folders inside the cards folder make subdecks.

**4. Your notes stay clean.** Revisit writes nothing to the note a card came from. Cards are plain markdown in their own folder (`Revisit/` by default), readable without the plugin. Scheduling lives in `state.json` and the review log in `review-log.jsonl`.

**5. A modern scheduler, without tuning.** Revisit uses [FSRS](https://github.com/open-spaced-repetition/ts-fsrs) with one setting: desired retention (default 90%). At most 10 new cards enter per day.

## How it compares

Checked in November 2026 against each project's README. These are good plugins; they solve different problems.

| | **Revisit** | [Spaced Repetition](https://github.com/st3v3nmw/obsidian-spaced-repetition) | [Obsidian_to_Anki](https://github.com/ObsidianToAnki/Obsidian_to_Anki) | [Flashcards (v2)](https://github.com/reuseman/flashcards-obsidian) |
|---|---|---|---|---|
| Create a card | Select text, `New card`, type the question | Write inline syntax in a note (`Question::Answer`, multi-line `?`) under a `#flashcards` tag | Write notes in markdown, then send them to Anki | Write `Question::Answer` in a note, then run an update command |
| Marks your note | No | Yes: scheduling is kept as an HTML comment next to the card | Yes: writes an ID, in an HTML comment by default | Yes: adds a `^q-xxxx` anchor and a `flashcards` property |
| Algorithm | FSRS | FSRS or SM-2 | Anki's | Anki's |
| Session by time | Yes: 2, 5, 10 min or your own | Not in README | Not in README | Not in README |
| Needs Anki | No | No | Yes, with AnkiConnect | Yes, with AnkiConnect |

Where the others are stronger:

- **Anki users.** If you already live in Anki, or want its mobile apps, add-ons and sync, use Obsidian_to_Anki or Flashcards. Revisit does not talk to Anki.
- **Cards inside notes.** If you like writing `Question::Answer` next to your prose, or want whole-note review, Spaced Repetition is built for that. Revisit keeps cards out of your notes on purpose.

Revisit is not for you if you need Anki sync or inline card syntax. It is for you if you would rather open one small session each day and be done.

## Quick start

1. Select a sentence in any note and run `New card` (command palette, right-click, or the Done screen). Type the question. Press `Ctrl+Enter`.
2. Open Revisit from the ribbon icon, the status bar or the `Review` command (a second ribbon icon opens *Manage decks*). Choose how many minutes, then the deck (*All decks* is already selected: Enter, Enter starts).
3. Flip with Space, grade with 1 to 4. When the time is up, you are done.

On a fresh install a short welcome shows the three steps, with *Create my first deck* and *Copy instructions*: a ready prompt with the card format, for an AI agent that can write files in your vault. After an update, *What's new* shows once on each device; the `Release notes` command opens it again.

## How it works

1. **How much time?** Revisit opens here: 2, 5 or 10 min (keys 1 to 3) or *Other…* (key 4, 1 to 180 minutes). The time you picked last is already selected. Then **Which deck?**: your decks as folders, *All decks* first and selected. A deck with subdecks shows *N subdecks ›*: the `›` shows them, the rest of the folder takes the whole deck. Picking a deck starts the session at once, with that deck and everything under it. If it has nothing for today, *All caught up.* says when the next card comes back and offers *Review ahead* (or *More new cards*, past the daily limit); *← Decks* goes back.
2. **Manage decks.** The folder icon in the corner of *How much time?*, or the `Manage decks` command, opens your decks as folders. *All decks* holds everything mixed; any other folder shows its subdecks as folders and, below them, its own cards in a grid, each with its question, how it is going and when it comes back (today's first, new ones last). Click or tap a card to flip it and read the answer and its source; click again to flip it back. The `⋯` of a card edits it, moves it to another deck (its schedule goes with it), opens its source note or deletes it. *Show answers* (or Space) flips them all. Looking is not reviewing: nothing is graded or saved. ← and Esc go up one level, and from the second level on a small `Decks › AWS` trail jumps to any level above. The `+` in an opened deck adds a *New card* there or a *New subdeck*. *New deck*, below the folders, asks for a name, creates the empty deck and opens it; add its first card with *New card* when you want. A deck with no cards stays as a folder, so you can lay out your decks before filling them. The `⋯` of a folder adds a card, renames or moves the deck (progress is kept) or deletes it, to the trash. Inside an opened deck, *Start* (or *Review ahead*) asks the time there: 2, 5 or 10 min or *Custom*. *← Review* (or Esc on the folders) goes back to *How much time?*. With no cards at all, Revisit opens here, on *New deck*.
3. **Review.** One card at a time. Space or a click flips it, and flips it back. Grade with Again, Hard, Good or Easy (keys 1 to 4); each button shows its colour and the next interval. The session ends by itself when the time is up. To pause, press P (on a computer, a faint ⏸ also shows when the pointer is near the time line; on a phone, *Pause* is in the `⋯` menu): the card is hidden and the time stops until you press P or Enter, or tap. Esc leaves the session and goes back to where it started (*Which deck?*, or the deck in *Manage decks*), as does *End session* on the paused screen.
4. **Done.** A calm screen: *Done. N cards.* or *All caught up.*, and when the next card comes back. If cards from today were left, *Keep going?* offers 2, 5 or 10 more minutes. If not, *Ahead of schedule?* offers new cards past the daily limit, then cards before their day. `New card` and `Decks` links sit here too, and Esc goes back to where the session started. A card waiting on a learning step of minutes may be asked up to 20 minutes early when nothing else is left and the session still has time.

## Creating cards

**Select the text, run `New card`, write the question, press `Ctrl+Enter`.** That is the whole rule.

`New card` (command, the editor context menu or the Done screen) opens two fields, Front and Back. A selection in the editor goes to Back. With the front left empty and a short selection (up to 8 words), the card is saved as a cloze of the sentence around it. `Ctrl+Enter` saves, `Esc` cancels.

There is no deck to pick. Cards are grouped by the top-level folder of the note you were in (a note at the vault root groups by its own name; with no note open, cards go to `Inbox`). Each group is a deck: review it alone, or pick *All decks* to mix them.

**Subdecks** come from the folders inside the cards folder, nothing else. `Revisit/AWS.md` and the folder `Revisit/AWS/` are one deck, AWS; `Revisit/AWS/EC2.md` is its subdeck EC2, at any depth. A folder with no file of its own is a deck too, as long as there are cards under it. To add one, open a deck, press `+` and *New subdeck*: its file is created empty and the subdeck opens. To rename or move a deck, use its `⋯` menu: *Rename…* or *Move to…*; progress is kept.

## Keyboard shortcuts

| Key | Action |
|---|---|
| 1, 2, 3 | Choose 2, 5 or 10 minutes (How much time?, Start in a deck, Keep going) |
| 4 | Other or Custom time; Enter confirms |
| Enter | How much time?: take the selected time. Which deck?: take the selected deck |
| Space | Flip the card, and flip it back; in an opened deck, show or hide all answers |
| 1, 2, 3, 4 | Again, Hard, Good, Easy |
| P | Pause the review; P or Enter resumes |
| Esc | Back: leave the session, Which deck? to the time (or up a level), All caught up to Which deck?, close the times, go up one deck, Manage decks to Review |
| Arrows | On Which deck? and Manage decks, move between folders, cards, Start and the times; Enter or Space picks |
| E | Edit the card |
| O | Open the source note |
| D D | Delete the card (press twice) |
| Ctrl/Cmd+Z | Undo the last grade |
| ? | List every key |
| Ctrl/Cmd+Enter | Save a new card |
| Esc | Cancel a new card |
| Enter | On Manage decks: open All decks, or ask the time in an opened deck |

## Card format

Cards are plain markdown in the cards folder, one file per deck (folders are parent decks), blocks separated by `---`:

```
Front: What does `kubectl rollout undo` do?
Back: Rolls a deployment back to its previous revision.
Type: Question
Topic: Kubernetes > Workloads
Source: [[CKA study plan]] ^lk7q2a
```

`==highlights==` in the front of a `Type: Cloze` card make one card per highlight. The schedule lives in `state.json` and every grade in `review-log.jsonl`, in the same folder. Files from earlier versions (including cards of the old Reference and Problem types) are read as they are and kept untouched.

## History

When a session ends (by itself, with Esc or with *End session*), Revisit writes the day's file in the history folder, `Revisit/History/2026-11-29.md`: one section per session, with its time, length and cards, then each card graded, in order, with its grade, how long after that answer the card was scheduled to come back, and a link to the card in its deck.

```
# 29 November 2026

## 12:05, 10 min, 12 cards

- [[Revisit/AWS#^lk7q2a|What does kubectl rollout undo do?]] · Good · again in 12 days
```

The file is rebuilt whole from the review logs of all devices, read from disk each time, so devices that have synced write the same text (with the same time zone) and it is never the source of anything: delete it and `Rebuild history` brings it back, together with every past day. A session that goes on past midnight, or after more than 10 minutes on the Done screen, counts as a new one; sessions from before 1.5.0 are told apart by pauses of more than 10 minutes. *N cards* counts each card once per session, and each highlight of a cloze as its own card.

Revisit only ever rewrites a `YYYY-MM-DD.md` file it wrote itself (one that reads exactly like its own output) or an empty one; any other file in that folder, a note with a date for a name included, is a deck like any other and is left as it is, with a notice. A new deck cannot take the name of a day file of the history. `Rebuild history` never empties a day: only undoing the last grades of a day in a session does.

Two devices reviewing the same day before they sync each write their own version of that day's file and daily line, so the sync tool may keep a conflict copy; the next session or `Rebuild history` after syncing writes the full day again. Update Revisit on every device before relying on the history: older versions list the history files as empty decks and log no return time. Grades logged up to 1.5.0 have no return time, so their lines show only the grade.

With *Daily note path* set, the daily note of that day, if it exists, gets one line under the *Daily heading* section (added at the end of the note when missing): `- [[Revisit/History/2026-11-29|Cards reviewed today]]: 3 sessions, 37 cards`. Only that line, in exactly that form, is ever changed: any other line, even one that links to the history, is left alone. Daily notes are never created.

## Settings

- **Cards folder.** Where the card files, `state.json` and `review-log.jsonl` live. Default `Revisit`.
- **Desired retention.** 70 to 95%, default 90%. Higher means more reviews.
- **History folder.** Inside the cards folder. Default `History`.
- **Daily note path.** The date format of your daily notes, without `.md`, as in [moment](https://momentjs.com/docs/#/displaying/format/): `YYYY-MM-DD`, or `Journal/YYYY/[Daily]/YYYY-MM-DD`. Empty (the default) leaves daily notes alone.
- **Daily heading.** The section of the daily note that holds the line. Default `Revisit`.

## Releasing

Every version needs its notes in `src/notes.ts` (`RELEASE_NOTES`, keyed by version, plain markdown in the user's words) before `npm version`: a test fails when the version in `manifest.json` has none. They are bundled in the build and shown once per device after the update.

## Install

Revisit needs Obsidian 1.13.0 or later. It is on its way to the Community plugins list; until it appears there, install it manually: download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/alan-veras/revisit/releases/latest) into `<vault>/.obsidian/plugins/revisit/`, then enable Revisit under Settings → Community plugins.

## FAQ

**Where is my data?** In your vault, in the cards folder. Revisit makes no network requests and has no telemetry.

**Can I edit cards by hand?** Yes. They are markdown files. Press `E` in a review to edit one there.

**Does it work on mobile?** Yes. On a phone the `?` becomes a `⋯` menu (pause, edit, open source note, delete, undo), buttons are larger and you tap to flip.

**Two devices?** Yes, with Syncthing or any file sync. Each device writes only its own files, `devices/<id>/state.json` and `devices/<id>/review-log.jsonl` inside the cards folder, and Revisit merges them when reading (the latest review of each card wins; logs are joined by time). Files from older versions in the folder root are still read and never touched. `*.sync-conflict-*` files are ignored. Reviewing on two devices is safe. One limit: creating or editing cards in the *same deck file* on both devices before they sync can still make Syncthing create a conflict in that file. Update Revisit on every device before editing the highlights of a cloze: a newer version moves each schedule along with its highlight, but a device still on 1.6.0 or older keeps the old places, shows a highlight with the schedule of the one that was there before, and grading it there makes that mix-up stick on every device.

**Can I move over from another plugin?** There is no importer. Cards are plain markdown with a simple format (above), so you can write them into the cards folder yourself. Revisit does not read the scheduling data of other plugins.

## Support

[![Buy me a coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-FFDD00?logo=buymeacoffee&logoColor=000000)](https://www.buymeacoffee.com/alanveras)

## License

0-BSD. See [LICENSE](LICENSE).
