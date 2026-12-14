# Progress

## 2026-12-14 — Task 0: setup

**Changed**
- New repository `vertical-studio`, created next to the old clone, not inside it. Nothing was read from or copied out of the clone.
- Folder layout from the build brief. Empty folders hold a `.gitkeep` file so git keeps them.
- `docs/build-brief.md` and `docs/requirements.md` converted from the two PDFs, with the PDFs kept beside them. Diagrams are described in text.
- `.github/copilot-instructions.md` with the rules from the task prompt and the build brief.
- `package.json` scripts: `dev`, `build`, `typecheck`, `test` (Vitest), plus `spike:s1`.
- Dependencies:
  - `react` and `react-dom`: the chosen app stack.
  - `mediabunny` 1.66.7: MP4 writing.
  - Dev only: `typescript` 7.0.2, `vite` 8.4.3, `vitest` 5.1.2, `@vitejs/plugin-react`, `@types/react`, `@types/react-dom`.
- `src/app/main.tsx`: a one-line placeholder so `dev` and `build` have an entry. The real app is task B3.

**Unsure**
- PDF links (caniuse, MDN, the Remotion and Mediabunny repositories, the papers) are named in the text but their URLs could not be extracted.
- The Audit 2 Amharic string reads "ቁና" in the requirements PDF, while S4 in the build brief reads "ቡና". It is kept as in the source and flagged in `docs/requirements.md`.
- The brief says `npm run typecheck`, so this repo uses npm and `package-lock.json`.

## 2026-12-14 — Task S1: export proof

**Changed**
- `spikes/s1-export/`: a standalone Vite TypeScript page. Run it with `npm run spike:s1`.
  - `src/scene.ts` is a pure function of time. It draws a moving, spinning square, the text "Hello 123", the current time and a progress bar.
  - `src/util.ts` holds the pure helpers: the probe list, frame timestamps, the file name and size formatting.
  - `src/main.ts` checks browser support, probes every candidate config with `VideoEncoder.isConfigSupported`, and logs each result. It uses the first supported config.
    - Probe order: H.264 High at level 4.0 (`avc1.640028`), then level 4.2 (`avc1.64002a`). For each level it tries `prefer-hardware`, `no-preference`, then `prefer-software`.
    - Encode settings: 8 Mbps variable bitrate, a key frame every 2 s, at most 4 frames queued. Every `VideoFrame` is closed straight after `encode()`.
    - Muxing goes through Mediabunny: `EncodedVideoPacketSource('avc')`, `Mp4OutputFormat({ fastStart: 'in-memory' })` and `BufferTarget`. The decoder config goes with the first packet.
    - The finished file is written to the folder picked with `showDirectoryPicker`.
  - Results on the page: file name, size, encode time, total time, speed, requested and reported codec, hardwareAcceleration value, bitrate and key frame interval.
- `tests/s1-util.test.ts` has 4 tests. Frame timestamps sum to exactly 5 s, candidates are High profile with hardware first, file names are Windows-safe, and byte formatting is correct.

**Results on this machine** (Windows 11, built-in browser of the Claude desktop app, Chromium 156)
- All six probe configs reported supported. The page used `avc1.640028` with `prefer-hardware`.
- 150 frames encoded and muxed in 1.69 s (about 3× real time). The file is 1.65 MB.
- File check: boxes are `ftyp`, `moov`, `mdat` (fast start). A `<video>` element read 5.0 s at 1080×1920 and decoded a frame at 4.9 s.
- This browser pane has no folder picker. The page showed the "use Chrome or Edge" message. For the test, the private storage folder (OPFS) stood in for the picked folder. The real folder picker is **not yet tested**.

**Unfinished**
- Not yet checked: playback on a phone, playback in a desktop player, the real folder picker in Chrome and Edge, and the Mac.
- No audio (that is S3). No Web Worker (that is B5).

**Unsure**
- `isConfigSupported` reports only that a config *can* be used. It does not say whether the encoder actually ran in hardware. A `prefer-hardware` result is a request, not proof. Comparing the time against a forced `prefer-software` run would tell them apart; this was not done because it is beyond S1.
- Chrome on Windows reported `prefer-software` as supported for High profile. Which software encoder Chrome uses for that is unknown.

## 2026-12-14 — S1 follow-up: player, benchmark, report

**Changed**
- `CLAUDE.md` added at the repo root. It is a byte-identical copy of `.github/copilot-instructions.md`.
- Both rules files gained two lines: commit after every finished task, and keep the two files identical.
- `.gitignore` now covers `node_modules`, `dist`, test output (`coverage`, `test-results`, `playwright-report`, `.vitest`) and `*.mp4`.
- First commit made: `Task 0 and S1 export spike`. No git identity is configured on this machine, so the commit passes the author on the command line. Git config was not changed.
- S1 page:
  - After an export, the MP4 plays in a `<video controls>` element from a blob URL. The previous URL is revoked.
  - The **Run encoder benchmark** button encodes the same 150 frames once per hardwareAcceleration setting and shows time, size and reported codec in a table. It uses the same codec the export picks. Nothing is saved. It works without an output folder.
  - The **Report** box has a "Copy report" button that copies the text, or selects it if the clipboard is blocked. It includes: user agent, `hardwareConcurrency`, `deviceMemory` (or "not available"), every `isConfigSupported` result, the setting used for the main export, export time, file size and the benchmark table.
  - Export and benchmark share one `encodeScene()` function, so they encode the same way.
  - The report text comes from a pure `formatReport()` in `util.ts`. Two new tests cover it, for 6 tests in total.
  - The layout wraps on narrow windows so the player stays visible.

**Results on this machine** (Windows 11, Claude desktop built-in browser, Chromium 156, 16 threads, deviceMemory 32 GB)

| hardwareAcceleration | time | size |
| --- | --- | --- |
| prefer-hardware | 1.56 s | 1.65 MB |
| no-preference | 1.38 s | 1.65 MB |
| prefer-software | 1.28 s | 1.74 MB |

- The main export took 1.28–1.45 s across runs. The player shows the video at 5.0 s, 1080×1920.
- `prefer-hardware` and `no-preference` gave the same file size. `prefer-software` gave a different size, so the browser does switch encoders.
- On this short clip, hardware is not faster. Encoding a 5 s clip is probably dominated by canvas drawing and startup cost rather than the encoder. A longer clip (B5) will show the difference better.

**Unfinished / not tested**
- Still not tested: the real folder picker in Chrome or Edge (this pane has none, so private browser storage stood in), phone and desktop-player playback, and the Mac.
- The clipboard copy was not clicked in testing. The report text itself was checked.

**Unsure**
- Whether `prefer-hardware` really uses NVENC (ZBook) or VideoToolbox (Mac). Chrome does not report which encoder it used. The size difference between hardware and software is the only signal.

## 2026-12-14 — Task S2: decode proof

**Changed**
- `spikes/s2-decode/`: a standalone Vite TypeScript page, started with `npm run spike:s2`.
  - **Reading API.** Taken from the type definitions installed with Mediabunny 1.66.7 (`node_modules/mediabunny/dist/mediabunny.d.ts`): `Input` with `BlobSource` and `ALL_FORMATS`, `getPrimaryVideoTrack()`, `VideoSampleSink.getSample(t)` and `.samples(start)`, and `VideoSample.toVideoFrame()`. The VideoFrame that `toVideoFrame()` returns has to be closed separately from the sample. The sink uses WebCodecs `VideoDecoder` internally.
  - **Closing frames.** Every draw goes `getSample` → `toVideoFrame` → `drawImage` → `frame.close()` → `sample.close()`, with the closes in `finally` blocks. The sequential loop does the same for each frame.
  - **Fill and focus.** The frame is scaled to cover 1080×1920. Container rotation is honoured, since phones store portrait video as landscape pixels plus a 90° rotation. Dragging the picture pans it (grab-and-pan), moving the focus point. The crop stops at the edges, and a dot shows the focus point.
  - **Scrubbing.** The newest slider position wins. While a frame is decoding, newer requests replace older ones, so the decoder never builds a queue and the last position is always the one shown. The canvas only ever receives complete frames and is never cleared, so it cannot flicker by design.
  - **Measurements.** 50 seeded random seeks (decode + draw), sequential decode for 5 s of wall time, and a fast-scrub simulation. The simulation sends 120 slider input events 16 ms apart through the same handler a real drag uses, sweeping forward then back. Every drawn frame is checked to be the frame for the time requested.
  - **Memory.** JS heap readings via `performance.memory` (Chromium only), taken before and after each test plus the peak during it. It shows "not available" where missing.
  - **Report.** A "Copy report" box like S1's.
  - **Test clips.** "Make 4K / 1080p test clip" buttons build a synthetic 60 s clip in the browser with the frame number burned in. ffmpeg is not installed, and there was no phone clip to hand. Each clip can be downloaded.
- `src/util.ts` holds the pure helpers: rotation, cover placement, pan, seeded times, stats and the report. `tests/s2-util.test.ts` has 8 tests, for 14 in total.

**Results on this machine** (Windows 11, Claude desktop built-in browser, Chromium 156, 16 threads)

Test clips, both H.264 at 30 fps with a key frame every 1 s:

