# Vertical video editor: requirements and repo audit plan

Dec 14, 2026 · Guangut

> Converted from the PDF "Vertical video editor requirements and repo audit plan.pdf" (kept next to this file). The two diagrams (editor screen, roadmap) are described in text.

## Product goal and scope

The app turns phone photos and clips into a finished 1080×1920, 30 fps vertical video of up to 60 seconds, in under 10 minutes of operator time, using templates the operator picks from a gallery. It is an operator tool, used by Yonas first and by hired editors later, not a general-purpose video editor.

**Users**

- **Operator:** one person with a laptop (HP ZBook on Windows, MacBook on macOS) who drops in footage, picks a template, edits text, and exports.
- **Client (indirect):** a business or event host who receives the file by Telegram, WhatsApp or Telebirr-paid delivery. Clients never open the app.

**In scope for version 1**

- Template gallery for vertical video, with live preview.
- Slots for client media, text, logo, brand colours and music.
- Automatic captions, including Amharic.
- Motion library: transitions, text animations, overlays, camera moves on stills.
- One-click export to MP4, plus batch export of several variants.

**Out of scope for version 1**

- Multi-track timeline editing like Premiere or CapCut.
- Cloud accounts, collaboration, payments inside the app.
- Direct posting to TikTok or Facebook.
- Generative video models. AI is used for captions and optional copy only.

**Success measure:** an operator who has never seen the app produces an acceptable 45–60 second video from 5 phone clips and 3 photos in 10 minutes or less.

## What the app looks like

Diagram: *The editor is three panels and a strip: media, preview, slots.*

1. **Media** (left): a grid of tiles (Clip 1–5, Photo 1) and a dashed "+ Import clips and photos" box. Hint text: "Drag files in, or use a folder the phone syncs to".
2. **Preview** (centre): a phone-shaped 9:16 frame with a dashed "safe zone" box containing "Selam Cafe", "Fresh coffee daily", a "120 birr" price pill and a "Come and taste it" button; below the safe zone, "app buttons sit here". Under the preview a progress bar and "0:12 / 0:30".
3. **Template slots** (right): fields Headline (Selam Cafe), Price (120 birr), Logo (selam-logo.png), Music (Warm morning (auto-duck)), Captions (Word highlight); "Safe-zone overlay: on"; a large "Export MP4" button.
4. **Timeline** (bottom strip): "clips fill the template slots in order" — Clip 1, Clip 2, Photo 1 (with playhead), Clip 3, Clip 4, Clip 5.

The operator works left to right. Media goes into the left panel, the middle shows the finished video as it will play with TikTok's interface areas marked, and the right panel lists only the fields the chosen template needs. Clips drop into the strip below in order and the operator trims them there. One button exports. The names and prices in the picture are examples, not data.

The technical design that makes this screen work, and the instructions for building it with Copilot, are in the separate document Build brief for Copilot (`docs/build-brief.md`).

## Core workflow: footage to finished video

The workflow is six steps with a target time for each. Total budget: 10 minutes.

1. **Create project (30 s).** Name it after the client, pick a brand kit or create one (logo, two colours, font, phone number).
2. **Import media (1 min).** Drag files from a folder, or pick from a watched folder that the phone syncs into. Show thumbnails, durations and a quality warning for clips that are horizontal, shorter than 1 s, or very dark.
3. **Pick a template (1 min).** Gallery of vertical templates filtered by use case (restaurant, clinic, school, real estate, event recap, craft product). Hovering plays a 3-second preview.
4. **Fill the slots (3 min).** The template lists its slots (clip 1–6, headline, price, call to action, logo). Operator drops media into slots, edits text, trims each clip with in and out handles. Auto-fit crops landscape clips to 9:16 with a movable focus point.
5. **Captions and audio (2 min).** Run auto captions, correct the text, choose a caption style, pick a music track, set voice-over ducking.
6. **Preview and export (2 min).** Full-speed preview, safe-zone overlay toggle, export to MP4 plus an optional second variant (for example a 30-second cut).

Two fast paths are required from day one:

- **Showcase mode:** import a client's logo, 3 photos and a phone number from a web page or folder and produce a draft video with zero edits, for the unasked showcase.
- **Event recap mode:** import clips as they arrive, auto-select the best moments, and render a recap within minutes of the event ending.

## Functional requirements

Requirements are grouped by priority. Must-haves make the 10-minute workflow work; the rest follow once the first paid clients exist.

### Must have (version 1)

