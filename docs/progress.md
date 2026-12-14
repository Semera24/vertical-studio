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