| Clip | Size | Open + first frame |
| --- | --- | --- |
| 4K: 3840×2160 stored, rotated 90° → 2160×3840, `avc1.640033` | 373 MB (~50 Mbps) | 251 + 86 ms |
| 1080p: 1920×1080 landscape, `avc1.640032` | 113 MB (~15 Mbps) | 68 + 26 ms |

Measurements. The 4K run had the browser pane on screen. The 1080p clip was run twice; the first run may have had the pane hidden, which slows a page down:

| Measurement | 4K | 1080p run 1 | 1080p run 2 |
| --- | --- | --- | --- |
| Random seek, mean / p95 / max | 83.5 / 129.8 / 138.6 ms | 50.5 / 75.5 / 80.1 ms | 53.8 / 75.5 / 221.1 ms |
| Wrong frames, random seek | 0 of 50 | 0 of 50 | 0 of 50 |
| Sequential decode + draw | 132 fps | 408 fps | 226 fps |
| Fast scrub: frames drawn of 120 inputs | 40 | 63 | 24 |
| Fast scrub latency, mean / p95 | 83.5 / 149.4 ms | 55.7 / 75.1 ms | 96.6 / 138.1 ms |
| Settle after last input | 155 ms | 44 ms | 53 ms |
| Wrong frames, fast scrub | 0 | 0 | 0 |
| JS heap peak during tests | 135 MB | 159 MB | 174 MB |

- **Fast scrubbing.** It lags but is never wrong.
  - No wrong frames were drawn in any run.
  - No flicker, because the canvas only gets whole frames.
  - The picture trails the slider by roughly one seek: about 50–100 ms at 1080p and 80–150 ms at 4K. Intermediate positions are skipped, giving about 7–20 distinct frames per second during a fast drag. When the hand stops, the right frame arrives within about 155 ms.
  - Visual check: a frame requested at 30.500 s showed "frame 915" (30.5 × 30). A request at 12.345 s showed frame 370 (12.333 s, the frame on screen at that time). The 4K portrait clip shows upright.
- **Memory.** The JS heap stayed below about 175 MB during tests on both clips. The higher "before loading" figures (238 MB and 760 MB) include the generated test clip itself, which sits in memory because it was made in the page. A real file from disk is read in pieces (`BlobSource` keeps an 8 MiB cache), so it would not count. **Decoder and GPU memory are not visible to the page.** That is the number that matters on the 8 GB Mac; read it from Chrome's Task Manager (Shift+Esc, "GPU Memory" column) during a scrub.
- **Slow?** Both clips are usable here. 4K scrubbing is noticeably laggy (p95 about 150 ms against 33 ms per frame at 30 fps), while 1080p is fair. The two 1080p runs differed by up to 2× (226 vs 408 fps sequential, 56 vs 97 ms scrub latency). The cause was not established; background throttling while the pane was hidden, or other GPU load, are guesses.

**Proposed fix (not built; the proxy system is B4)**
- **Main cause.** Each seek decodes from the previous key frame, so seek time grows with resolution and with the distance between key frames. These test clips have a key frame every 1 s. Real phone clips often have longer gaps, so real-world seeks may be slower than measured here.
- **Fix 1 — proxy (B4).** For clips above 1080p, or with long gaps between key frames, make a 540×960 or 1080×1920 proxy with a key frame every 0.25 s or less, and scrub on it. Seeks should then drop to roughly 10–20 ms. This is an estimate to be measured in B4. Export still reads the original.
- **Fix 2 — cheap, if needed before B4.** While the slider is moving, show the nearest key frame, which needs only one decode. Decode the exact frame when the hand stops.

**Unfinished / not tested**
- No real phone footage was tested. iPhones record HEVC by default (often 10-bit HDR, sometimes variable frame rate). The page shows "Browser can decode: NO" if Chrome cannot decode the codec, but HEVC playback on Windows depends on the GPU and was not tested. **Please test with real clips from both phones on both machines.**
- The Mac was not tested. Memory there is the main open risk.
- Peak decoder/GPU memory: not measurable from the page (see above).
- The copy button was not clicked in testing. The report text itself was checked.

**Unsure**
- Whether `VideoSampleSink.getSample` reuses decoder state for small forward moves or always seeks from the key frame. The latencies suggest it mostly seeks.
- `isRightFrame` checks Mediabunny's own timestamps (the sample covering the requested time). The burned-in frame number was checked by eye only on a few frames.

## 2026-12-14 — Task S4: Amharic text proof

(S3, the audio proof, has not been done; the user asked for S4 next.)

**Changed**
- New dependency: `@fontsource/noto-sans-ethiopic` 5.3.1.
  - Why: the task asked for it. It ships Noto Sans Ethiopic as woff2 files, split into an Ethiopic subset and a Latin subset, weights 100–900.
  - Licence: **SIL Open Font License 1.1** (`OFL-1.1` in its package.json; the LICENSE file names The Noto Project Authors). You may use, bundle and redistribute it, including in a commercial app. You may not sell the font file on its own.
  - The build brief says to bundle the font in `public/fonts`. The task said to use the npm package instead, so the files are imported from the package with Vite's `?url`. Vite copies them into the build, so the page still works offline. Nothing was added to `public/fonts`.
- `spikes/s4-text/`: a standalone Vite TypeScript page, started with `npm run spike:s4`.
  - `src/fonts.ts`
    - Creates four `FontFace`s under one family, "Noto Sans Ethiopic": Ethiopic 400/700 and Latin 400/700. Each gets the `unicode-range` copied from the package's `400.css`, so mixed lines use one family.
    - Awaits `face.load()` for each, then adds it to `document.fonts` and awaits `document.fonts.ready`. Only then does the page draw.
    - Runs `document.fonts.check()` on the family and on a missing family.
  - `src/layout.ts` (pure, with injected text measuring)
    - `wrapUnits`: `Intl.Segmenter('am', {granularity: 'word'})` when "am" is supported, otherwise a split on spaces. A unit is a word plus the punctuation and spaces after it. A break is allowed only after whitespace or after the Ethiopic wordspace `፡`, so `።` and `፤` never start a line.
    - `wrapText`: greedy wrapping. A word wider than the box is split between grapheme clusters (`Intl.Segmenter` grapheme granularity) and reported.
    - `fitSingleLine`: shrinks from the start size down to the minimum. Past the minimum it truncates at a grapheme and adds "…".
    - `fitBlock`: at most N lines; shrinks first, then truncates the last line with "…".
    - `repeatToLength`.
  - `src/main.ts` draws a 1080×1920 canvas with labelled dashed boxes. Text sits 16 px inside each box. Boxes are placed top to bottom from their measured heights, and the report flags any overlap with the caption box.
    - (a) Headline, shrink-to-fit in a 900 px box. Starts at 120 px, minimum 40, bold.
    - (b) The paragraph repeated to 227 characters (227 graphemes = 227 code points), wrapped in the 700 px box at 36 px.
    - (c) "ቡና 120 ብር" and "Coffee 120 ETB ቡና".
    - (d) Caption: white fill with a dark outline (`strokeText`, round joins, line width 0.16 × font size), centred, at most 2 lines, starting at 64 px.
    - (e) One long word ("የኢትዮጵያዊነትና" × 4) in a 700 px box. Plain `fillText` is drawn in red and overflows; the wrapper's split is drawn in black.
    - One line drawn with the missing family "No Such Font S4", to show the fallback.
    - Platform UI zones shaded. **Assumed values:** top 160, bottom 420, right 120, left 60 px. These are spike placeholders until the B1 safe-zone constants. The caption box is x 120–960, y 1340–1490; the bottom UI zone starts at y 1500.
    - "Save PNG" uses `canvas.toBlob`. The PNG shows in an `<img>` on the page and is downloaded with an `<a download>` click. A "Copy report" box is included.
  - `src/report.ts`: the report text. It includes:
    - the user agent;
    - each font face's status and load time, plus the `fonts.check` results;
    - whether `Intl.Segmenter` supports "am";
    - each item's font size, its widest measured line against the text area, its ink height against the box, and its exact lines (so breaks can be compared between machines);
    - which items were shrunk, truncated or had a word split.
- Tests: `tests/s4-layout.test.ts` (14) and `tests/s4-report.test.ts` (2). The layout tests use real `Intl.Segmenter('am')` from Node with a fake fixed-width measure.

**Results on this machine** (Windows 11, Claude desktop built-in browser, Chromium 156)
- **Fonts:** all four faces loaded in about 36–39 ms. `fonts.check` is true for the family with Amharic and Latin samples at 400 and 700.
- **`fonts.check` gotcha:** it is also `true` for the missing family. The spec says `check()` returns true when no face in the set matches. **`fonts.check` cannot detect a missing family**; use the `FontFace.status` values (`loaded`) instead.
- **Fallback:** "ቡና 120 ብር" measured 211.0 px in the fallback against 227.0 px in Noto. On screen it shows a different, serif-looking system font. On Windows, the Ethiopic glyphs still appeared because Windows ships an Ethiopic font. A Mac or another PC may fall back differently, so always load the bundled font.
- **Intl.Segmenter** supports "am": yes, in both Chromium 156 and Node 26.
- **Item results:**

