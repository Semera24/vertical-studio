# Status

**Resume from:** nothing left in the Q10–Q24 queue (Q24 finished). The next work is under "Not started" below; first answer docs/questions.md from the top. Commits Q10–Q24 are local only: nothing pushed since 44ffdd1.

`npm run check`: 26 test files, **413 tests, all passing**. `npm run build` passes (re-run at Q24; only a "chunk larger than 500 kB" warning).
`npm run test:browser` (Playwright, headless Microsoft Edge 159 already on this PC): **4 tests, all passing** (re-run at Q24).
`npm run benchmark`: 30 s export in 9.7–10.5 s on the ZBook with generated media (docs/performance.md).
**Proxy decision (Q13):** proxies are **optional** and used only for clips above 1080p.
S2 measured a 4K average seek of 83.5 ms (threshold 150 ms) and sequential decode of
132 fps (threshold 30 fps) on the ZBook with synthetic clips. Thresholds are the user's
proposal. See docs/s2-findings.md; re-check with real phone clips and on the Mac.

Everything was run on Windows 11 (HP ZBook Studio G7) in the Claude desktop app's built-in browser
(Chromium 156), headless Edge 159 (Playwright) and Node 26. **Nothing has been run on the Mac yet.**

| Task | State | Tests added | What a human still has to check |
| --- | --- | --- | --- |
| Task 0 setup | done | — | — |
| S1 export | done | 6 (`s1-util`) | Run on the Mac; save to a real folder with the picker (not available in the built-in browser) |
| S2 decode | done | 8 (`s2-util`) | Run on the Mac (8 GB); real phone clips (HEVC, rotation) instead of synthetic ones |
| S3 audio | done (as Q1) | see Q1 | see Q1 |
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
| Q10 safe-zone presets | done | 10 (`safe-zones`) + 3 rewritten (`engine`) | The presets are third-party measurements, not official values: still upload a test video (T4) and look on a phone |
| Q11 review notes + word-timing fallback | done | 5 (`captions`) | — |
| Q12 manifest docs + answered questions | done | 4 (`manifest-doc`) + 4 (`text-fit-rules`) | Read docs/manifest.md once for wording; listen to ducking (10–14 dB) on real voice-overs; caption acceptance test with real Amharic clips |
| Q13 S2 findings + proxy decision | done | 4 (`proxy-policy`) | Run S2 with real phone clips (HEVC and H.264) on both machines; read GPU memory in Chrome's Task Manager on the Mac |
| Q14 media model + probing | done | 22 (`media-model`); browser check `npm run media-check` 8/8 + OPFS cache PASS | Probe real phone clips (iPhone HEVC/HDR, Android H.264, EXIF-rotated photo) with "Probe your own files"; see the HEVC "convert" message on a machine without HEVC decode (only unit-tested here) |
| Q15 proxy generation | done | 8 (`proxy`); browser check `npm run media-check` › proxy: 15/15 | Look at a proxy frame next to the original (upright, same framing); time a real 4K phone clip; scrub with proxies on the Mac |
| Q16 auto-fit + focus point | done | 32 (`autofit`) | Judge the blurred-background look (48 px blur, 35 % dim) on real landscape clips; check blur speed at 1080x1920 during export (Q23) |
| Q17 export pipeline (worker) | done | 13 (`export-pipeline`) + 4 browser (`tests/browser/export.spec.ts`, Edge) | Watch an exported MP4 on a phone (picture, Amharic text, sound, ducking); run `npm run test:browser` on the Mac with Chrome; export with real phone clips; try a browser without H.264 encoding to see the error message |
| Q18 editor screen | done | 17 (`editor-store`: store reducer, export blockers, slot-to-strip mapping, reorder, trim) ; checked by hand in the built-in browser | Use it with real phone clips and a real logo; drag-and-drop reorder with a mouse (only the ◀ ▶ buttons and keyboard were driven here); play back on the Mac (8 GB) and watch for dropped frames; media files are not copied into the project folder yet (question 16) |
| Q19 startup checks + diagnostics | done | 11 (`startup-checks`, fake capabilities); checked by hand in the built-in browser, including `?test&fakefail=aac-encode` | Run on the Mac (Chrome) and read every line; paste a "Copy diagnostics" report into a chat once to check it is readable; see what a browser without AAC really reports (only simulated here) |
| Q20 template gallery + brand kits | done | 13 (`brand-kit`: model, library, prefill, export spec, gallery filter and preview loop); checked by hand in the built-in browser | Create a kit with a real client logo through the form's file picker (only a generated logo was saved, through code); look at the gallery with more templates (only one exists until Q22); copy a project to the Mac (kits stay behind, question 19) |
| Q21 showcase mode | done | 13 (`showcase`: matching rule, missing logo, one photo, no photos, too many, 200-character Amharic name, export spec, Ken Burns in the cafe scene, watermark coverage) + 1 (`editor-store` watermark flag); checked by hand in the built-in browser with generated images | Build a showcase from a real logo and real phone photos and judge the camera moves and the watermark on a phone; time it end to end (F14: under 3 minutes); try the missing-logo / one-photo cases in the browser (only unit-tested) |
| Q22 three more templates | done | 34 (`templates-q22`: per template a golden draw-call log at fixed frames, three edge cases, safe zone in English, Amharic and the long sample, taste rule, determinism, clip windows; recap length, export length and selection rule) | Judge the three looks by eye in the gallery and with real media; the golden logs only prove the drawing did not change, not that it looks good; try Auto-fill with many real wedding clips |
| Q23 performance record | done | 5 (`bench-report`: target value, median, slowest run decides, no claim without runs or for a short video, report contents and no Mac claim); `npm run benchmark` run 3 times on the ZBook | Re-run `npm run benchmark` with real phone clips (generated media decode much faster); time a real export in the editor window (headless Edge used the Intel GPU); measure on the Mac (nothing claimed) |
| Q24 finish | done | — (`npm run check` 413, `npm run test:browser` 4 re-run) | Follow the README from a fresh clone on the Mac; answer docs/questions.md from the top |

