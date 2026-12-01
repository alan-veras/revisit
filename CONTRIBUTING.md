# Contributing to Time to Revisit

Thank you for helping. Time to Revisit is small on purpose: one short daily session, no pile of due cards, nothing written into your notes. A change is most welcome when it keeps it that way.

## Before you start

- **Bugs:** open an issue with the steps to reproduce it. A failing case is worth more than a long description.
- **Ideas:** open an issue first and describe the problem you want to solve, not only the feature. Small, focused changes are easier to accept.
- **Questions:** check the [guide](docs/guide.md) first.

## Set up

```bash
git clone https://github.com/alan-veras/revisit.git
cd revisit
npm install
npm test        # unit tests
npm run lint    # eslint, including the Obsidian rules
npm run build   # type check and bundle
```

To try it in a vault, copy `main.js`, `manifest.json` and `styles.css` into `<vault>/.obsidian/plugins/revisit/` (or run `REVISIT_VAULT=/path/to/vault npm run deploy`) and reload the plugin. Use a test vault, not your real cards.

## Pull requests

- One change per pull request, with a test that fails before it and passes after it.
- `npm test`, `npm run lint` and `npm run build` must pass.
- Keep the user's data safe: never change the card format, `state.json` or `review-log.jsonl` in a way older versions cannot read.
- Do not bump the version; the maintainer does it at release time.
- By opening a pull request you agree that your contribution is licensed under the project's [license](LICENSE).

## Example issue

> **Title:** A Hard card comes back in the same session after only 2 cards
>
> **What happened:** In a 5 min session on *All decks*, I graded a review card Hard. It came back two cards later.
>
> **What I expected:** A Hard card waits its interval (the button said 6m) before it shows again.
>
> **Steps to reproduce:**
> 1. Create a deck with 3 cards and review them once with Good.
> 2. The next day, start a 5 min session.
> 3. Grade the first card Hard.
>
> **Version:** Time to Revisit 1.8.0, Obsidian 1.13.2, Linux desktop.

## Example pull request

> **Title:** Keep a Hard card out of the queue until its interval is due
>
> **Why:** Fixes #12. A card graded Hard came back after two cards instead of after its interval.
>
> **What changed:** `interleave` in `src/core/queue.ts` now skips cards whose next review is later than now, and falls back to them only when nothing else is left.
>
> **How I tested:**
> - Added a test in `tests/queue.test.ts` that grades a card Hard and checks it does not come back before its interval. It fails before the change.
> - `npm test`, `npm run lint` and `npm run build` pass.
> - Tried it in a test vault with 3 cards.
