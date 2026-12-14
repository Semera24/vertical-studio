# Open questions

Each question has my recommended answer. Where the code had to choose, it uses
the safe choice described here, marked in the code and in docs/status.md.
In priority order (Q24): the open questions first, most important first; the answered
questions 1–5 last, with their answers. Numbers are kept as stable IDs because code
comments and other documents refer to them (for example "question 16").

**Order to answer:**

1. Question 13 — blocks most remaining checks
2. Question 23 — the release gate (export speed) is unproven with real footage
3. Question 16 — decides whether a project survives a reload or a copy
4. Question 19 — decides where client brand data lives
5. Question 6 — the first template every client sees
6. Question 22 — three templates and Auto-fill
7. Question 21 — what a cold prospect receives
8. Question 18 — whether a user can export at all
9. Question 15 — export reliability
10. Question 7 — music licences before any client video
11. Question 17 — storage and preview sound
12. Question 14 — proxy size
13. Question 12 — warning thresholds
14. Question 11 — cache key
15. Question 8 — project file details
16. Question 9 — motion names
17. Question 20 — gallery preview window
18. Question 10 — S3 test page only
19. Questions 1–5 — answered 2026-12-15; nothing to do

## 13. Real phone clips for media probing (Q14)

Why it matters: Probing was checked only with generated clips.

Q14 would be much better with real files: an iPhone HEVC clip (often 10-bit
HDR, sometimes variable frame rate), an Android H.264 portrait clip, a photo
with an EXIF rotation, and a voice memo. Run `npm run media-check` and use
"Probe your own files". On this ZBook the browser decodes HEVC; on a machine
that does not, the clip gets the "convert to H.264" message (unit-tested only).

## 23. What the performance record proves (Q23)

Why it matters: the 3-minute export target (30 s video on the ZBook) is a release gate.

Measured (docs/performance.md, 2026-12-15): three 30 s cafe-promo-01 exports from
generated media in headless Edge 159 on the HP ZBook Studio G7 took 9.7–10.5 s,
well under 180 s. Chosen: the slowest run decides; the page heap is reported as
a lower bound (the export worker and GPU memory are not visible to the page).
Not covered: real phone footage (4K HEVC, high bitrate) decodes much slower than
generated clips; the headless browser picked the Intel GPU, not the Quadro; the
Mac has not been measured at all.
Recommended: run `npm run benchmark` once with real phone clips swapped in (or time
a real export in the editor), and once on the MacBook M1 (target there: under
6 minutes), before treating the target as met in practice.

## 16. Where imported media files live (Q18)

Why it matters: A project folder should be complete on its own (copy it to the Mac and open it).

Chosen (safest for now): the editor keeps imported files in memory for the
session only. project.json records each file's name and a planned path
`media/<safe-name>`, but **the file is not copied into the project folder**.
After a reload the bin shows "Not loaded: add the file again"; adding a file
with the same name re-links it. Export is disabled until every used file is
loaded. Marked in `src/app/editor/services.ts` (`importFiles`).
Recommended: copy each imported file into `<project>/media/` when the project
lives in a real picked folder (B9), and keep only the cache in OPFS.

## 19. Brand kits: where, what is prefilled, one bundled font (Q20)

Why it matters: F11 says a new project for the same client prefills logo, colours and font.

Chosen:
- Kits are saved in browser storage next to `projects/`: `brand-kits/index.json`
  and `brand-kits/<id>/kit.json` plus `logo.<ext>`. Not yet in a picked folder,
  so a kit does not travel with a copied project folder (the project stores the
  colours, font, phone, address and kit id, but the logo file only lives in the kit).
- Prefill rule (`projectFromKit`, tested): colours, font, phone, address and logo
  go into `project.brand`; the logo fills an image slot named `logo`; a text
  slot with pattern `phone` (or key `phone`) gets the phone; a slot keyed
  `address` gets the address; a slot keyed `businessName`/`clientName` gets the
  client name. Headline and price are left to the operator.
- Only one font family is bundled (Noto Sans Ethiopic), so the font choice has one entry.
- Starting a new project replaces the one current project (after a confirm).
Recommended: copy the logo into the project folder's `media/` when real folders
arrive, and bundle one or two more display fonts with Amharic coverage.

## 6. cafe-promo-01 timing and empty clips (Q3)

Why it matters: Sets the pattern for the other nine templates.