## Unverified assumptions

Each of these is marked where it lives (`DECISION` / `UNVERIFIED` comments or the
named constant). None has been checked against reality.

1. **Synthetic media only.** No real phone clip, photo, logo or voice recording has gone through any of this code. Every timing, look and pass/fail result here comes from generated media (question 13).
2. **Nothing has run on the MacBook M1 (8 GB).** Not the spikes, the editor, the export or the benchmark. Memory, AAC priming, fonts and line breaks may all differ there.
3. **Safe-zone presets** (`src/engine/safe-zones.ts`, `SAFE_ZONE_SOURCE`). Third-party measurements of platform templates, recorded 2026-12-15, not official values; the universal preset is the default. Not checked by uploading a test video (T4).
4. **Performance margin** (docs/performance.md, question 23). 30 s in about 10 s with generated clips, in headless Edge that picked the Intel GPU. Real 4K HEVC phone footage will be slower; how much slower is unknown.
5. **Proxy policy** (`src/media/proxy-policy.ts`, question 14). Proxies only above 1080p, based on S2 numbers (4K seek 83.5 ms, decode 132 fps) from synthetic clips on the ZBook.
6. **Ducking threshold −40 dBFS, 50 ms lookahead, 200 ms hold** (`DEFAULT_DUCKING` in `src/media/audio-ducking.ts`). Tested only with generated tones. Loudness normalisation (−14 LUFS) is not built.
7. **AAC sync.** +0.1 ms measured on this machine only.
8. **A text measure that matches the browser.** Layout tests use a fake fixed-width font. Real widths were seen only by eye in Chromium on Windows.
9. **Caption word timings** are estimated from grapheme counts when no provider gives them.
10. **Media hash and warning thresholds** (`src/media/hash.ts`, `WARN` in `src/media/model.ts`, questions 11–12): sampled hash over 16 MiB; dark below luma 0.15.
11. **Media files are not copied into the project** (question 16). The project stores names and paths; after a reload the operator re-adds files, matched by original name. A renamed file will not re-link.
12. **Projects and brand kits live in browser storage (OPFS)** (questions 17, 19). Copying a project folder between machines (B9) has not been built or tried; kits do not travel with a project.
13. **Export chunk size and retry limits** (question 15) and **which startup checks block export, minimum Chromium 120** (question 18) are my choices.
14. **HEVC decode.** Readable on this ZBook; a machine without it gets a "convert" message that was only unit-tested.
15. **Template looks and timings** (cafe-promo-01, restaurant-promo-02, event-recap-01, product-closeup-01; questions 6 and 22), the recap length rule (6 s + 2.5 s per clip, 30–45 s), the Auto-fill rule (middle of each clip), the blurred-background fill (48 px, 35 % dim, Q16), the showcase matching rule and the SAMPLE watermark look (question 21). Judged only on generated media; the golden logs prove the drawing is stable, not that it looks good.
16. **The editor preview has no sound** (question 17); sound is only heard in the exported file.