| Item | Font size | Widest line / text area | Lines | Changed |
| --- | --- | --- | --- | --- |
| (a) headline | 66 px (natural width at 120 px: 1569 px) | 863.1 / 868 px | 1 | shrunk |
| (b) paragraph | 36 px | 663.8 / 668 px | 8 | — |
| (c) mixed | 60 px | 530.2 / 868 px | 2 | — |
| (d) caption | 64 px | 656.7 / 840 px | 2 | — |
| (e) long word | 44 px | plain `fillText` 986 px against a 700 px box | 2 | split between characters |

- **By eye** (full-size screenshots of the canvas): Ethiopic syllables render correctly with no tofu boxes; `።` and `፤` stay attached to their word; no line starts with punctuation; nothing is cut off; the caption is readable, white with an outline, and sits above the UI zone.
- **PNG:** 1080×1920, 333 KB, shown on the page.
- I fixed three bugs in my own drawing code while checking: boxes overlapping, text alignment leaking between boxes, and text touching box edges. These were not font or line-breaking problems.

**Unfinished / not tested**
- The Mac has not been tested. The "Done when" criterion (same glyphs and same line breaks on both machines) needs the user to run the page on both and compare the "line N:" entries in the two reports.
- I judged glyph correctness by eye only. A native Amharic reader should check the PNG for wrong shapes; I cannot vouch for subtle errors.
- The PNG download was stubbed out during my test so no file landed in Downloads. The real download, the clipboard copy, and the page in Chrome or Edge outside the app were not tried.
- The two extra display fonts for headlines (requirements C4) are not part of S4.

**Unsure**
- The safe-zone numbers are placeholders, not checked against TikTok, Reels or Shorts.
- I chose to split an over-long word between characters. Alternatives are shrinking it or truncating it with "…". This is a product choice for B7 (captions) and the templates.
- Caption limits: I enforced "max 2 lines" and did not enforce "about 32 characters per line" (requirements C3). The caption lines here are 17 and 20 characters.

## Q1. S3 audio proof

**What I built**
- Shared code moved into `src/` (S1 now imports it; S1 behaviour unchanged):
  - `src/export/timing.ts`: frame and sample timestamps in µs. `spikes/s1-export/src/util.ts` now wraps these (same signatures, S1 tests unchanged).
  - `src/export/video-encode.ts`: `h264Config`, `probeVideoConfig`, `encodeFrames` (canvas → VideoFrame → VideoEncoder → `EncodedVideoPacketSource`; queue ≤ 4; every frame closed). This is S1's old `encodeScene` loop. S1's `main.ts` now calls it.
  - `src/export/audio-encode.ts`: `AAC_CONFIG` (mp4a.40.2, 48 kHz, 2 ch, 128 kbps), `probeAudioConfig`, `encodeAudioBuffer` (AudioBuffer → 0.1 s `AudioData` chunks, f32-planar → AudioEncoder; every AudioData closed), `writeAudioPackets` (decoder config on the first packet).
  - `src/media/audio-levels.ts`: peak and RMS in dBFS.
  - `src/media/audio-ducking.ts`: window RMS → voice detection with hold → slew-limited gain curve in dB at 5 ms steps, with lookahead. Q6 builds on this.
- `spikes/s3-audio` (`npm run spike:s3`):
  - Probes AAC on load. If not supported, export is disabled and the report says so. There is no Opus fallback.
  - Test mode uses a generated voice (160 Hz buzz in bursts at 1.5–2.5 s and 3.0–4.2 s), a generated music chord and a 4 ms 3 kHz click centred at exactly 1.000 s. File mode takes your own voice and music files (decoded at 48 kHz).
  - Mixing happens in an `OfflineAudioContext` at 48 kHz stereo. The music goes through a GainNode driven by `setValueCurveAtTime(curve)`. The voice is mono and is up-mixed to both channels.
  - The S1 scene is imported from `spikes/s1-export/src/scene.ts`, except frame 30 (t = 1.000 s), which is solid white.
  - Audio and video packets are fed to one Mediabunny `Output` at the same time (`Promise.all`).
  - After export, the page decodes the MP4 again: the click is found in the audio (first difference, 2 ms energy peak) and the flash in the video (mean luma of frames 0.8–1.2 s). It reports the offset.
  - Video player, "Save MP4" link, Copy report.
- No dependency added.

**Results on this machine** (Windows 11, built-in Chromium 156)
- AAC-LC 48 kHz stereo 128 kbps: **supported**.
- Test mode export: 5 s, total 2.0 s (mix 8 ms, AAC encode 61 ms, 235 packets), 1.75 MB, video avc1.640028, audio mp4a.40.2.
- **Sync: PASS, +0.1 ms.** The click was decoded at 1.0001 s and the flash frame at 1.0000 s. Both tracks start at 0.000 s in the file, so I saw no AAC priming offset. The player reports a length of 5.013 s, because the audio is padded to a whole 1024-sample AAC frame.
- Ducking: voice detected in 52% of windows; music gain reached −12.0 dB.
- Levels: voice peak −9.2 / RMS −21.0 dBFS; music peak −10.5 / RMS −18.2 dBFS; mix with click peak −3.4 / RMS −18.4 dBFS. My first run used a click with peak 0.9, which pushed the mix to +0.6 dBFS. I lowered the click to 0.5.
- The `<video>` element played the file and decoded both audio and video bytes.
- I re-ran the S1 benchmark after the refactor. File sizes matched earlier runs (1.65 / 1.65 / 1.74 MB).

**Not tested**
- The Mac.
- Listening. I did not hear the output, so a human should check that the ducking sounds smooth.
- Real voice and music files (file mode). The real Save download and clipboard were not tried.

**Unsure**
- The ducking threshold, hold and lookahead (see docs/questions.md).
- The test click is added after mixing, so it is not ducked. That is intentional: it is a sync marker, not content.

## Q2. Engine core (B1)

**What changed** (`src/engine/`, exported from `src/engine/index.ts`)
- `context.ts`: `DrawContext` is a structural `Pick` of the Canvas 2D API. Real canvas and OffscreenCanvas contexts satisfy it, and tests pass a recording fake without casts. When a scene needs a new canvas member, add it here.
- `easing.ts`: 17 easings (linear, quad, cubic, quart, sine and expo in in/out/inOut forms, plus `easeOutBack`). Each is clamped, so it returns exactly 0 at 0 and exactly 1 at 1. `EASINGS` maps names to functions, `isEasingName` checks a name, and `OVERSHOOTING_EASINGS` lists the ones that overshoot.
- `tween.ts`: `lerp`, `progress`, `tween(t, spec)`, `keyframes(t, frames)`, and seeded random (`seededRandom` / `randomAt`, mulberry32). All are pure functions of their inputs.
- `scene.ts`: the `Scene<I>` interface `render(ctx, t, inputs)`, plus `frameCount`, `frameTime` and `frameAtTime` (1.000 s maps to frame 30). `createRunner(scene, inputs, timeline)` draws any frame index and throws `RangeError` for an index outside the timeline. It also sets `FRAME_WIDTH/HEIGHT` and `DEFAULT_FPS`.
- `safe-zones.ts`: per-platform margins, **marked UNVERIFIED** (`SAFE_ZONES_VERIFIED = false`), plus `safeRect`, `combinedMargins` and `rectInside`.
- `tests/helpers/recording-ctx.ts`: a fake context that logs every call along with the style state at that moment, and `logHash`.
- Tests (`tests/engine.test.ts`, 47):
  - every easing's endpoints and clamping;
  - monotonicity for every non-overshooting easing (1001 samples);
  - tween, keyframe and seeded-random checks;
  - frame and time mapping;
  - determinism: frame 45 drawn twice gives the same log; frame 45 drawn after frame 90 matches the first; frames 45 and 46 differ; a stateful "leaky" scene is caught;
  - safe-zone sanity checks.

**Unfinished / unsure**
- Build brief B1 asks for an identical *pixel* hash on an OffscreenCanvas. Vitest runs in Node, which has no canvas, so this task checks determinism at the draw-call level. The real-pixel check will be on the Q4 gallery page.
- The safe-zone values are guesses (see docs/questions.md).

## Q3. Manifest, registry and cafe-promo-01 (B2)

**Dependency added:** `zod` 4.6.7 (MIT). It validates template manifests and, in Q6/Q7, music manifests and project files, with readable errors (`z.prettifyError`). The API was checked against the installed typings (`strictObject`, `discriminatedUnion`, `superRefine`, `safeParse`, `prettifyError`).

