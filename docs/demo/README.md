# Baseline demonstration: MTG Manager intro

Preserved as a baseline of the application's existing capabilities. Not polished further.

- Narration script with timings: `docs/demo/INTRO-NARRATION.md` (matches the video scene by scene).
- Video (98.7 s, 1600×900, Kokoro voice): kept out of git to avoid committing binaries. It is sample data only; the screens are from the app running on its bundled sample collection (`src/data/sampleCards.json`), with no personal collection.
- Capture method: Playwright against a local dev build, sample ManaBox-style CSV generated from the bundled sample cards, fresh browser context per run.