Chosen:
- 30 s total: clips 0–26 s, end card 26–30 s.
- The clips present share 26 s equally. Empty slots are skipped. With no clips,
  a moving brand-colour background is used.
- A video shorter than its share holds its last frame. Recommended alternative:
  loop or slow down. This is a product decision.
- Overlays: one at a time (taste rule). Headline 0.4–25.6 s, price pill 8–16 s,
  phone bar 17–25.6 s. The logo appears only on the end card.
- Transitions now come from the Q4 motion library (all ids work).
- A long price ("1,250.00 birr per person") shrinks a lot, because prices never
  lose characters (`overflow: "shrink"`). Recommended: a firm length limit on
  the price field in the form.

## 22. New templates: taste-rule reading, recap length and selection (Q22)

Why it matters: these choices shape every video made with the three new templates.

Chosen:
- "Overlay" means a short-lived badge or pill (price, phone, names). The title
  line and the end card are not overlays. Each template declares its overlays
  (`TASTE.overlays`), and a test checks they never overlap. "Text animation"
  means a text-in animation from `src/motion/text.ts`; each template uses two.
- event-recap-01 length: 6 s (3 s title + 3 s end card) + 2.5 s per clip,
  clamped to 30–45 s, so 16 clips give 45 s and 9 or fewer give 30 s
  (manifest `format.variable`, used by the scene, the editor and the export).
- Selection rule for "Auto-fill from the bin" (`src/templates/selection.ts`):
  bin order; skip unreadable files, sound files and videos under 1 s; when
  there are more clips than slots, keep evenly spaced ones; for the recap,
  each video uses the middle part of the clip, as long as its share.
- Auto-fill also takes photos that are not in an image slot. Put the logo into
  the logo slot first, or remove it from the strip afterwards.
- The looks (colours, layouts, timings) are my choices, judged only on
  generated media.
Recommended: try the recap with a real wedding card's worth of phone clips
(question 13) and decide whether "middle of the clip" is the right part, or
whether the operator should pick the moment.

## 21. Showcase matching rule and watermark look (Q21)

Why it matters: F14 wants a draft with zero edits; F16 a removable watermark.

Chosen (`chooseShowcaseTemplate`, tested):
1. only templates with a name slot (`businessName`, `clientName` or `headline`),
   a phone slot and at least one photo slot;
2. the asked use-case tag first, then a template tagged `showcase`;
3. then the shortest video; 4. then the id.
If no template has the tag, the best eligible one is used and the reason says so.
Photos fill the photo slots in order with the camera moves zoom-in, pan-right,
zoom-out (then pan-left); fewer photos leave slots empty (the template spreads
the rest). Headline = business name; price stays empty.
Watermark: the word "SAMPLE" repeated diagonally at 16 % opacity plus a label
"Sample video – not for publication" at the top of the universal safe zone. It is
a project flag (`watermark: true` for showcases) with a checkbox in the editor;
it is drawn after the template, in preview and export.
Recommended: decide the watermark wording (English only today; add Amharic?) and
whether the label may cover the top of the headline on templates whose headline
sits high.

## 18. Which startup checks block export (Q19)

Why it matters: Blocking too much stops work; blocking too little gives broken files.

Chosen: export is blocked only by WebCodecs, H.264 encode at 1080x1920 30 fps,
AAC encode, and the bundled font files (per-file `FontFace.status`). HEVC
decode, folder access (File System Access), browser storage (OPFS), browser
name/version and memory only warn. Browsers other than Chrome/Edge/Opera, or
Chromium older than 120 (`MIN_CHROMIUM`, my choice), get a warning, not a block.
Memory below 8 GB (`navigator.deviceMemory`) warns. The start screen always
appears; it can be skipped with `?skipchecks`. Marked in
`src/app/startup/checks.ts`.
Recommended: keep; after the Mac test decide whether the start screen should
skip itself when everything passes.

## 15. Export chunking and retry limits (Q17)

Why it matters: How much work a failure costs.

Chosen (kept simple): the video is encoded in 2-second chunks (60 frames),
each starting with a key frame. The main thread keeps every finished chunk.
If the worker fails, one more attempt starts from the first unfinished chunk
(2 attempts in all). Limits:
- Kept chunks are reused only if the new encoder reports exactly the same
  configuration (codec string and avcC bytes). Otherwise the export starts
  again from the first chunk, which uses up the second attempt.
