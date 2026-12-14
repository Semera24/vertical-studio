# Status

**Resume from:** the Q1–Q9 queue is finished. Next: settle docs/questions.md
(at least 1–5), then start B3 (editor screen). Nothing has been pushed: `main`
is 11 commits ahead of `origin/main` (S2, S4, Q1–Q9).

`npm run check`: 12 test files, **217 tests, all passing**. `npm run build` passes.
Everything was run on Windows 11 in the Claude desktop app's built-in browser
(Chromium 156) and Node 26. **Nothing has been run on the Mac yet.**

| Task | State | Tests added | What a human still has to check |
| --- | --- | --- | --- |
| Task 0 setup | done | — | — |
| S1 export | done | 6 (`s1-util`) | Run on the Mac; save to a real folder with the picker (not available in the built-in browser) |
| S2 decode | done | 8 (`s2-util`) | Run on the Mac (8 GB); real phone clips (HEVC, rotation) instead of synthetic ones |
| S4 Amharic text | done | 16 (`s4-layout`, `s4-report`) | Run on the Mac and compare line breaks; an Amharic reader checks the PNG |
| Q1 S3 audio | done | 16 (`audio-ducking`, `s3-util`) | AAC on the Mac; listen to the MP4 (voice clear, smooth ducking); try real voice and music files |
| Q2 engine core | done | 47 (`engine`) | Safe-zone numbers are UNVERIFIED placeholders (T4 upload test) |
| Q3 manifest, registry, cafe-promo-01 | done | 28 (`templates`) | Look at the template with real clips, a real logo and Amharic text; decide questions 3, 4 and 6 |
| Q4 motion library part 1 + gallery | done | 38 (`motion`) | Judge the motion by eye in `npm run gallery`; run the gallery on the Mac |
| Q5 captions (no editor UI) | done | 30 (`captions`) | Judge the five styles in the gallery; the 3-minute caption acceptance test needs the editor (B3/B7) |
| Q6 audio logic | done | 15 (`audio-logic`) | Pick real library tracks and check each licence; loudness normalisation (−14 LUFS) is not built |
| Q7 project files | done | 13 (`project`) | Copy a project folder from the Mac to the PC and open it (needs B9); try a real picked folder (only OPFS was tried) |
| Q8 check script + README | done | — | Follow the README from a fresh clone on the Mac |
| Q9 final status and questions | done | — | Read docs/questions.md and answer in order |

## Unverified assumptions in the code

Each of these is marked where it lives. None has been checked against reality.

1. **Safe-zone margins** (`src/engine/safe-zones.ts`, `SAFE_ZONES_VERIFIED = false`). These are guesses for TikTok, Reels and Shorts. Every template and every caption position uses them.
2. **Ducking threshold −40 dBFS, 50 ms lookahead, 200 ms hold** (`DEFAULT_DUCKING` in `src/media/audio-ducking.ts`). Only tested with generated tones, never with a real phone voice-over in a noisy room.
3. **A text measure that matches the browser.** Layout tests use a fake fixed-width font. Real widths were seen only by eye in Chromium on Windows. Line breaks on the Mac may differ (the S4 comparison is still open).
4. **AAC sync.** +0.1 ms was measured on this machine only. The Mac's AAC encoder may add a different priming delay; the S3 test mode measures it.
5. **Synthetic media only.** No real phone clip, photo, logo or voice recording has gone through any of this code. Template media are fakes or generated pictures.
6. **cafe-promo-01 timing** (26 s of clips plus a 4 s end card; a video shorter than its share holds its last frame) and the overlay timings are my choices.
7. **Caption word timings** are derived from grapheme counts when no provider gives them. This is only an approximation of speech.
8. **Copying a project folder between machines works.** Paths are normalised and Windows-forbidden characters are rejected, but no folder has actually been copied.

## Not started (outside this queue)

B3 editor screen, B4 proxies and the media pipeline (real `MediaHandle`s), B5–B6
preview and export of templates, the B7 caption editor UI, B8 loudness and the
real music library, B9 projects, brand kits and the template gallery, B10
showcase mode, B11 the other nine templates, text-out animations and the
remaining v1 transitions (whip pan, glitch, shape reveal).