**What changed**
- **Moved** `spikes/s4-text/src/layout.ts` to `src/engine/text/layout.ts`, as the queue allows. The spike file now only re-exports it. `tests/s4-layout.test.ts` imports from the new path; all 14 tests are unchanged and pass.
- `src/engine/text/fit.ts`: `fitText(text, spec, measure)` fits text into a measured box. Shrink in 2 px steps keeping whole words, then either shrink further (`overflow: 'shrink'`, never loses characters) or truncate at a word boundary with "…". A word is split only when `wordSplit` is true.
- `src/engine/fit.ts`: `coverSource` (cover crop with focus point and zoom) and `containRect`.
- `src/templates/manifest.ts`: zod schema with strict objects, so typos fail. Media, image and text slots form a discriminated union. Text slots need a `fit` box. Fixed 1080x1920 at 30 fps. Theme colours are `#rrggbb`. Duplicate slot keys are rejected. `parseManifest` returns `{ ok, manifest | error }`.
- `src/templates/types.ts`: `MediaHandle` (a synchronous `draw(ctx, t, src, dst)` that keeps scenes pure; the preview and the exporter make sure the frame is ready), `TemplateInputs`, `emptyInputs` and `exampleInputs`.
- `src/templates/registry.ts`: `buildRegistry` (pure: pairs `*/manifest.json` with `*/scene.ts` by folder, checks that id matches folder, and collects per-template errors without dropping good templates) and `loadRegistry` (Vite `import.meta.glob`, eager).
- `src/templates/form.ts`: `manifestToFormFields`. For each field it produces the kind, label (humanised key), hint, file `accept` string, `tel` input mode for phone, multiline when maxLines > 1, and the maxChars hint.
- `src/templates/cafe-promo-01/`:
  - `manifest.json`: 4 clip slots, headline, price, logo, phone; slide transition.
  - `layout.ts`: pure element positions inside the combined safe rectangle.
  - `scene.ts`: clips with a slide transition, scrims, headline, price pill, phone bar, and an end card with the logo. It has the empty-slot fallbacks described in docs/questions.md. Videos are never asked for a time past their end. Clip time is continuous through transitions.
  - `sample/inputs.json`: English, Amharic and long text.
- Tests (`tests/templates.test.ts`, 28):
  - schema rejections;
  - registry, including broken templates and Windows paths;
  - form fields;
  - text fitting: long English headline, an over-long Amharic word never split, `፤` never starting a line, a long phone number shrunk and not cut;
  - layout inside the safe zone for English, Amharic, long and 200-character text, and no overlap on the end card;
  - scene: all slots empty (no text, no media, full-frame background); text only; two of four clips; a 5 s video in a 26 s slot; continuous clip time through a transition; end card with and without a logo; long and Amharic text; frame 45 before and after frame 90; balanced save/restore.

**Unfinished / unsure**
- I have not looked at the template in a browser yet. The Q4 gallery page will show it. All checks so far use the recording context with a fake fixed-width font.
- Real video and photo handles (decode + frame cache) do not exist yet; tests use fakes. That belongs to the media/preview work (B3/B4).
- Manifest field differences and template timing choices are listed in docs/questions.md.

## Q4. Motion library part 1 and gallery

**What changed**
- `src/motion/` (all pure functions of progress 0..1; motion is returned as data and applied by small drawing helpers):
  - `layer.ts`: `LayerState` (visible, alpha, dx, dy, scale, clip) and `drawLayer`.
  - `transitions.ts`: cut, crossfade, slide in 4 directions, zoom push, wipe (4 directions). Each has a `TRANSITIONS` entry with a duration range inside 0.2–0.6 s. Also `transitionState`, `drawTransition` and `isTransitionId`.
  - `text.ts`: text-in animations fade up, typewriter (by grapheme, so Amharic syllables are counted correctly), word-by-word pop (by wrap unit, so `፤` stays with its word), slide mask and scale bounce. Also `textUnits`, `unitStates` and `drawTextIn`.
  - `camera.ts`: slow zoom in and out, and pan left and right (`cameraState`, `cameraSource`; the crop always stays inside the photo).
- The manifest's `transition` is now `{ id, duration }`, using the motion ids. cafe-promo-01 uses `slide-up` and calls `drawTransition` from the motion library; its local transition code is gone.
- `DrawContext` gained `setLineDash`.
- **Moved** `spikes/s4-text/src/fonts.ts` to `src/app/fonts.ts`; the spike re-exports it.
- Gallery: `src/app/motion-gallery/` (`npm run gallery`).
  - Every transition, text animation and camera move loops a 2 s preview at 1/6 size. A "Freeze previews at" slider holds them at one moment.
  - A live cafe-promo-01 preview has text fields, English / Amharic / long / empty samples, 4, 2 or 0 generated clips, a transition dropdown, a logo toggle, the safe-zone overlay, play/pause and scrub.
  - A **real-pixel determinism check** draws frame 45 on a 1080x1920 OffscreenCanvas, again, and again after frame 90, and compares FNV hashes of `getImageData`.
- Tests (`tests/motion.test.ts`, 38):
  - every transition shows only A at p=0 and only B at p=1, and clamps progress;
  - slide directions, and the two pictures stay edge to edge;
  - crossfade is monotonic;
  - wipe area grows in all 4 directions;
  - cut switches at the midpoint;
  - draw order (zoom push draws B underneath);
  - every text animation shows nothing at p=0 and everything at p=1;
  - Amharic grapheme and word units; typewriter never hides a unit again; scale bounce overshoots;
  - `drawTextIn` draws every unit and balances save/restore;
  - camera crops stay inside a 4032x3024 photo at the 9:16 ratio; zoom and pan directions are correct.
  - One test caught a real rounding bug: zoom push ended at scale 0.9999999999999999 instead of 1. Fixed.
  - The cafe "continuous clip time" test now expects the incoming clip's first drawn frame at local 1/30 s, not 0: at p=0 the motion library does not draw a layer that is fully off-screen. The time still advances exactly 1/30 s per frame.

**Checked in the built-in browser** (Chromium 156)
- All 4 font faces loaded.
- Frozen at the middle of each transition, the pictures looked as intended. Text animations were partly in at 0.6 s, with Amharic included.
- cafe-promo-01 by eye: at 9 s with English text and 4 clips; at 20 s with long text (headline cut at a word with "…"; the phone bar and price shrank); and on the end card with long and with Amharic text (logo, `ሰላም ካፌ፤ ትኩስ / ቡና በየቀኑ`, `120 ብር`, phone). Everything sat inside the safe box.
- Determinism with real pixels: frame 45 gave the same hash three times, with clips (`a6fa5762`) and without (`a93b9fe5`).
- No console errors.

**Unfinished / unsure**
- The price "1,250.00 birr per person" shrinks to a small size because `overflow: shrink` never cuts. It may be better to limit the price length in the form. This is a product decision.
- I did not re-open the S4 page in a browser after moving `fonts.ts`. It type-checks, and the re-export is one line.
- Text-out animations and the other v1 transitions (whip pan, glitch, shape reveal) are not built.

## Q5. Captions (B7 without the editor UI)

**What changed** (`src/captions/`, exported from `index.ts`)
- `model.ts`:
  - zod schemas for word, cue and track (`version: 1`, language am/en/mixed, style, cues with optional word timings);
  - `cueAt`, `nextCueId`, `sortCues`;
  - `cueWords`: provider words, or times derived from grapheme counts per wrap unit;
  - `wordIndexAt`;
  - limits: 2 lines, about 32 characters per line, minimum cue 0.3 s.
- `edit.ts`:
  - `cuesFromTaps`: keyboard timing. Type the lines, tap a key as each one starts.
  - `setCueText` keeps the times (C2). `setCueTimes` is the "drag" case.
  - `splitCue` splits at a word boundary at that word's start time. `mergeWithNext`. `shiftCues` moves cues from a time on and never goes below 0.
  - `validateTrack` errors: empty text, bad times, overlap, past the end. Warnings: shorter than 0.3 s, long lines, more than 2 typed lines.
- `io.ts`:
  - JSON export/import, validated, with readable errors.
  - SRT export (CRLF) and import. Import tolerates a BOM, LF or CRLF, `.` or `,` before milliseconds, missing indexes, position hints and `<i>/<b>/<font>` tags.
- `styles.ts`:
  - the five styles: plain, bold bottom (outline), word highlight (spoken word in `#f5b301`, popped 8%), boxed (dark rounded box per line), karaoke (dim words fill with the highlight colour as they are spoken);
  - `layoutCaption`: max 2 lines inside the safe zone, above the bottom UI zone;
  - `drawCaptions(ctx, track, t, font)`.
- `provider.ts`: the `CaptionProvider` interface (manual, cloud or local; `requiresNetwork`; optional `transcribe`). Only `manualProvider` exists; it builds a track from typed lines and taps, offline.
- Gallery: a "Caption styles" row.
- Tests (`tests/captions.test.ts`, 30):
  - cue lookup, derived word times, karaoke fill;
  - keyboard timing (max length, untapped lines, sorting);
  - each editing operation, including an Amharic split at a word and shifting below 0;
  - validation errors and warnings;
  - SRT time format, Amharic SRT round trip, messy SRT, JSON round trip with words, bad JSON;
  - for each of the five styles and four texts (short, Amharic with ፤, 200 characters, one over-long Amharic word): at most 2 lines, inside the safe zone, above the bottom UI zone;
  - each style draws, balances save/restore and is deterministic;
  - nothing is drawn between cues; word highlight colours only the spoken word; karaoke fills only spoken words.

**Checked in the built-in browser**: I rendered all five styles at 1080x1920 with an Amharic and Latin cue using the bundled font (bottom 280 px crop) and looked at them. The glyphs look right, the outline and box styles are readable, the highlight sits on the current word, and karaoke fills the spoken words.