- Chunks live in memory only: closing or reloading the page loses them. Saving
  them to OPFS would allow resuming after a crash; not built.
- Audio is re-encoded on every attempt (it takes about 50 ms for 5 s).
- Problems a retry cannot fix (no H.264 or AAC encoder, a missing or unreadable
  file, an unknown template) stop at once with a plain message.
- The timing log lists only the chunks of the attempt that finished.
Recommended: keep this until real exports show failures in practice.

## 7. Music library and mix plan (Q6)

Why it matters: Licensing is a product requirement (A1).

Chosen:
- A library track needs a licence with `name`, `source`, a `note` of at least
  10 characters, `commercialUse: true`, and attribution text when attribution is
  required. A track without these is rejected, so it can never be offered.
- Moods are a fixed list: warm, calm, upbeat, energetic, happy, romantic,
  serious, inspiring, festive, traditional. Recommended: review it against the
  10 launch templates.
- Mix plan ducking depth is limited to 10–14 dB (A4). Volume can be −60 to
  +12 dB. Fades are linear in amplitude.
- Loudness normalisation (−14 LUFS, A5) is only a field in the plan. The
  measurement and gain are not built yet; that is B8.
- The library folder and the 30 tracks themselves are not chosen yet. That
  needs a human to pick sources and check licences.

## 17. Editor preview without sound; project storage (Q18)

Why it matters: The operator may expect to hear the music while previewing.

Chosen: the preview plays pictures only (no audio); the exported MP4 has the
full mix. The project is saved to browser storage (OPFS `projects/current`),
one project at a time, autosaved 0.8 s after the last change. Picking a real
folder and several projects come with B9 (Q20).
Recommended: add preview audio (an `AudioContext` scheduled from the playhead)
after v1 if operators ask for it.

## 14. Proxy size and setting (Q15)

Why it matters: Preview smoothness against proxy build time and disk use.

Chosen: proxies fit inside 720x1280 (1280x720 for landscape), H.264 at
4 Mbps, a key frame every 0.25 s, rotation baked in, no audio (preview audio
comes from the original). Only videos above 1080p get one, and only when the
"use proxies" setting is on, because Q13 found proxies optional on the ZBook
(`DEFAULT_PROXY_SETTINGS.enabled = false`). Recommended: measure scrubbing on
the Mac with a real 4K phone clip; if it crosses the Q13 thresholds, turn the
setting on by default there.

## 12. Media quality warning thresholds (Q14)

Why it matters: Too many warnings get ignored; too few miss bad clips.

Chosen (`WARN` in `src/media/model.ts`): "too short" below 1 s; "very dark"
when the average Rec. 709 luma of frames at 10/50/90 % is below 0.15 (about
38 of 255); "very large" above 2 GiB or above 3840×2160 pixels; "horizontal"
when the displayed width is larger than the height. Recommended: check the dark
threshold against real night-time cafe clips (needs real phone clips).

## 11. Media content hash (Q14)

Why it matters: The cache key for probe results and proxies.

Chosen (safe for memory): files up to 16 MiB are hashed whole with SHA-256.
Bigger files hash their size plus three 4 MiB samples (start, middle, end), so
a 2 GB clip is never loaded into memory on the 8 GB Mac. Two different files
that agree in size and in all three samples would share a cache entry; for
camera files that is very unlikely. Keys carry the method ("v1-f-…" or
"v1-s-…"), so the rule can change later. Marked in `src/media/hash.ts`.
Recommended: keep it; switch to a streamed full hash only if a wrong cache hit
is ever seen.

## 8. Project file details (Q7)

Why it matters: Hard to change once real projects exist.

Chosen:
- One folder per project with `project.json` at the top. Media live in it and
  are referenced by relative "/" paths. `media/` is the suggested place, but
  any sub-folder inside the project is allowed.
- Media are listed once with ids. Slots and the brand logo refer to media ids.
- The brand kit is stored inside the project (name, colours, font, logo, phone).
  Saved brand kits shared between projects (F11) are for B9.
- The app sets `createdAt` and `updatedAt` (ISO) when saving. Saving the same
  project twice gives the same text, apart from `updatedAt`.
- A project from a newer app version is refused with a clear message rather
  than opened and possibly damaged.
