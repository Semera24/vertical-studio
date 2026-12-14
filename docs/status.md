# Status

**Resume from:** Q4 (motion library part 1 and gallery).

| Task | State | Tests added | What a human still has to check |
| --- | --- | --- | --- |
| Task 0 setup | done | — | — |
| S1 export | done | 6 (`s1-util`) | Mac run; real folder save on Mac |
| S2 decode | done | 8 (`s2-util`) | Mac run; real phone clips (HEVC, rotation) |
| S4 Amharic text | done | 16 (`s4-layout`, `s4-report`) | Mac run and compare line breaks; Amharic reader checks the PNG |
| Q1 S3 audio | done | 16 (`audio-ducking` 9, `s3-util` 7) | Run on the Mac (AAC support); listen to the MP4: voice clear, music ducks smoothly; try real voice + music files |
| Q2 engine core | done | 47 (`engine`) | Safe-zone numbers are UNVERIFIED placeholders (T4 upload test); pixel-level determinism on a real OffscreenCanvas is checked in the Q4 gallery page, not in Vitest |
| Q3 manifest, registry, cafe-promo-01 | done | 28 (`templates`) | Look at the template in a browser (Q4 gallery adds a preview); check the layout by eye with real clips, an Amharic headline and a logo; decide the questions in docs/questions.md (manifest fields, timing) |
