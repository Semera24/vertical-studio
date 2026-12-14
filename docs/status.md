# Status

**Resume from:** Q9 (final status and questions).

| Task | State | Tests added | What a human still has to check |
| --- | --- | --- | --- |
| Task 0 setup | done | — | — |
| S1 export | done | 6 (`s1-util`) | Mac run; real folder save on Mac |
| S2 decode | done | 8 (`s2-util`) | Mac run; real phone clips (HEVC, rotation) |
| S4 Amharic text | done | 16 (`s4-layout`, `s4-report`) | Mac run and compare line breaks; Amharic reader checks the PNG |
| Q1 S3 audio | done | 16 (`audio-ducking` 9, `s3-util` 7) | Run on the Mac (AAC support); listen to the MP4: voice clear, music ducks smoothly; try real voice + music files |
| Q2 engine core | done | 47 (`engine`) | Safe-zone numbers are UNVERIFIED placeholders (T4 upload test); pixel-level determinism on a real OffscreenCanvas is checked in the Q4 gallery page, not in Vitest |
| Q3 manifest, registry, cafe-promo-01 | done | 28 (`templates`) | Checked by eye in the Q4 gallery with generated photos; still check the layout by eye with real clips, an Amharic headline and a logo; decide the questions in docs/questions.md (manifest fields, timing) |
| Q4 motion library part 1 + gallery | done | 38 (`motion`) | Judge the motion by eye in `npm run gallery` (taste, timings); try the gallery on the Mac |
| Q5 captions (no editor UI) | done | 30 (`captions`) | Caption acceptance test (5 Amharic clips, 3 min each) needs the editor UI (B3/B7); judge the five styles by eye in `npm run gallery` |
| Q6 audio logic | done | 15 (`audio-logic`) | Choose real library tracks and check each licence; loudness normalisation (−14 LUFS) not built; listen to ducking on real voice-overs |
| Q7 project files | done | 13 (`project`) | Copy a saved project folder from the Mac to the PC and open it (needs the editor, B9); real `showDirectoryPicker` folder (only OPFS was tried) |
| Q8 check script + README | done | — | Follow the README on the Mac from a fresh clone (`npm install`, `npm run check`, `npm run gallery`) |
