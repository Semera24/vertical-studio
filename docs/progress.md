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