| ID | Requirement | Acceptance check |
| --- | --- | --- |
| F1 | Project holds media, brand kit, template choice and all edits in one folder that can be copied to another PC | Copy folder from Mac to ZBook, open, same preview |
| F2 | Import mp4, mov, jpg, png, heic from a folder; generate proxies for 4K or long clips | 60 s 4K phone clip scrubs smoothly after proxy |
| F3 | Template gallery with 3-second previews and tags | 10 templates browsable, each previews in under 2 s |
| F4 | Slot-based editing: media, text, logo, colours, music | Operator fills every slot of a template without touching code |
| F5 | Auto-fit to 9:16 with movable focus point | Landscape clip fills frame; face stays inside safe zone |
| F6 | Trim handles per clip with live preview | In and out points change the rendered result |
| F7 | Safe-zone overlay for TikTok, Reels and Shorts interface areas | Toggle shows top, bottom and right margins |
| F8 | Auto captions with editable text and 5 caption styles | Words highlight in time with speech; edits persist |
| F9 | Music track picker with volume, fade, ducking under voice | Voice stays clear over music in the export |
| F10 | Export MP4 H.264, 1080×1920, 30 fps, with progress and cancel | File plays on Android, iPhone and TikTok upload |
| F11 | Brand kit saved per client and reused | New project for same client prefills logo, colours, font |
| F12 | Undo and redo for all edits | 20 steps back without corruption |

### Should have (version 1.5)

| ID | Requirement | Acceptance check |
| --- | --- | --- |
| F13 | Batch export: same project in 3 durations (15, 30, 60 s) | One click creates all three files |
| F14 | Showcase mode: build a draft from logo, photos and a phone number with no manual edits | Draft ready in under 3 minutes |
| F15 | Event recap mode with automatic clip selection | 20 clips in, 45 s recap out in under 8 minutes |
| F16 | Watermark toggle for unpaid showcase videos | Showcase export carries a removable watermark |
| F17 | Template pack import and export as a zip | A pack from the Mac opens on the ZBook |
| F18 | AI copy suggestions for headline and call to action, in Amharic and English | Operator accepts or edits; works offline fallback with blank text |

### Later

| ID | Requirement |
| --- | --- |
| F19 | Voice-over recording inside the app |
| F20 | Auto beat-sync of cuts to the music |
| F21 | Client review link with comments |
| F22 | Scheduled posting to Telegram channel and Facebook page |
| F23 | Mobile companion for capturing and uploading from the phone |

## Template system

A template is a folder with a composition (how the video looks and moves) and a manifest (what the operator can change). The editor reads only the manifest to build its form; it never needs to understand the composition. This keeps templates easy to add, test and sell as packs.

```json
{
  "id": "cafe-promo-01",
  "name": "Cafe promo, 30 s",
  "tags": ["restaurant", "cafe", "promo"],
  "format": { "width": 1080, "height": 1920, "fps": 30, "duration": 30 },
  "slots": [
    { "key": "clip1", "type": "media", "accepts": ["video", "image"], "maxDuration": 4 },
    { "key": "headline", "type": "text", "maxChars": 28, "lang": ["am", "en"] },
    { "key": "price", "type": "text", "maxChars": 12 },
    { "key": "logo", "type": "image" },
    { "key": "phone", "type": "text", "pattern": "phone" }
  ],
  "theme": { "primary": "#c0392b", "font": "Noto Sans Ethiopic" },
  "music": { "default": "warm-01.mp3", "duckUnderVoice": true },
  "captions": { "supported": true, "style": "bold-bottom" }
}
```

**Rules every template must follow**

- Renders deterministically: the same inputs give the same frames. No random values, no wall-clock time.
- Keeps text and logos inside the TikTok safe zone (see F7).
- Survives missing or long input: a slot left empty hides gracefully, text longer than `maxChars` shrinks or truncates instead of overflowing.
- Works with Amharic and Latin text without font changes by the operator.
- Contains a 3-second preview file and a thumbnail, generated by the app, not by hand.

**Launch set (10 templates)**

| Use case | Count |
| --- | --- |
| Restaurant and cafe promo | 2 |
| Clinic, school or service intro | 2 |
| Real estate or product showcase | 2 |
| Event recap (wedding, graduation, Timkat) | 2 |
| Craft or product close-up with price | 1 |
| Generic quote or announcement | 1 |

**Template tests.** Every template ships with sample inputs and a golden render. A test renders it with the sample inputs plus three edge cases (empty slot, very long text, landscape video) and compares frame hashes or a visual difference.

## Motion library

This is the PowerPoint-transition idea you described, extended to the full video. Each item is a reusable block that any template can call by name, with a few parameters (duration, easing, direction, colour). The operator can swap one transition for another from a dropdown without leaving the preview.

