# Time to Revisit: guide

## Getting started

1. Select a sentence in any note and run `New card` (command palette, right-click, or the Done screen). Type the question. Press `Ctrl+Enter`.
2. Open Time to Revisit from the ribbon icon, the status bar or the `Review` command (a second ribbon icon opens *Manage decks*). Choose how many minutes, then the deck (*All decks* is already selected: Enter, Enter starts).
3. Flip with Space, grade with 1 to 4. When the time is up, you are done.

On a fresh install a short welcome shows the three steps, with *Create my first deck* and *Copy instructions*: a ready prompt with the card format, for an AI agent that can write files in your vault. After an update, *What's new* shows once on each device; the `Release notes` command opens it again.

## How it works

1. **How much time?** Time to Revisit opens here: 2, 5 or 10 min (keys 1 to 3) or *Other…* (key 4, 1 to 180 minutes). The time you picked last is already selected. Then **Which deck?**: your decks as folders, *All decks* first and selected. A deck with subdecks shows *N subdecks ›* and opens into them; *Review* there takes the whole deck. Under each name, here and on *Manage decks*, a small line counts its cards by state, subdecks included (*5 new · 3 learning · 21 review*; a cloze counts once per highlight, suspended cards are left out). Picking any other deck starts the session at once. If it has nothing for today, *All caught up.* says when the next card comes back and offers *Review ahead* (or *More new cards*, past the daily limit); *← Decks* goes back.
2. **Manage decks.** The folder icon in the corner of *How much time?*, or the `Manage decks` command, opens your decks as folders. *All decks* holds everything mixed; any other folder shows its subdecks as folders and, below them, its own cards in a grid, each with its question, how it is going and when it comes back (today's first, new ones last). Click or tap a card to flip it and read the answer and its source; click again to flip it back. The `⋯` of a card edits it, moves it to another deck (its schedule goes with it), shows its *Progress…*, opens its source note or deletes it. *Progress…* tells its state and when it comes back, how many times you reviewed and forgot it, its interval and your chance of recalling it today, with a chart of a dot per grade (higher when the grade sent the card further ahead) and the last grades. The *Search cards…* field under the title, and inside an opened deck, looks at fronts and backs (no care for accents or capitals) and shows each card found with its deck; Esc clears it. *Show answers* (or Space) flips them all. Looking is not reviewing: nothing is graded or saved. ← and Esc go up one level, and from the second level on a small `Decks › AWS` trail jumps to any level above. The `+` in an opened deck adds a *New card* there or a *New subdeck*. *New deck*, below the folders, asks for a name, creates the empty deck and opens it; add its first card with *New card* when you want. A deck with no cards stays as a folder, so you can lay out your decks before filling them. The `⋯` of a folder adds a card, renames or moves the deck (progress is kept) or deletes it, to the trash. *Appearance…* there gives the deck’s tile, here and on *Which deck?*, a colour or a picture from the vault or the device (kept in `decks.json` and `.covers/` inside the cards folder, so make sure your sync carries both). Inside an opened deck, *Start* (or *Review ahead*) asks the time there: 2, 5 or 10 min or *Custom*. *← Review* (or Esc on the folders) goes back to *How much time?*. With no cards at all, Time to Revisit opens here, on *New deck*.
3. **Review.** One card at a time. Space, the 0 of the numeric keypad or a click flips it, and flips it back. Grade with Again, Hard, Good or Easy (keys 1 to 4); each button shows its colour and the next interval. The session ends by itself when the time is up. To pause, press P (on a computer, a faint ⏸ also shows when the pointer is near the time line, with the card's deck beside it; on a phone, *Pause* is in the `⋯` menu): the card is hidden and the time stops until you press P or Enter, or tap. Esc leaves the session and goes back to where it started (*Which deck?*, or the deck in *Manage decks*), as does *End session* on the paused screen.
4. **Done.** A calm screen: *Done. N cards.* or *All caught up.*, and when the next card comes back. If cards from today were left, *Keep going?* offers 2, 5 or 10 more minutes. If not, *Ahead of schedule?* offers new cards past the daily limit, then cards before their day. `New card` and `Decks` links sit here too (`Decks` goes back to *Which deck?* with the same time and the deck just reviewed selected, or to *Manage decks* if the session started there), and Esc goes back to where the session started. A card waiting on a learning step of minutes may be asked up to 20 minutes early when nothing else is left and the session still has time, but never right after you graded it: if it is the only card left, the session ends.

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
| Space, Num 0 | Flip the card, and flip it back; in an opened deck, show or hide all answers |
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

When a session ends (by itself, with Esc or with *End session*), Time to Revisit writes the day's file in the history folder, `Revisit/History/2026-11-29.md`: one section per session (a stop of more than 10 minutes, even with the review left open, starts a new one), with its time, length and cards, then each card graded, in order, with its grade, how long after that answer the card was scheduled to come back, and a link to the card in its deck.

```
# 29 November 2026

## Settings

- **Cards folder.** Where the card files, `state.json` and `review-log.jsonl` live. Default `Revisit`.
- **Desired retention.** 70 to 95%, default 90%. Higher means more reviews.
- **History folder.** Inside the cards folder. Default `History`.
- **Daily note path.** The date format of your daily notes, without `.md`, as in [moment](https://momentjs.com/docs/#/displaying/format/): `YYYY-MM-DD`, or `Journal/YYYY/[Daily]/YYYY-MM-DD`. Empty (the default) leaves daily notes alone.
- **Daily heading.** The section of the daily note that holds the line. Default `Revisit`.

## FAQ

**Where is my data?** In your vault, in the cards folder. Time to Revisit makes no network requests and has no telemetry.

**Can I edit cards by hand?** Yes. They are markdown files. Press `E` in a review to edit one there.

**Does it work on mobile?** Yes. On a phone the `?` becomes a `⋯` menu (pause, edit, progress, open source note, delete, undo), buttons are larger and you tap to flip.

**Two devices?** Yes, with Syncthing or any file sync. Each device writes only its own files, `devices/<id>/state.json` and `devices/<id>/review-log.jsonl` inside the cards folder, and Time to Revisit merges them when reading (the latest review of each card wins; logs are joined by time). Files from older versions in the folder root are still read and never touched. `*.sync-conflict-*` files are ignored. Reviewing on two devices is safe. One limit: creating or editing cards in the *same deck file* on both devices before they sync can still make Syncthing create a conflict in that file. Update Time to Revisit on every device before editing the highlights of a cloze: a newer version moves each schedule along with its highlight, but a device still on 1.6.0 or older keeps the old places, shows a highlight with the schedule of the one that was there before, and grading it there makes that mix-up stick on every device.

**Can I move over from another plugin?** There is no importer. Cards are plain markdown with a simple format (above), so you can write them into the cards folder yourself. Time to Revisit does not read the scheduling data of other plugins.
