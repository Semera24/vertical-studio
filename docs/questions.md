# Open questions

Each question has my recommended answer. Where the code had to choose, it uses
the safe choice described here, marked in the code and in docs/status.md.
Listed by priority: the first ones affect the most work.

## 1. Safe-zone numbers (Q2)

Why it matters: Every template and every caption depends on these.

Question: what are the real TikTok, Reels and Shorts interface areas at
1080x1920?

Chosen: placeholder margins in `src/engine/safe-zones.ts`, marked UNVERIFIED
(`SAFE_ZONES_VERIFIED = false`): TikTok top 160 / bottom 480 / left 60 / right
140; Reels 220 / 420 / 60 / 120; Shorts 160 / 400 / 60 / 140. Templates use the
combined (largest) margins. Recommended: requirements test T4 — upload a grid
test video to each platform, screenshot on a phone, and replace the numbers.

## 2. Ducking threshold, lookahead and hold (Q1, Q6)

Why it matters: Audible in every video with a voice-over.

Question: what counts as "voice is active"? The task fixes the depth (12 dB),
window (50 ms), attack (~50 ms) and release (~300 ms) but not the threshold.

Recommended: threshold -40 dBFS window RMS, 50 ms lookahead (the export is
offline, so the music is already down when the first word starts) and 200 ms
hold to bridge gaps between words so the music does not pump. Code:
`DEFAULT_DUCKING` in `src/media/audio-ducking.ts`. Needs listening tests on real
phone voice-overs with room noise: noisy recordings may sit above -40 dBFS all
the time, which would keep the music ducked for the whole video.

## 3. Manifest field names that differ from the requirements example (Q3)

Why it matters: All future templates follow this format.

- `music.default` is `null` for cafe-promo-01 because there is no music library
  yet (Q6/B8). The example's `"warm-01.mp3"` would point at a missing file.
- Text slots have `example` (sample text) instead of a default value. An empty
  slot must hide its element, so a default would never be shown.
- `transition` (family + duration) is a new top-level field so the editor can
  swap the family from a dropdown (requirements, "Motion library").

Recommended: accept these. Update docs/requirements.md if you agree.

## 4. Manifest: text slots measured, not counted (Q3)

Why it matters: All future templates follow this rule.

Question: the requirements example limits text by `maxChars`. The task asks for
a measured width and a line count.

Chosen: every text slot has a required `fit` box `{ width, maxLines, maxPx,
minPx, wordSplit, overflow }`. `maxChars` stays as an optional hint for the
form's counter only. `overflow: "shrink"` (phone, price) keeps shrinking below
`minPx`, down to 12 px, and never drops characters. `"truncate"` (headline) ends
with "…" at a word boundary. Headlines never split a word. A single word that is
too wide shrinks the font instead. Recommended: keep this.

## 5. Captions: placement, long words, line breaks, 32 characters (Q5)

Why it matters: The feature clients notice most.

Chosen:
- All five styles sit at the bottom of the combined safe zone. The bottom of the
  caption block is 24 px above the bottom UI zone. Width is the safe width minus
  40 px on each side.
- A caption word wider than the line is split between characters. This is the
  S4 choice, and it applies to captions only; headlines never split.
- Text beyond 2 lines is cut at the minimum size with "…", and the validator
  warns first.
- "About 32 characters per line" is a validator warning, not a hard limit. Line
  breaks follow the measured width.
- Line breaks the operator types are kept in the track and in SRT, but the
  renderer re-wraps by width.
- Editing a cue's text keeps its times (C2). Provider word timings are dropped
  on a text or time edit and are re-derived by grapheme count.
- Keyboard timing: a cue lasts until the next tap, at most 7 s. The last cue
  lasts 3 s or until the clip ends.

Recommended: test with the operator on 5 real Amharic clips (the caption
acceptance test) and adjust.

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

## 10. S3 file-mode video length (Q1)

Why it matters: Spike only.

Question: in the S3 spike's "my files" mode, how long is the video?

Chosen (spike only): the voice length, clamped to 5–30 s; music plays once from
0 s and is cut at the end; no fades. Code: `exportDurationS` in
`spikes/s3-audio/src/util.ts`. In the real app the template length decides.