| Group | Minimum set for version 1 | Notes |
| --- | --- | --- |
| Transitions between clips | Cut, crossfade, slide (4 directions), zoom push, whip pan, wipe, glitch, shape reveal | 0.2–0.6 s; every transition works with video and still images |
| Text in | Fade up, typewriter, word-by-word pop, slide mask, scale bounce | Word-by-word pop is also the caption highlight style |
| Text out | Fade, slide off, collapse | Matches the text-in choice by default |
| Camera moves on stills | Slow zoom in, zoom out, pan left and right (Ken Burns) | Required, since many clients only have photos |
| Overlays | Lower-third name bar, price tag, phone call-to-action bar, logo bug, progress bar, sticker burst | Use brand colours from the kit |
| Backgrounds | Solid, gradient, blurred copy of the clip behind a smaller foreground clip | Blurred background makes landscape clips look intentional in vertical |
| Counters and badges | Number count-up, star rating, "NEW", "-20%" | Useful for restaurant and shop promos |

**Requirements**

- Each block declares its own duration limits and which slots it can attach to.
- Blocks never exceed the safe zone unless the template says so.
- A block gallery shows a 2-second preview of each, so Yonas can browse and add blocks to a template.
- New blocks can be added by writing one file, with no change to the editor core.

**Taste rule for the first 10 templates:** one transition family per video (for example only slides and crossfades), at most two text animations, and no more than one overlay on screen at a time. Mixing everything is the fastest way to make videos look cheap.

## Captions, Amharic and fonts

Captions are the feature clients notice most, and Amharic is where this product can beat cheap English-first editors. It is also the least certain part, so it gets tested first.

**Requirements**

- **C1.** Transcribe speech in Amharic and English from the clip's audio, with word-level timestamps. Operator picks the language per project; mixed-language clips are allowed to be wrong and fixable.
- **C2.** Editable caption text, with a list view (one line per caption) and a preview view. Edits never move the timestamps unless the operator drags them.
- **C3.** Five caption styles: plain, bold bottom, word highlight, boxed, karaoke. Max 2 lines, max about 32 characters per line, never inside the bottom UI zone.
- **C4.** Ge'ez script renders correctly: no missing glyphs, no broken ligatures, correct line breaking. A bundled font (for example Noto Sans Ethiopic) is the default, with 2 more display fonts for headlines.
- **C5.** Text input accepts Amharic from a standard keyboard and from copy-paste.
- **C6.** Works offline. Online speech services may be an optional add-on, never required.

**Unverified, test before building further**

- How accurate speech recognition is on Amharic phone audio with background noise. Reports say the base Whisper model does very poorly on Amharic (see the risk section of the Build brief), so test a cloud service and a fine-tuned local model against 10 real clips. Measure on 10 real clips and record the word error rate. If it is poor, the fallback is a fast transcript editor: the app plays the clip and the operator types the captions with a keyboard shortcut for timing.
- Whether the render pipeline (headless browser plus FFmpeg, if that is what the repo uses) loads fonts identically on macOS and Windows.

**Caption acceptance test:** 5 Amharic clips of 30 seconds each. A caption pass plus corrections takes the operator no more than 3 minutes per clip, and the exported video shows no missing characters.

## Audio and music

Commercial videos need music the client can legally use, and TikTok's own sound library generally does not cover business content. Treat licensing as a product requirement.

- **A1.** Ship a built-in library of at least 30 tracks that are royalty-free for commercial use, tagged by mood and length, each with a recorded licence note in a manifest file.
- **A2.** Operator can import their own audio, with a warning that licensing is their responsibility.
- **A3.** Per-track volume, fade in and out, and trim to fit the video length.
- **A4.** Automatic ducking: music drops 10 to 14 dB while speech is present and recovers afterwards.
- **A5.** Loudness normalisation of the final mix to around −14 LUFS, which is a common target for social platforms.
- **A6.** Original clip audio can be kept, muted or replaced per clip.

Sound effects (whooshes, pops, clicks) come with the motion blocks and are tied to a transition so they stay in sync.

## Rendering, performance and platforms

The two target machines are very different: a MacBook M1 with 8 GB of memory, and an HP ZBook with an i9, 32 GB and a Quadro RTX 3000. The requirements below are proposed targets. The repo audit must measure the real numbers before they are accepted.