- File names may contain Amharic. Characters Windows forbids (`<>:"|?*`) are
  rejected, so a folder made on the Mac also opens on the PC.

Recommended: confirm the folder layout (`media/`, `cache/`) before B9.

## 9. Motion library names and behaviour (Q4)

Why it matters: Taste; easy to tune later.

Chosen:
- Transition ids: `cut, crossfade, slide-up, slide-down, slide-left,
  slide-right, zoom-push, wipe`. The manifest field is `transition.id`.
- A cut switches at the middle of its window.
- A crossfade keeps A opaque underneath, so nothing shows through.
- Zoom push: A grows 1.0 → 1.5 and fades out over B, which settles from 1.15 to
  1.0.
- Wipe direction defaults to "right".
- Camera moves use strength 0.12 (zoom 1.0 → 1.12) with `easeInOutSine`. Pans
  zoom to 1.12 and move the focus from 25% to 75%.
- Text out (fade, slide off, collapse), whip pan, glitch and shape reveal are
  not built yet ("part 1" only).

Recommended: review these by eye in `npm run gallery` and tune the numbers there.

## 20. Gallery preview window (Q20)

Chosen: each card loops the first 3 seconds of the template, with empty media
slots (the template's own fallback background), the manifest's example texts and
the selected brand kit's colours. All cards animate at once.
Recommended: add an optional `previewStartS` to the manifest if a template's
first 3 seconds do not show it well; render only the hovered card if the
gallery grows past about 10 templates.

## 10. S3 file-mode video length (Q1)

Why it matters: Spike only.

Question: in the S3 spike's "my files" mode, how long is the video?

Chosen (spike only): the voice length, clamped to 5–30 s; music plays once from
0 s and is cut at the end; no fades. Code: `exportDurationS` in
`spikes/s3-audio/src/util.ts`. In the real app the template length decides.

## Answered

## 1. Safe-zone numbers (Q2) — ANSWERED 2026-12-15

Answer: use the **universal** safe zone by default.

Done in Q10: `src/engine/safe-zones.ts` holds named presets as data (universal,
tiktok, reels, shorts, messaging), recorded as third-party measurements of
platform templates, not official pixel values, dated 2026-12-15. cafe-promo-01
and every caption style use "universal" (top 288, bottom 672, left 120, right
192). Still worth doing once: requirements test T4 (upload a grid video and
screenshot it on a phone) to confirm the numbers.

## 2. Ducking threshold, lookahead and hold (Q1, Q6) — ANSWERED 2026-12-15

Answer: ducking settings are **tuned by ear, within 10 to 14 dB** of depth.

The code keeps its starting values (`DEFAULT_DUCKING` in
`src/media/audio-ducking.ts`: 12 dB depth, -40 dBFS threshold, 50 ms lookahead,
200 ms hold) and the mix plan already rejects a depth outside 10–14 dB. A human
adjusts the values by listening to real voice-overs; noisy recordings are the
case to listen for.

## 3. Manifest field names that differ from the requirements example (Q3) — ANSWERED 2026-12-15

Answer: **the code's manifest schema is the source of truth.**

`src/templates/manifest.ts` defines the format. docs/manifest.md is generated
from it (`npm run docs:manifest`) and a test fails when it is stale. Where
docs/requirements.md shows a different example (`music.default`, `example`
instead of a default value, the `transition` field), the schema wins.

## 4. Manifest: text slots measured, not counted (Q3) — ANSWERED 2026-12-15

Answer: **text limits are set by measured width and line count.**

Every text slot has a required `fit` box `{ width, maxLines, maxPx, minPx,
wordSplit, overflow }`. `maxChars` is only a hint for the form's counter.

## 5. Captions and headlines: long words and line breaks (Q5) — ANSWERED 2026-12-15

Answer: **headlines shrink and never split a word; captions shrink to a minimum
size, then may break between characters as a last resort.**

Done in Q12 (`fitText` in `src/engine/text/fit.ts`, tests in
`tests/text-fit-rules.test.ts`). Before Q12, captions broke a too-wide word at
full size; now they first shrink down to the style's minimum size and break a
word only if it still does not fit. The other caption choices stay as they
were: bottom of the safe zone, at most 2 lines with "…" at the minimum size,
"about 32 characters per line" as a validator warning only. Still worth doing:
the caption acceptance test on 5 real Amharic clips.