**Unfinished / unsure**
- No editor UI (list view, key-tap screen); that is B3/B7. The 3-minute acceptance test cannot run yet.
- When a provider's word list does not match the drawn words (for example after a long word is split), highlighting falls back to times derived from the text.
- Decisions are listed in docs/questions.md.

## Q6. Audio logic

**What changed**
- `src/media/audio-ducking.ts` (from Q1) is unchanged. Its behaviour now has more tests.
- `src/media/mix-plan.ts`:
  - zod schemas for a mix plan and its tracks. Roles are voice, music, clip and effect. A source is a relative file or a clip slot. Each track has start, offset (trim), duration, gain −60..+12 dB, fade in/out, muted (A6) and `duckUnderVoice`.
  - The ducking settings are limited to 10–14 dB (A4).
  - `loudnessTargetLufs` defaults to −14. It is not applied yet.
  - Validation rejects duplicate ids, a track that starts after the video ends, and a voice track that ducks.
  - Helpers: `trackEndS` (trim to source and video), `trackGainAt` (volume × fades) and `trackGainCurve` (volume × fades × ducking at 5 ms steps, ready for `setValueCurveAtTime`, the same call S3 uses).
- `src/media/music-library.ts`: library manifest schema. A licence note is required, along with commercial use and attribution text when attribution is required. Paths are normalised and must be relative, and ids are unique. Also `findTracks` (by mood and minimum length) and `IMPORTED_AUDIO_WARNING` (A2).
- `src/project/paths.ts`: `normaliseRelativePath`. Backslashes become `/` and `.`/`..` are resolved. It rejects drive letters, leading slashes, UNC paths, URLs, paths that escape the folder, and characters Windows forbids. Q7 uses it.
- Tests (`tests/audio-logic.test.ts`, 15):
  - ducking: drops by exactly 10, 12 and 14 dB while voice is active (already down at speech start because of lookahead) and recovers to 0 dB; never above 0 dB; with choppy speech, no 5 ms step is faster than the attack/release limits; quiet room noise (about −53 dBFS) does not duck;
  - mix plan: defaults, rejections, trimming, fades, mute, and a combined curve (−6 dB track → −18 dB under voice → back to −6 dB);
  - music library: a valid track with a Windows path normalised; missing note, missing licence, non-commercial and missing attribution rejected; absolute and `..` paths rejected; duplicate ids rejected; mood and length search.

**Unfinished / unsure**
- Loudness normalisation, the real library and its licences, and wiring the mix plan into the preview and export (B8) are not done. See docs/questions.md.

## Q7. Project files

**What changed** (`src/project/`, exported from `index.ts`)
- `paths.ts` (from Q6): `normaliseRelativePath` and `isRelativePath`.
- `schema.ts`:
  - `project.json` zod schema with `version: 1`, name, templateId, `createdAt`/`updatedAt` (ISO), optional brand kit, media list (id, relative path, kind, optional size and length), slots by key (`media` with focus and trim, or `text`), transition, caption track (Q5 schema) and mix plan (Q6 schema).
  - Paths are normalised on parse, so a Windows `media\clip.mp4` is stored as `media/clip.mp4`. Absolute paths, URLs and `..` escapes are rejected, including in mix-plan file sources.
  - Checks unique media ids and that slots and the brand logo point at known media.
  - `newProject`.
- `migrate.ts`: `migrateProject`, with a step table `MIGRATIONS` (empty for now; the comment shows where 1 → 2 goes). It rejects a missing version, and rejects a newer version with "saved by a newer version of the app … Update the app to open it."
- `storage.ts`:
  - The `ProjectStorage` interface; `MemoryStorage` (tests); `FolderStorage` on a minimal File System Access interface; `folderStorage(handle)` takes a real `FileSystemDirectoryHandle`, so the compiler proves the real type fits.
  - Writes use `createWritable` + `close`, which replaces the file only on close.
  - Every path goes through `normaliseRelativePath`, so storage cannot write outside the folder.
- `save-load.ts`: `serialiseProject` (validate, normalise, stable 2-space JSON), `parseProjectText` (BOM tolerant, migrate, validate), `saveProject(storage, project, now)` (now is a parameter for testability) and `loadProject`.
- Tests (`tests/project.test.ts`, 13):
  - path normalising and rejection (11 bad cases including UNC, `file://` and `?`);
  - save → load round trip equal, and re-serialising gives identical text;
  - createdAt kept and updatedAt moved;
  - Windows paths stored with `/`;
  - absolute paths rejected in media and mix;
  - newer version rejected with the message;
  - broken JSON, missing version and unknown media id rejected;
  - migration steps run in order, and a missing step is reported;
  - `FolderStorage` on a fake folder (sub-folders created, missing files report false, `..` refused).

**Checked in the built-in browser**: `folderStorage` on a real OPFS `FileSystemDirectoryHandle`. Save → load was equal. `media\clip-01.mp4` was stored as `media/clip-01.mp4`, the Amharic text survived, sub-folders were created, and a missing file reported false. I deleted the OPFS test folder afterwards.

**Unfinished / unsure**
- Not tried with a real `showDirectoryPicker` folder on disk (the built-in browser has no picker) or by copying a folder between machines.
- Copying media into the project folder on import is not built (B9).

## Q8. `npm run check` and README