| Item | Proposed target | How to verify |
| --- | --- | --- |
| Preview | Smooth 30 fps at 540×960 while scrubbing and playing | Screen record 30 s of playback on both machines |
| Template switch | Under 2 s from click to updated preview | Stopwatch on 10 switches |
| Export, 30 s video | Under 3 minutes on the ZBook, under 6 minutes on the M1 | Time 3 runs per machine |
| Export, 60 s video | Under 6 minutes on the ZBook | Same |
| Memory | M1 8 GB never swaps heavily during export | Activity Monitor during a 60 s export |
| Startup | App window ready in under 10 s | Stopwatch |

**Requirements**

- **R1.** Same project output on macOS and Windows: frame-identical for graphics, visually identical for video decode differences.
- **R2.** Use hardware video encoding when available (VideoToolbox on the Mac, NVENC on the Quadro) with a software fallback.
- **R3.** Render in chunks so a crash at minute 5 of an export resumes instead of restarting.
- **R4.** Cache decoded proxies, waveforms and thumbnails by file hash, so re-opening a project is fast.
- **R5.** Background export queue: the operator can start the next project while one renders.
- **R6.** All paths, line endings and font lookups work on Windows (no hard-coded `/`, no shell-only commands, no dependence on a Mac-only tool).
- **R7.** Single install step on Windows: install Node, run one command. A packaged installer comes later.
- **R8.** Everything works with no internet after setup, except optional AI features.
- **R9.** Logs and a one-click "copy diagnostics" button, so problems in the field can be pasted back to Claude for diagnosis.

**Real-time on site.** For event recaps the laptop must produce a short recap with no network. The time-critical path is import, select, render, and copy to a phone by cable or local share.

## Reference review: prompts for Copilot in VS Code

The clone is a reference, not the foundation: the app is built fresh, as set out in the separate Build brief for Copilot. Run these three audits in order with Copilot Chat inside the clone, to learn what is worth recreating. Each audit is read-only and writes one report file. Paste the report back here and I will check it against the requirements and write the next task. Do not let the first two audits change any code, so the findings reflect what the repo is today.

**Ground rules for every audit (put at the top of each prompt)**

- Do not edit, delete or install anything outside the report file.
- Every claim cites a file path and line range, or a command and its output.
- If something cannot be determined, write "unknown" and say what would settle it. No guessing.
- Keep the report under 400 lines. Use tables for lists.

### Audit 1: inventory

```
You are auditing this repository so we can decide what to recreate in a new
vertical (1080x1920) short-video editor for operators making promo videos
from phone footage. Read-only: change nothing except creating AUDIT-1.md in
the repo root.

Produce AUDIT-1.md with these sections:
1. Purpose and entry points: what the app does today, how it starts (commands
in package.json or scripts), which folders matter.
2. Stack: languages, frameworks, runtime versions, key dependencies with
versions, and how rendering works end to end (what draws frames, what encodes
them).
3. Architecture: a list of the main modules, what each does, and how data
flows from user input to an MP4.
4. What the user can do today: every screen, panel or command, in plain
words.
5. Templates today: where they live, their file format, how a template gets
its inputs, how many exist, and the steps to add one. Quote one complete
example.
6. Animation and transitions today: what exists, where it is defined, how it
is reused.
7. Media handling: formats supported, how clips are trimmed, resized or
cropped, how audio is mixed.
8. Captions or text: any speech recognition, subtitle or font handling; which
fonts are bundled; whether Ethiopic (Amharic) text has been tried.
9. Platform assumptions: anything that only works on macOS (paths, shell
commands, tools, fonts, codecs) and would break on Windows.
10. Tests, docs and scripts that exist.
11. Ten things in the code that look fragile, hacky or unfinished, each with
file and line.
```

### Audit 2: run and measure

```
Read-only except creating AUDIT-2.md and the output folder audit-output/.
Using AUDIT-1.md as the map, install dependencies the documented way, then
actually run the app and record results. If a step fails, record the exact
command, the full error, and move on.

Measure and report in tables:
1. Setup: commands run, time taken, errors hit.
2. Render test: produce a 30 s vertical 1080x1920 30 fps video from the best
existing template using sample media (use any 5 short clips or images you
find or generate). Record wall-clock time, peak memory if you can measure it,
file size, and output codec details (ffprobe output).
3. Repeat the render with a 60 s video.
4. Preview: how the user previews edits, and the frame rate you observe.
5. Amharic test: render a text slot containing the string "የኢትዮጵያ ቁና መረጃ
በአዲስ አበባ" in the default font and in Noto Sans Ethiopic. Save screenshots or
frames in audit-output/ and say whether glyphs and spacing are correct.
6. Captions: if any speech recognition exists, run it on one clip and report
the result and model used. If none exists, state which local options are
installable here and their size.
7. Hardware: OS, CPU, memory, GPU, and which encoders (ffmpeg -encoders |
grep -i -E 'nvenc|videotoolbox|x264') are available.
8. Anything that failed or behaved differently from what the docs claim.
```

