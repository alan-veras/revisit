# Journal

## 2026-11-30: spaced repetition simulation run by AI agents

This simulation was carried out by AI agents (Claude Opus workers coordinated through Orca).

**New-user experiment** (Revisit 1.6.2, commit `7db59fd`)
- A real, isolated, headless Obsidian on a separate vault (`~/Trabalhos/Obsidian/revisit-experimento`), driven through the plugin's own interface.
- Learning steps waited in real time (29 minutes), one sequence per button.
- Dates faked with libfaketime, only for that instance, from 2026-12-01 to 2028-01-04: 4,819 grades over 340 study days.
- Result: no scheduling defects. Button label, scheduled date and return day matched (on vacation, cards returned on the first day back). Again <= Hard <= Good <= Easy always held.
- Not covered: DST, mobile, sync between devices, clozes and images.
- Full report, CSVs and screenshots: `~/Trabalhos/Obsidian/revisit-experimento/_relatorio/RELATORIO.md`.

**State-of-the-art review**
- Compared with ts-fsrs 5.4.2 to 6.0.1, fsrs-rs, Anki and an independent implementation of the FSRS-6 formulas: stability and difficulty matched in 11 button sequences, 300 runs each.
- Found: leaving the learning steps, Easy could give the same day as Good. Fixed in 1.6.3, after the experiment.
- Left as is: Hard on the second learning step shows 6m (Anki repeats 10m); parameter optimization and FSRS-7 are not worth it yet (218 reviews).