## Not started (outside this queue)

- **B7 caption list editor** (the caption model, styles and rendering exist; the editor screen to type captions and set times by key press does not), and the 3-minute Amharic caption acceptance test.
- **B8**: the real music library (tracks and licences), music and voice-over in the editor, loudness normalisation to −14 LUFS.
- **B9**: projects as a picked folder that can be copied to another computer (media copied in), brand kits travelling with projects.
- **B11**: six more launch templates (4 of 10 exist), text-out animations and the remaining v1 transitions (whip pan, glitch, shape reveal).
- Every check that needs real phone media or the Mac (the last column of the table above).

## Old tests changed because behaviour legitimately changed

### Q10: safe-zone presets replaced the placeholder margins

| Test | Old expectation | New expectation | Why |
| --- | --- | --- | --- |
| `engine.test.ts` › safe zones › "are marked unverified" | `SAFE_ZONES_VERIFIED` is `false` | renamed "record where the numbers come from": `SAFE_ZONE_SOURCE` says "not official pixel values" and "2026-12-15" | The placeholder flag no longer exists. The numbers are now recorded third-party measurements with a source note, which is the honest state. |
| `engine.test.ts` › "the combined rect fits inside every platform rect" | `safeRect()` (the combined margins of 3 platforms) inside each platform rect | renamed "the universal rect fits inside every preset and clears the TikTok rail": `safeRect('universal')` inside all 5 presets and clear of TikTok's blocked rail | `safeRect()` now means the universal preset. Same idea (the default zone is safe everywhere), plus the new blocked-rail check. |
| `engine.test.ts` › "every platform rect is inside the frame" | 3 platforms; bottom margin **greater than** top | 5 presets; bottom **greater than or equal to** top | The new "messaging" preset has 60 px on every side, so bottom equals top. |
| `captions.test.ts` › styles | safe rect = combined margins; bottom UI = `1920 - combinedMargins().bottom` | safe rect = universal; bottom UI = `1920 - 672` | Captions now lay out in the universal zone. The new zone is stricter, so this is a tighter check. |
| `templates.test.ts` › layout | `safeRect()` | `safeRect('universal')` | Same rect as the new default; written out to make it explicit. |

### Q4: the Q3 test "keeps clip time continuous through a transition"

This is the exact change made in commit `8f72d13` (Q4) to `tests/templates.test.ts`. It has not been changed since.

```diff
@@ -289,7 +289,9 @@ describe('cafe-promo-01 scene', () => {
     inputs.media['clip2'] = fakeMedia('clip2', calls, 'video');
     for (let i = 360; i < 420; i++) render(inputs, i / 30); // around the 13 s cut
     const clip2 = calls.filter((c) => c.key === 'clip2').map((c) => c.t);
-    expect(clip2[0]).toBeCloseTo(0, 5);
+    // The transition starts at 12.6 s (frame 378). At p = 0 clip2 is fully off-screen and not
+    // drawn, so its first draw is frame 379, which is local time 1/30 s.
+    expect(clip2[0]).toBeCloseTo(1 / 30, 5);
     for (let i = 1; i < clip2.length; i++) expect((clip2[i] ?? 0) - (clip2[i - 1] ?? 0)).toBeCloseTo(1 / 30, 5);
   });
```

**Why the new expectation is correct, in plain words.**
- The test records each time the template asks clip 2 for a picture, and at which point in clip 2.
- Clip 2's own clock starts (0 s) at the first frame of the slide transition, frame 378. At that frame the transition is 0% done, so clip 2 sits fully below the bottom edge of the picture. Nobody can see it.
- Before Q4, the template's own transition code drew clip 2 there anyway. Since Q4 the shared motion library skips layers that are fully off-screen.
- So the first picture asked of clip 2 is at frame 379, which is exactly 1/30 s into clip 2. The video still starts from its beginning; the first frame is simply invisible.
- The part of the test that matters was not touched: every later frame is exactly 1/30 s after the one before, so clip 2 never jumps or repeats.

### Q11: the word-timing fallback test found a real bug (fixed; no test changed)

- **Old behaviour.** `wordsForLayout` used the provider's word timings whenever their *count* matched the number of drawn words. An over-long word split into 2 drawn pieces, with a provider list that also had 2 words, took the provider's unrelated times.
- **Fix.** Provider times are used only when the words are the same words (same count and same text). Otherwise times are estimated over the drawn words themselves with the new `estimateWordTimes`, which is contiguous, starts and ends exactly at the cue's times, and gives every word a positive length.