> Conversion note: the Amharic string in Audit 2 reads "ቁና" in the PDF, while the build brief's S4 headline reads "ቡና" (coffee). Kept as in the source.

### Audit 3: gap analysis against this document

```
Read-only except creating AUDIT-3.md. I will paste the requirements table
(F1-F23, C1-C6, A1-A6, R1-R9) below. For each ID, report in a table: status
(done / partial / missing), evidence (file and line), the smallest change
that would satisfy the acceptance check, and an effort estimate in hours for
an experienced developer. Then list the five requirements that are cheapest
to complete and the five that are riskiest, with reasons. Finish with a
proposed build order that gets a 10-minute end-to-end workflow working first.

[PASTE REQUIREMENTS HERE]
```

**What to send back to me:** the full text of each AUDIT file, plus any error messages Copilot could not resolve. I will not need your source code at this stage.

## Milestones and acceptance tests

Diagram: *Five stages, and the last one decides whether to keep building.* Durations are estimates, to be reset after the repo audit.

| Stage | Duration | Content | Gate |
| --- | --- | --- | --- |
| M0 Audit | 3 days | Three read-only audit reports | Reports reviewed together |
| M1 Pipeline | week 1 | One template to MP4 on both PCs | 30 s MP4 and Amharic text OK |
| M2 Editor flow | weeks 2 to 3 | Import to export, 5 templates | 10 minutes end to end |
| M3 Captions | week 4 | Amharic captions, music, 10 templates | Captions fixed in 3 minutes |
| M4 Field test | weeks 5 to 6 | 10 showcases sent to real businesses | 1 paid client or rethink the offer |

Each stage ends at a gate. Do not start the next stage until the gate is met. The last gate is a business test, not a software test: if ten showcase videos produce no paying client, change the offer before building more editor features.

| Test | Pass condition |
| --- | --- |
| T1 Ten-minute test | A person who has not used the app makes a 45–60 s video from 5 clips and 3 photos in 10 minutes or less |
| T2 Two-machine test | The same project exports on the Mac and the ZBook with the same look and timing |
| T3 Amharic text test | Headline, price and captions in Amharic show every character correctly in the exported file |
| T4 Safe-zone test | Upload to TikTok and Facebook Reels: no text or logo hidden behind the app interface |
| T5 Offline test | Disconnect the network; import, edit, caption and export still work |
| T6 Failure test | Empty slot, a 200-character headline and a landscape video all produce a usable video |
| T7 Business test | 10 showcase videos sent to 30 businesses give at least 3 replies and 1 paid order |

## Open questions and risks

**Questions the audit must answer**

- Does the existing editor already have a template format, or only a hard-coded video? (Audit 1, section 5)
- Which parts of the Mac build depend on macOS-only tools, paths or fonts? (Audit 1, section 9)
- Do Amharic glyphs render correctly in the current render path? (Audit 2, test 5)
- Which local speech model, if any, gives usable Amharic captions on phone audio? (Audit 2, test 6, and the C-requirements test)
- How long do real exports take on each machine compared with the targets in the rendering section?

**Risks**

| Risk | Effect | Response |
| --- | --- | --- |
| Amharic speech recognition is poor | Captions take longer to fix than to type | Build the fast manual caption tool first; treat auto captions as a bonus |
| Render time on the 8 GB Mac is too slow | Operator waits, "instant" claim fails | Do events and fast jobs on the ZBook; keep the Mac for template design |
| Template look is generic | Clients see the same style everywhere and pay less | One distinct style per vertical, built with real client brand colours |
| Music licensing mistakes | A client's video is taken down | Bundled licensed library only, with licence notes recorded |
| Platform blocking or shutdown | Clients stop paying during a block | Sell multi-platform deliverables; deliver files the client can post anywhere |
| Scope creep into a full editor | Months spent, no revenue | Keep the version 1 scope; every new request is tested against the 10-minute workflow |
| Using a client's logo or photos without permission in showcases | Complaints, bad reputation | Showcases stay private, sent only to that business, watermarked |

**Decisions I need from you**

- Do you agree to build fresh as a local web app in Chrome or Edge, instead of extending the clone?
- Is a local web page opened in Chrome or Edge acceptable for version 1, with a desktop wrapper later if needed?
- Do you have an Amharic voice sample set (10 clips) we can use as a fixed test set?