**What changed**
- `package.json`: new `check` script (`npm run typecheck && npm test`). Scripts are reordered (dev, build, typecheck, test, check, gallery, spikes).
- `README.md`: setup (Node.js 22.12 or newer, because Vitest 5's `engines` field needs it; tested with Node 26.13), a command table (check, typecheck, test, gallery, the four spikes, dev, build), what each page shows, a folder map, how templates are added, the key rules including "commit after every finished task", and a note that there are deliberately no lint or format tools.
- No lint tools added.

**Checked**: `npm run check` passes (12 files, 217 tests). `npm run build` also passes; it builds only the placeholder app into the git-ignored `dist/`. CLAUDE.md and .github/copilot-instructions.md are still identical.

## Q9. Final status and questions

- `docs/status.md` rewritten:
  - where to resume;
  - a table with one row per task (Task 0, S1–S4, Q1–Q9: state, tests added, what a human still has to check);
  - the test total (217) and the machine everything ran on;
  - 8 unverified assumptions in the code;
  - what is not started.
- `docs/questions.md` reordered by priority (1 = affects the most work): safe zones, ducking, manifest fields, measured text slots, captions, cafe-promo-01 timing (now also the long-price note), music library, project files, motion details, S3 file mode. Each has a "Why it matters" line.
- The queue stops here as instructed. Nothing pushed.

## Q10. Safe-zone presets

**What changed**
- `src/engine/safe-zones.ts` was rewritten around named presets held as data (`SAFE_ZONE_PRESETS`):
  - universal: top 288, bottom 672, left 120, right 192;
  - tiktok: 240 / 660 / 120 / 120, plus a blocked right rail 180 px wide from y = 840 to the bottom;
  - reels: 270 / 670 / 65 / 120;
  - shorts: 288 / 672 / 48 / 192;
  - messaging: 60 on every side.
- The code records `SAFE_ZONE_SOURCE`: "Third-party measurements of platform UI templates, not official pixel values. Recorded 2026-12-15."
- New helpers: `DEFAULT_SAFE_ZONE = 'universal'`, `safeRect(preset)`, `rectIsSafe` (inside and clear of blocked rects), `rectsOverlap`, `coveredRects` (for overlays). The old `SAFE_MARGINS`, `PLATFORMS` and `SAFE_ZONES_VERIFIED` were removed.
- cafe-promo-01 now lays out in the universal zone (768 x 960 at x 120, y 288). The old area was 880 x 1220, so:
  - headline fit width 820 → 720 and phone 720 → 660 in its manifest;
  - headline top +24; price pill 400 px above the zone bottom; phone 140 px above it;
  - end card: logo 300 → 240 at the top of the zone, gaps 60 → 40, headline at +160 when there is no logo.
- Captions now use the universal zone too (text width 688 px, bottom 24 px above y 1248).
- The gallery overlay draws the universal preset's covered areas.
- New tests (`tests/safe-zones.test.ts`, 10):
  - the exact preset numbers;
  - default = universal = 768 x 960;
  - a box inside TikTok's margins is still blocked by the rail;
  - the cafe text boxes (clip phase, end card with and without logo) and every caption style's area are inside the universal zone with English, Amharic and a 360-character headline, including captions drawn by the real `drawCaptions`.
- Three old engine tests were rewritten and two test files point at the universal rect. Old and new expectations are listed in docs/status.md.

**Checked by eye** in the gallery: English at 9 s, long text at 20 s, and the end card with long and with Amharic text all sit inside the dashed universal box.

## Q11. Review notes and word-timing fallback test

- docs/status.md now shows the exact diff of the Q3 test changed in Q4, with a plain explanation. The test itself was not touched.
- New tests in `tests/captions.test.ts` (5) cover `wordsForLayout` when the provider's words do not match the drawn words: too few, too many, 12 words in 0.3 s, and one over-long Amharic word that is split when drawn. The estimated times must start exactly at the cue start, end exactly at the cue end, be contiguous and strictly increasing, and give every word a positive length. A fifth test checks that matching provider words are kept.
- **Bug found and fixed:** the over-long-word case failed because the old rule compared only the word *count*. `src/captions/model.ts` gains `estimateWordTimes(units, start, end)`, which `cueWords` now uses. `src/captions/styles.ts` › `wordsForLayout` now uses provider times only when count and text match, and otherwise estimates over the drawn pieces.

## Q12. Manifest docs and answered questions

- docs/manifest.md is now generated from the zod schema by `src/templates/manifest-doc.ts` (uses zod's `z.toJSONSchema(manifestSchema, { io: 'input' })`). Each field has its path, type, required or not, default, constraints, one example and a short meaning. Examples come from cafe-promo-01's manifest, with a small fallback list for fields that template does not use.
- Field descriptions were added to the schema with `.describe()`; validation is unchanged.
- `npm run docs:manifest` rewrites the file (`scripts/update-docs.mjs` sets `UPDATE_DOCS=1` without shell-specific syntax). `tests/manifest-doc.test.ts` (4) fails when docs/manifest.md is stale and checks that every field, slot kind, required flag and default is documented.
- New dev dependency: `@types/node` — the doc test reads and writes docs/manifest.md with `node:fs`; referenced only from that test file.
- docs/questions.md: questions 1–5 marked answered with the decisions of 2026-12-15 (universal safe zone by default; ducking tuned by ear within 10–14 dB; the code's schema is the source of truth; text limits by measured width and lines; headlines shrink and never split a word, captions shrink to a minimum then may break between characters).
- **Behaviour change for answer 5:** `fitText` used to give captions (`wordSplit` + `truncate`) straight to `fitBlock`, which broke a too-wide word at full size. It now tries whole words from maxPx down to minPx first and breaks a word only at minPx. New `tests/text-fit-rules.test.ts` (4). No existing test needed changing.

## Q13. S2 findings and decision gate

- New docs/s2-findings.md: the S2 numbers already recorded (4K seek mean 83.5 ms, p95 130 ms; sequential 132 fps; 1080p seek ~51–54 ms, 226–408 fps; JS heap peak 135–174 MB; decoder/GPU memory not measurable from a page), what they mean for scrubbing, playback and export, and six risks (synthetic 1 s key-frame clips, no Mac run, no HEVC, run-to-run variation, 4K scrub p95 at the line, unknown GPU memory). The S2 page was not re-run: the notes held real numbers.
- The decision rule is code: `src/media/proxy-policy.ts` (`PROXY_THRESHOLDS` marked as the user's proposal, `decideProxyPolicy`, `isAbove1080p`, `previewUsesProxy`, `CURRENT_PROXY_POLICY`), tested in `tests/proxy-policy.test.ts` (4).
- Result: **proxies are optional** on this machine and are used only for clips above 1080p, behind a setting. Recorded in docs/status.md.

## Q14. Media model and probing (B4 part 1)

- `src/media/model.ts` (pure): `MediaItem`, `MediaInfo` (video/image/audio), `Decodability` with typed reasons (`no-webcodecs`, `unreadable-file`, `no-track`, `unknown-codec`, `unsupported-codec`, `unsupported-file-type`) and plain messages (HEVC gets a "convert to H.264 / iPhone Most Compatible" hint), `displaySize` for rotation, `mediaKindOf`, `meanLuma`, `qualityWarnings` (horizontal, too short, very dark, very large; thresholds in `WARN`), `toProjectMediaItem` (saves the displayed size).
- `src/media/trim.ts`: `Trim {inS, outS}`, `validateTrim`, `defaultTrim`, `clampTrim` (always valid, keeps the point not moved), `snapToFrame`.
- `src/media/hash.ts`: SHA-256 content hash; whole file up to 16 MiB, otherwise size + start/middle/end 4 MiB samples (safe for the 8 GB Mac; question 11).
- `src/media/cache.ts`: `MediaCache` keyed by hash under `media-cache/<hash>/<name>` in OPFS (`openOpfsCache`, clear error where OPFS is missing); `MemoryDirectory` for tests; rejects names that could leave the folder.
- `src/media/decodable.ts`: `VideoDecoder/AudioDecoder.isConfigSupported` with the decoder config read from the file, injectable for tests.
- `src/media/probe.ts` (browser): Mediabunny probe for duration, coded and displayed size, rotation, fps (packet rate), codec and codec string, HDR, audio; images via `createImageBitmap` with EXIF orientation; three sampled frames for darkness (every sample closed); `createMediaItem` hashes, uses the cached probe when present (decodability re-checked from the codec string), and never throws for a bad file.
- Tests: `tests/media-model.test.ts` (22).
- Browser check: new page `npm run media-check` (`src/app/media-check/`). Generated files: rotated portrait (640x360 + 90° → 360x640), landscape, dark, 0.5 s, PNG, a text file, a broken MP4, and an HEVC clip encoded on this machine. **8 of 8 passed, OPFS cache round trip PASS.** This Chromium on the ZBook decodes HEVC (Main and Main10 4K report supported), so the "cannot decode HEVC" path is covered only by unit tests.
- Real phone clips would be much better here: recorded as question 13.

## Q15. Proxy generation (B4 part 2)

- `src/media/proxy-spec.ts` (pure): `PROXY_SPEC` (fit 720x1280, key frame every 0.25 s, 4 Mbps; question 14), `proxySize`, `proxyEntryName` (includes size and key-frame interval), `DEFAULT_PROXY_SETTINGS` (off, because Q13 made proxies optional), and **`chooseSource(item, purpose, settings, policy)`** — the single place that picks proxy or original. Export always gets the original. Also worker message guards.
- `src/media/proxy.worker.ts`: a module Web Worker that uses Mediabunny's `Conversion` (documented API in the installed 1.66.7 types: `Conversion.init`, `onProgress`, `execute`, `cancel`, `ConversionCanceledError`; WebCodecs decode → resize → H.264 encode). Rotation is baked in (`allowTransformationMetadata: false`), audio discarded. Reports progress, cancels, and returns a clear error when the clip cannot be converted.
- `src/media/proxy-client.ts`: `generateProxy(item, file, cache, {onProgress, signal})` runs one worker per job, stores the MP4 in the OPFS cache under the item's hash, reuses an existing proxy; `resolveMediaSource` returns the blob to decode (proxy for preview when chosen and ready, otherwise the original, with a note).
- Tests: `tests/proxy.test.ts` (8).
- Browser check (`npm run media-check` › "Run proxy check"): a generated 2560x1440 clip with a 90° flag → proxy 720x1280, rotation 0, 3.0 s, H.264, 12 key frames in 90 frames, 222 KB, made in 2.3 s; 92 progress events; the main thread's largest timer gap during the job was 25 ms; second call reused the cache; preview got the proxy and export the original; cancel after the first progress gave "canceled" and left no cache entry. **15 of 15 passed.**
- Not checked: the proxy's picture was not compared by eye with the original (orientation is checked only through the reported size and rotation).

## Q16. Auto-fit and focus point (B4 part 3)

- New `src/engine/autofit.ts` (pure, exported from `src/engine`): `SourceGeometry` (coded size + rotation), `shownSize`, `clampFocus` (NaN → centre), `clampRect`, `planFit(src, {mode, focus, zoom, frame})` → `FitPlan`:
  - `cover`: a 9:16 crop of the shown picture, placed on the focus point and clamped inside the source; `zoom` > 1 crops further in.
  - `blur`: the whole picture contained and centred, plus a cover-filled background copy drawn 48 px past every frame edge (so the blur does not pull in dark edges), blurred 48 px and dimmed 35 % (`BLUR_BACKGROUND`, my choice).
  - `displayRectToCoded` / `codedPointToDisplay` convert between shown and stored pixels for 0/90/180/270; `drawPart` / `drawFitted` draw stored pixels (VideoFrame, ImageBitmap) with the rotation applied through the canvas transform, using only `DrawContext`.
- Builds on the Q2 `coverSource` / `containRect` in `src/engine/fit.ts` (unchanged).
- Tests: `tests/autofit.test.ts` (32): landscape, portrait, square, rotated 90/180/270, a 12000x1000 panorama, a 300x8000 strip and a 16x9 tiny source, focus at and beyond the edges (and NaN), zoom, rotation mapping for all four rotations, and an affine fake context that checks every stored pixel lands where the shown picture has it.
- Not yet used by cafe-promo-01 (it keeps its Q3 drawing); the editor (Q18) and the export (Q17) use `planFit`.

## Q17. Export pipeline in a worker (B5)

- `src/export/export.worker.ts` (module Web Worker): checks H.264 (`pickH264Config`, new in `video-encode.ts`) and AAC support first and fails with a plain message if missing; loads the template from the registry and the bundled fonts into the worker's font set; opens the media; encodes the audio; renders frames with the scene runner on an `OffscreenCanvas` 1080x1920 and encodes H.264 chunk by chunk (key frame at each chunk start), posting packets back per chunk; supports cancel.
- Each frame is rendered twice: once into the new `NullContext` (`src/engine/null-context.ts`) with recording handles to learn which media times the scene needs, then those frames are decoded (async) and the frame is drawn for real. Scenes stay synchronous and pure.
- `src/export/frame-sources.ts`: video handles read in order with Mediabunny's `VideoSampleSink` (restart on a backward or >2 s jump), draw with the Q16 `drawPart` (rotation applied), and close every `VideoSample` and `VideoFrame`; image handles use `createImageBitmap` with EXIF orientation.
- `src/export/exporter.ts` (main thread): `runExport(spec, audio, {signal, onProgress, maxAttempts, …})` keeps finished chunks, retries a failed attempt from the first unfinished chunk (only if the encoder config is identical, `canReuseChunks`), muxes the MP4 with Mediabunny (`EncodedVideoPacketSource('avc')`, `EncodedAudioPacketSource('aac')`, fast start), and returns the file plus an `ExportLog` (per-phase and per-chunk timings, attempts, reused chunks, open/close counts of VideoFrames, AudioData and decoded samples). `formatExportLog` gives the text.
- `src/export/mix-render.ts`: renders a Q6 mix plan with `OfflineAudioContext` on the main thread (voice pass first, then all tracks with volume × fades × ducking); `silentAudio` when the project has no mix, so every MP4 has an audio track. `audio-encode.ts` gained `encodeAudioChannels` (AudioBuffer does not exist in workers) with an AudioData counter; `encodeAudioBuffer` now calls it.
- `src/export/project-inputs.ts`: `buildExportSpec(project, manifest, files, {durationS})` — slots, trims, focus, text (blank = empty), brand theme and logo, clear errors for a missing file or a sound file in a picture slot.
- `src/export/queue.ts`: `ExportQueue` — one running, others waiting, cancel waiting or running, progress, `whenFinished`.
- `src/app/fonts.ts`: `loadFonts` works in a worker too (`fontSet()`); **bug found:** `fonts.ready` never resolves in a Chromium worker, so it is awaited only in a page (every face is already awaited with `load()`).
- `src/app/generated-media.ts`: shared generated clips, images, voice and music for browser checks (media-check now imports it).
- Tests: `tests/export-pipeline.test.ts` (13): chunks, resume rule, close counts, log text, message guards, queue order/cancel/progress, project → spec.
- **Automated browser test:** new dev dependency `@playwright/test` 1.66.0 — needed to drive a real browser for the export test; it runs the browser already installed (`channel: 'msedge'` on Windows, `'chrome'` elsewhere, override with `BROWSER_CHANNEL`), so no browser was downloaded. `npm run test:browser` starts `src/app/export-check` (also usable by hand: `npm run export-check`) and runs `tests/browser/export.spec.ts`:
  1. 5 s cafe-promo-01 project from generated media (rotated clip, landscape clip with trim, photo, logo, Amharic + English text, voice + ducked music): MP4 1080x1920, video 5.00 s, audio 5.01 s (AAC frame rounding), `avc1.*` + `mp4a.40.2` stereo 48 kHz, 150 packets, key frames at 0/2/4 s, all 150 frames decode, every VideoFrame/AudioData/sample closed. Export took 2.1 s (75 frames/s).
  2. Retry: attempt 1 fails at frame 75; attempt 2 reuses chunk 0 and produces a complete 150-frame file.
  3. Cancel after 10 % → "canceled", everything closed.
  4. Queue of 2 exports runs one at a time.
  **4 of 4 passed** in headless Edge 159. Also run by hand in the built-in browser: same results; the page's main-thread timer gap stayed at 32 ms during an export; a frame at 2 s showed the rotated clip upright and the Amharic headline in Noto Sans Ethiopic.
- Not tested: the "no H.264/AAC encoder" message (needs a browser without them); real phone clips; exports longer than 10 s (Q23).

## Q18. Editor screen (B3)

- `src/app/editor/store.ts`: one typed store (`EditorState`, `EditorAction`, pure `editorReducer`, `createStore` for `useSyncExternalStore`). Holds the project, probe status per media id, playhead, playing, safe-zone preset, proxy setting, selected clip, export and save status, a revision counter and a notice. `exportBlockers(state, exportSupported)` lists plain reasons why Export is disabled (export running, browser cannot export, empty required slot, used file not loaded / still being read / unusable).
- `src/app/editor/timeline.ts`: the clip strip is the template's media slots in manifest order. `appendClip` fills the first empty slot, `moveClip`/`removeClip` keep clips packed in order (so the next slot fills next), `trimClip` validates with the Q14 trim rules and stores `trimStartS`/`trimEndS`; `stripEntries` pairs each slot with its clip and the time window the scene shows it in.
- Templates may report those windows: `TemplateScene.clipWindows?(inputs)` (new, optional); cafe-promo-01 implements it from its existing `activeClips`.
- `project.json` slot media values gained optional `trimEndS` (schema, export spec, worker and frame sources honour it). Old files still load (field is optional).
- `src/app/editor/preview-engine.ts`: draws preview frames at half size with the same scene code as the export (NullContext pass → decode the needed frames → draw), only the newest request is drawn, so scrubbing never queues. Uses the Q15 `resolveMediaSource` (proxy when enabled and the clip is above 1080p). Draws the safe-zone overlay (preview only).
- `src/app/editor/services.ts`: files, media cache, project folder (OPFS `projects/current`), import + probe, autosave through the Q7 `saveProject`, export through the Q17 `ExportQueue` + `runExport` (mix rendered with the Q6/Q17 code, silence when there is no mix).
- `src/app/editor/Editor.tsx` + `editor.css` (plain CSS, no UI library): media bin left (import button, drag-and-drop, warnings, add to strip, remove), 9:16 preview centre (play/pause, scrub, time, safe-zone dropdown), slot panel right generated by `manifestToFormFields` (text with `dir="auto"` and `lang`, logo picker, filled clip slots, focus sliders for the selected clip, proxy checkbox, Export with progress, cancel, download link and log), clip strip bottom (windows sized by time, playhead, click to seek, drag or ◀ ▶ to reorder, remove, trim in/out fields that commit on Enter or blur). Space plays/pauses, ← → step one frame (ignored while typing in a field).
- `src/app/main.tsx` now opens the editor (`?template=<id>`, `?fresh` ignores the saved project, `?test` shows "Add generated test media" and exposes `window.editor`).
- Tests: `tests/editor-store.test.ts` (17).
- Browser check (built-in browser, generated media): 4 files probed (landscape warning shown); 3 clips added fill clip1–3 in order, clip4 shows empty; Amharic headline renders in the preview; → → stepped 2 frames; Space played ~1 s and paused; ◀ ▶ reorder swapped clips 1 and 2; trim in 1.00 / out 3.25 stored; Export (30 s) finished in about 8 s, 5.0 MB, 1080x1920, 30.0 s, and the frame at 12 s showed the moved clip upright with the Amharic headline; reload restored the project from OPFS with Export disabled and the reasons listed; re-adding the files re-linked them and enabled Export.
- Decisions recorded as questions 16 (media files not copied into the project folder yet) and 17 (no preview audio; one project in OPFS).

## Q19. Startup checks and diagnostics (R9)

- `src/app/startup/checks.ts` (pure): `Capabilities` (everything injected), `parseBrowser` (client hints first, then the user-agent string), `runStartupChecks` → one `CheckResult` per check (pass / fail / warn / info, required flag, detail, plain-language fix): browser and version, WebCodecs, H.264 encode, AAC encode, HEVC decode, File System Access, OPFS (write, read back, delete), bundled fonts by **per-file `FontFace.status`** (not `document.fonts.check`), memory (`deviceMemory`, `performance.memory` when present). A probe that throws becomes a fail (or warn) with its error text. `exportAllowed` / `exportBlockReasons`; `diagnosticsReport` (plain text: version, time, user agent, every check with fixes, extra lines, recent log); `DiagnosticsLog` (last 200 lines).
- `src/app/startup/browser-capabilities.ts`: the real probes (reuses `pickH264Config`, `probeAudioConfig`, `loadFonts`), `copyText` (clipboard, falls back to `execCommand('copy')`, and the screen then shows the text to copy by hand).
- `src/app/startup/StartupScreen.tsx` + `startup.css`: the start screen with the list, a red box saying export is off and why, "Open the editor", "Copy diagnostics", "Check again".
- `src/app/main.tsx`: the start screen opens first (skip with `?skipchecks`); the editor gets `exportSupported` from the checks, so a failed required check disables Export with "This browser cannot export video (see the startup checks)"; the editor header has "Checks and diagnostics". Window errors, unhandled rejections, template load errors, failed checks and export results go into the diagnostics log. Test mode only: `?test&fakefail=<check id>` makes one probe fail, to see the blocked screens.
- Tests: `tests/startup-checks.test.ts` (11).
- Browser check (built-in browser, Chromium 156 on the ZBook): all required checks pass; H.264 `avc1.640028`; HEVC readable; folder picker not available in the built-in browser (warning); OPFS passes; 4 font files loaded; memory "about 32 GB, heap limit 4192 MB". "Copy diagnostics" wrote to the clipboard. With `fakefail=aac-encode` the screen shows the fail and fix, and the editor's Export is disabled with the reason.
- Decision recorded as question 18. In dev, React StrictMode runs the check effect twice, so a failed check is logged twice; production builds log it once.

## Q20. Templates gallery and brand kits (B9)

- `src/brand/kit.ts`: brand kit model (`brandKitFileSchema`: client name, logo, primary and secondary colour, font from `BUNDLED_FONT_FAMILIES`, phone, address line, dates), `validateDraft` (plain messages per field), `kitIdFor` (slug, unique; Amharic names → `kit`, `kit-2`…), `logoFileName`, `draftToKit` / `kitToDraft`, **`projectFromKit`** (explicit prefill rule, question 19), `kitOfProject`, `BrandKitLibrary` (list, save/update, replace/remove logo, `logoFile`, remove; a broken kit file is skipped and reported) on a `KitStore` interface; `MemoryKitStore` for tests; `src/brand/opfs-kit-store.ts` (`DirectoryKitStore` on OPFS).
- `project.json` `brand` gained optional `address` and `kitId` (old files still load).
- `src/app/gallery/gallery-model.ts`: the six use cases from the requirements mapped to tags, `filterTemplates`, `useCaseCounts`, `previewTime` (3 s loop on frame times, clamped inside the video), `previewInputs` (empty media, example texts, brand theme).
- `src/app/gallery/NewProject.tsx` + `gallery.css`: step 1 pick a kit / "No brand kit" / create or edit one (form with colour pickers, font, phone, address, logo file); project name; step 2 gallery with use-case filters and counts, each card a live canvas preview (scene at 0.2 scale, same scene code), tags, length and clip count, "Use this template".
- `src/app/main.tsx`: sessions (store + services + template); "New project" on the start screen and in the editor header; creating a project saves it and imports the kit logo; on load the saved project's own template is used, and the kit logo is re-attached from the library.
- `EditorServices.savedTemplateId()`.
- Tests: `tests/brand-kit.test.ts` (13).
- Browser check: created "Abebe Clinic" through the form (saved, selected); saved an Amharic kit "ሰላም ካፌ" with a generated logo through `window.editor.library`; the gallery card re-coloured to the kit; "Clinic" filter shows "No template for this use case yet"; "Use this template" opened the editor with project "ሰላም ካፌ promo", brand colours, logo slot and phone slot filled, Export enabled; the end card showed the logo and phone on the kit colour; after a reload the logo was re-attached from the kit.
- Decisions: questions 19 and 20.

## Q21. Showcase mode (B10)

- `src/showcase/showcase.ts` (pure): `showcaseEligible`, `nameSlotKey`, `phoneSlotKey`, `photoSlotKeys`, **`chooseShowcaseTemplate(manifests, tag)`** (explicit rule, question 21, returns the reason in words), `showcaseCameraMove` (fixed cycle), `buildShowcaseProject` (name → name slot, phone → phone slot, up to 3 photos → photo slots with camera moves, logo → logo slot, optional brand colour, `watermark: true`, notes for missing logo / no photos / extra photos).
- Camera moves reach the scene: project slot values gained optional `camera` (one of the motion library's `CAMERA_IDS`), `TemplateInputs.camera` (optional), `ExportSpec.camera`; the preview engine and export worker pass them; cafe-promo-01 draws a photo with `cameraSource` from `src/motion/camera.ts` when a move is set, and keeps its own push-in otherwise (golden tests unchanged).
- Watermark (F16): new `src/engine/watermark.ts` (`drawWatermark`, `watermarkPositions`); project flag `watermark`, `ExportSpec.watermark`; drawn after the template in the export worker and the preview; editor checkbox and store action `project/watermark`. **Bug found by the new test:** the first version shifted every row of the pattern, leaving the left side of the frame uncovered; fixed.
- `src/app/showcase/ShowcaseScreen.tsx`: business name, phone, kind of business, logo, up to 3 photos, optional brand colour, "Export the MP4 right away" (on by default), the chosen template and why; test mode has "Use generated test images". `main.tsx` builds the draft, saves it, attaches the files (`EditorServices.attachFiles`) and exports through the Q17 queue. "Showcase" is on the start screen and in the editor header.
- Tests: `tests/showcase.test.ts` (13), `tests/editor-store.test.ts` +1.
- Browser check: generated logo and 3 photos, Amharic name "ሰላም ካፌ", restaurant → cafe-promo-01 ("is tagged restaurant"); draft built and exported with zero edits in 8.4 s (900 frames, 12.2 MB, all VideoFrames and AudioData closed); frames at 10 s and 14 s show photo 2 panning right, every frame carries the diagonal SAMPLE pattern and the label inside the safe zone; the end card shows the logo, the Amharic name and the phone.

## Q22. Three more templates (B11 part 1)

- `src/templates/shared/toolkit.ts`: building blocks for new templates (safe-zone text blocks and pills with measured fitting, `drawBlock` with the motion library's text-in animations, `withFade`, even clip placement, `drawClipInto` with camera moves for photos and held last frames for videos, `drawSequence` with the manifest's one transition, brand background, scrim, logo, `TasteDeclaration` and `overlaysOverlap`). cafe-promo-01 is unchanged.
- Variable length: manifest `format.variable {minDuration, fixedS, perClipS}` (documented in docs/manifest.md, regenerated); `src/templates/duration.ts` `effectiveDurationS`, used by the editor store (`durationS`), the export spec and the recap scene.
- **restaurant-promo-02** (20 s): three full-frame clips with crossfade, the name at the bottom (slide-mask), price badge 4–9 s then phone pill 10–16.7 s (fade-up), crossfade into a 3 s brand end card with logo, name and phone.
- **event-recap-01** (30–45 s): up to 16 clips; 3 s title card (names word-pop, date fade-up), quick crossfades, a names pill over the first clips, 3 s closing card with closing line, studio logo and phone. Length = 6 s + 2.5 s per clip, clamped to 30–45 s.
- **product-closeup-01** (15 s): light page in the second colour, close-ups in a rounded card sliding left, the product name under the card, price tag (scale-bounce) then phone pill on the card, end card with logo, name, price and phone.
- Each has `manifest.json`, `sample/inputs.json` (English, Amharic, long), and `TASTE` (one transition, two text animations, non-overlapping overlays).
- `src/templates/selection.ts`: the documented automatic selection rule (question 22); editor action `clip/autofill` and an "Auto-fill from the bin" button on the strip.
- Tests: `tests/templates-q22.test.ts` (34). Golden logs in `tests/golden/<id>.json` (SHA-256 and line count of the RecordingContext log per fixed frame); `UPDATE_GOLDEN=1` rewrites them. The docs test caught the new manifest fields without examples; fixed.
- Browser check: the gallery shows 4 templates with live previews (filters: restaurant 2, event 1, product 1); an event recap from generated media: Auto-fill filled 4 slots, length 30 s; export took 10.2 s, 1080x1920, 30.0 s; frames at 0.5–2 s are the purple title card, 2.9 s the crossfade into the first clip, 8 s a clip with the Amharic names pill, 28.5 s the closing card with the phone.

## Q23. Performance record

- `src/app/benchmark/` (page): builds a 30 s cafe-promo-01 project from generated media (two 1080x1920 clips, a 1920x1080 clip with a 90° rotation tag, a 3024x4032 photo, a logo, Amharic text, voice + ducked music) and exports it through the real Q17 pipeline (`renderMix` → `buildExportSpec` → `runExport`), recording time, size, frames and the sampled peak page heap; `window.benchmark.run(runs, durationS)`.
- `src/bench/report.ts` (pure, no imports): `verdict` (the slowest run decides; never "met" for no runs or a video under 30 s), `median`, `performanceMarkdown`.
- `scripts/benchmark.mjs` and `npm run benchmark`: starts Vite on port 5194, runs the page 3 times in the installed browser (headless, Playwright; Edge on Windows), reads CPU, cores, RAM and OS from Node `os` and writes `docs/performance.md`. `BENCH_LABEL` names the machine; `BROWSER_CHANNEL` and `BENCH_RUNS` as usual. No new dependency (Vite and @playwright/test were already there).
- Result on this HP ZBook Studio G7 (i9-10885H, 32 GB, Edge 159): 9.97 / 10.46 / 9.70 s, 7.93 MB, 900 frames; target under 180 s **met** with generated media. No claim about the Mac.
- Tests: `tests/bench-report.test.ts` (5).
- Question 23 (what this does not prove: real footage, GPU choice, the Mac).

## Q24. Finish

- README.md: setup, how to run the editor (startup checks, gallery and brand kits, editor, export, showcase, test address options), every npm command (check, test:browser, benchmark, dev, gallery, media-check, export-check, spikes S1–S4, docs:manifest, build) and the current folders.
- docs/status.md: final table for Task 0, S1–S4 and Q1–Q24 (S3 was done as Q1), the full list of unverified assumptions (16), and what is not started (B7 caption editor, B8 music and loudness, B9 folder projects, B11 six templates).
- docs/questions.md: put in priority order with an "Order to answer" list; question numbers kept as IDs because code comments refer to them; answered questions 1–5 moved to the end. No question text changed.
- Re-ran `npm run check` (413), `npm run test:browser` (4) and `npm run build` (passes; chunk-size warning only).

