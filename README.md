# Time to Revisit

A few minutes a day to revisit what you learned.

You read, you highlight, you write notes, and a month later most of it is gone.
Time to Revisit turns remembering into a small daily habit inside Obsidian:
pick how much time you have, pick a deck, review. When the time is up, you are done.

<p>
  <img src="docs/screenshots/1-time.png" alt="How much time? with 2, 5 and 10 minutes" width="35%">
  <img src="docs/screenshots/3-answer.png" alt="A card being reviewed, with the four grade buttons" width="62%">
</p>

## The habit

- **Start small.** 2, 5 or 10 minutes. A short session you repeat every day beats a long one you skip.
- **No pile to face.** The review screens never count what is overdue. Miss a day and nothing is lost: you see what fits in the time you chose, and the rest waits.
- **You decide when to stop.** When the time ends with cards left, *Keep going?* offers a few more minutes. Never a demand.
- **Make cards while you read.** Select a sentence, run `New card`, type the question. That is it.
- **Your notes stay yours.** Cards live in their own folder as plain markdown. Nothing is written into the notes they come from.

## The idea behind it

Most flashcard tools ask "how many cards are due?". Time to Revisit asks "how much time do you have?".
A pile of due cards grows every day you miss, and a growing pile is the main reason people quit.
Time does not pile up: five minutes today is five minutes, whatever happened yesterday.
So the habit is the goal, and the cards follow it.

## How it chooses the cards

Each card comes back just before you would forget it. Answer it well and it waits longer
next time (days, then weeks, then months); miss it and it comes back soon.
The schedule is set by [FSRS](https://github.com/open-spaced-repetition/ts-fsrs), a modern
spaced repetition algorithm, with a single setting: how much you want to remember (90% by default).
At most 10 new cards a day, so new material never buries the review.
In a session, the cards due today come first, then the new ones; when they run out, you can add more new cards or go ahead of schedule.

## Start

1. Select text in a note and run `New card`. Type the question and press `Ctrl+Enter`.
2. Click the Time to Revisit icon. Choose the minutes, then the deck.
3. Flip with Space or a tap, grade with 1 to 4 or the buttons. When the time is up, close it and come back tomorrow.

Works on desktop and phone. Everything stays in your vault; no network, no account.

More in the [guide](docs/guide.md): decks and subdecks, shortcuts, card format, history, settings, two devices.

## Install

Needs Obsidian 1.13.0 or later. Until it is in Community plugins, download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/alan-veras/revisit/releases/latest) into `<vault>/.obsidian/plugins/revisit/` and enable it under Settings → Community plugins.

## Support

[![Buy me a coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-FFDD00?logo=buymeacoffee&logoColor=000000)](https://www.buymeacoffee.com/alanveras)

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first: it has an example issue and an example pull request.

## License

[PolyForm Shield 1.0.0](LICENSE). Use it, study it, change it and send pull requests, for personal or work use. What it does not allow is using the code to make or sell a product that competes with Time to Revisit, such as selling a copy of it. Versions up to 1.8.0 were released under 0-BSD.
