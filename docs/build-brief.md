# Build brief for Copilot: vertical video studio, fresh build

Dec 14, 2026 · Guangut

> Converted from the PDF "Build brief for Copilot vertical video studio, fresh build.pdf" (kept next to this file). The architecture diagram is described in text. Links in the PDF are named but their URLs were not recoverable from the PDF text.

## The idea in one page

Build the studio as a local web app that runs in Chrome or Edge, identical on the Mac and the ZBook. A template is a small program that draws every frame of a 1080×1920 video from the client's media and text. The same program drives the live preview and the final export, so what the operator sees is what gets exported. The browser's own video encoder writes the MP4, so there is no separate FFmpeg or headless browser to install.

This is a fresh build. The existing clone is a reference for ideas, template looks and lessons learned; no code is imported from it.

**Why this should work**

- Chrome and Edge have had the WebCodecs API (hardware-accelerated video encode and decode) since version 94, per caniuse and the MDN reference.
- Mediabunny reads and writes MP4 directly in the browser and uses WebCodecs for hardware-accelerated encoding and decoding, so one library covers clip import and MP4 export.
- The browser's text engine draws Ge'ez (Amharic) text, so headlines and captions do not need a separate text renderer. This is an assumption to prove in the first spike, not a verified fact.
- Both of your machines can run it with the same code, and the app works offline once loaded.

**Where it is weaker**

- Only Chrome and Edge are supported targets. MDN notes that AAC audio encoding is missing in Firefox and on desktop Linux, and that H.264 support depends on the platform, so the app must test what the browser supports at startup and say plainly if something is missing.
- Template motion is drawn on a canvas, which is less convenient than HTML and CSS animation. The motion library has to be written once; it is not free.
- Speech recognition for Amharic is unsolved with common free models (see the risks section), so manual captions are part of the product from day one.

**Why not build on a ready-made video framework.** Remotion is free for individuals and companies of up to 3 people, with a paid company licence beyond that. It also renders through a separate pipeline. The browser-only design avoids both questions, at the cost of writing the template runtime ourselves.

## Architecture

Diagram: *One scene program draws every frame, for the preview and the export* (3 inputs, 1 scene program, 2 outputs).

| Input | Processing |
| --- | --- |
| Phone clips and photos | Media decoder — WebCodecs and Mediabunny |
| Logo, colours, text | Brand, text, captions — slots checked by the manifest |
| Music and voice | Audio mixer — volume, fades, ducking |

All three feed the **Template program: draws the frame at time t**. One program per template. The same code runs the preview and the export.

Outputs:

- **Live preview** — 30 fps, safe-zone overlay.
- **MP4 exporter** — hardware H.264 and AAC, written by Mediabunny → **Finished file**: 1080x1920 MP4 for Telegram, WhatsApp, TikTok.

Projects save as a folder on disk: project.json, media, caches.

Every input is decoded or validated into the template program, which returns the picture for any moment in time. The preview calls it while the video plays; the exporter calls it frame by frame as fast as the machine allows, so nothing can differ between what the operator sees and what the client receives.

## Technology choices

Each choice favours what Copilot writes reliably and what works the same on macOS and Windows. Items marked "prove" are decided by the spikes in the risk section, not by this table.

| Layer | Choice | Reason | Status |
| --- | --- | --- | --- |
| App | Vite, TypeScript, React, runs in Chrome or Edge | Popular stack Copilot knows well; no install beyond Node | Chosen |
| Scene drawing | Canvas 2D on an OffscreenCanvas, with our own easing and tween helpers | Simple, fast enough for 1080×1920, deterministic | Chosen; add WebGL only for blur or glitch effects |
| Video decode | WebCodecs VideoDecoder, with Mediabunny to read the MP4 or MOV | Frame-accurate and hardware-accelerated; a plain video element is unreliable for exact frames | Prove in spike 2 |
| Video encode | WebCodecs VideoEncoder, H.264 High profile, probed with `isConfigSupported` | Hardware encoder on both machines if available | Prove in spike 1 |
| MP4 writing | Mediabunny Output | Replaces the older mp4-muxer, which its author deprecated in favour of Mediabunny | Chosen; MPL-2.0 licence per its repository listing, confirm before selling the app |
| Audio | Web Audio OfflineAudioContext for the mix, AudioEncoder for AAC | Same mix for preview and export | Prove in spike 3 |
| Project storage | A folder the operator picks, through the browser's File System Access API | Copyable between machines; no database | Prove in spike 1 |
| Fonts | Noto Sans Ethiopic bundled as a web font, loaded with the FontFace API | Browser text shaping for Ge'ez | Prove in spike 4 |
| Captions | Manual caption editor first; a provider interface for cloud or local speech recognition later | Amharic speech recognition is unreliable (see risks) | Chosen |
| Tests | Vitest for logic, Playwright to open the app and export a test video | Copilot can run and fix them | Chosen |

**Rules that keep it fast on the 8 GB Mac**

- Decode frames as needed and call `close()` on every `VideoFrame` as soon as it is drawn.
- Create proxies for long or 4K clips instead of holding them in memory.
- Export in a Web Worker so the interface stays responsive.

## Repo layout and the rules file

Create a new empty repository. Put the rules below in `.github/copilot-instructions.md`, which Copilot reads on every request in that repository, so each task prompt can stay short.

```
vertical-studio/
  .github/copilot-instructions.md
  docs/requirements.md        <- paste the requirements document here
  docs/build-brief.md         <- paste this document here
  reference/                  <- notes and screenshots from the old clone, never code
  src/
    app/                      React screens: gallery, editor, export
    engine/                   time, tweens, scene runner, safe zones
    media/                    decode, proxies, audio mix
    export/                   encoder, muxer, progress
    captions/                 caption model, editor, providers
    templates/
      cafe-promo-01/          manifest.json, scene.ts, sample/
    motion/                   transitions, text animations, overlays
  tests/
  public/fonts/
```

```
# Rules for this repository

Product: a local web app that makes 1080x1920, 30 fps vertical promo videos
from phone clips and photos, using templates. Read docs/requirements.md and
docs/build-brief.md before large changes.

## Stack
- TypeScript (strict), Vite, React. Runs in current Chrome and Edge on
  Windows and macOS. No other browsers.
- Frames are drawn on a Canvas 2D context. Video is decoded and encoded with
  WebCodecs, read and written with Mediabunny.
- No server and no network calls except optional, clearly separated caption
  providers.

## Hard rules
- A template scene is a pure function of time: render(ctx, t, inputs). No
  Date.now(), no Math.random() without a seeded generator, no reading the DOM.
- The preview and the exporter must call the same scene code.
- Always call VideoFrame.close() and AudioData.close() when finished with
  them.
- Feature-detect with VideoEncoder.isConfigSupported before encoding and show
  a clear message on failure.
- Use path-agnostic code: no hard-coded slashes, no shell commands, nothing
  that only works on macOS.
- Text: never assume Latin. Test every text slot with Amharic and with a 200-
  character string.
- A template must still produce a good video when a slot is empty.

## Working style
- Make small changes. After each task: run `npm run typecheck`, `npm test`,
  and report the results.
- Do not add a dependency without saying why. Prefer the browser's built-in
  APIs.
- Write a short note in docs/progress.md after each task: what changed, what
  is unfinished, what you were unsure about.
- If a requirement is unclear, ask. Do not guess.
```

## Build tasks for Copilot

Give Copilot one task at a time, in order. After each task, ask it for the test results and its `docs/progress.md` note, and paste both here so I can check them before the next task. The first four tasks are small spikes: throwaway pages that prove the risky parts. Do not start the real build until all four pass on both machines.

### Spikes (days 1 to 3)

#### S1. Export proof

```
Create spikes/s1-export as a Vite TypeScript page. Draw a 5-second animated
1080x1920 scene on an OffscreenCanvas (moving shape plus the text "Hello
123"). Encode it at 30 fps with WebCodecs VideoEncoder using H.264 High
profile, probing support with VideoEncoder.isConfigSupported first and
logging which hardware_acceleration setting worked. Write an MP4 with
Mediabunny. Let the user pick an output folder with the File System Access
API and save the file there. Show elapsed time and file size on the page.
```

Done when: the file plays on a phone and in a desktop player, and both machines report encoder support and export time.

#### S2. Decode proof

```
Create spikes/s2-decode. Let the user choose a phone video (MP4 or MOV).
Using Mediabunny and WebCodecs VideoDecoder, show the frame at an exact time
chosen with a slider (scrub smoothly) on a canvas, scaled to fill 1080x1920
with a movable focus point. Close every VideoFrame after drawing. Test with a
4K 60-second clip and report peak memory and scrub responsiveness.
```

Done when: scrubbing a 4K clip is smooth on the ZBook and usable on the Mac.

#### S3. Audio proof

```
Create spikes/s3-audio. Mix a voice clip and a music track with
OfflineAudioContext, ducking the music 12 dB while the voice is active
(simple energy threshold is fine). Encode AAC with AudioEncoder (probe first)
and mux the audio with the S1 video in one MP4 using Mediabunny.
```

Done when: a clap in the source stays in sync with the picture, and AAC support is confirmed on both machines.

#### S4. Amharic text proof

```
Create spikes/s4-text. Bundle Noto Sans Ethiopic in public/fonts and load it
with the FontFace API. On a 1080x1920 canvas draw, with word wrapping and
automatic shrinking to fit a box: (a) the headline "የኢትዮጵያ ቡና መረጃ በአዲስ አበባ",
(b) a 200-character Amharic paragraph, (c) a mixed Amharic and English price
line "ቡና 120 ብር". Export PNG screenshots.
```

Done when: the PNGs from both machines show correct glyphs, no cut-off, and the same line breaks.

### Build (weeks 1 to 6)

Each prompt assumes the rules file and the two documents are already in the repository.

#### B1. Engine core

```
Implement src/engine: a Scene interface render(ctx, t, inputs); easing
functions; a tween helper that is a pure function of time; safe-zone
rectangles for TikTok, Reels and Shorts as constants; a scene runner that,
given a scene and a duration, can draw any frame index. Add Vitest tests for
easing endpoints and determinism (same t gives identical pixel hash on an
OffscreenCanvas).
```

Done when: tests pass and drawing frame 45 twice gives identical pixels.

#### B2. Template manifest and loader

```
Implement the manifest schema from docs/requirements.md (slots, theme, music,
captions) with zod validation. Implement a template registry that loads
src/templates/*/manifest.json and scene.ts. Build cafe-promo-01 with 4 clip
slots, headline, price, logo and phone slots, one transition family, and an
empty-slot fallback. Generate the slot form from the manifest.
```

Done when: changing a text slot updates the preview, and removing a clip does not break the video.

#### B3. Editor screen

```
Build the editor: media bin on the left, 9:16 preview in the centre with
play, pause, scrub and a safe-zone toggle, and a slot panel on the right. Use
the S2 decoder for clips and the B1 runner for drawing. Keep all state in one
typed store that can be saved as project.json.
```

Done when: an operator can fill the cafe template and play it at 30 fps.

#### B4. Media pipeline

```
Implement import of mp4, mov, jpg, png, heic with thumbnails, durations and
warnings for horizontal, very short or very dark clips. Generate proxies for
clips above 1080p. Cache by file hash. Add in and out trim handles per clip
and auto-fit with a movable focus point.
```

Done when: a 4K clip imports in the background and the UI stays responsive.

#### B5. Export pipeline

```
Move the S1 exporter into a Web Worker. Export the full project to MP4 with
progress and cancel, using the same scene runner as the preview. Add an
export queue so a second project can start while the first renders. Log
timing per export.
```

Done when: a 30 second video exports in the target time from the requirements document on both machines.

#### B6. Motion library v1

```
Implement the transitions, text animations, camera moves, overlays and
backgrounds listed in the motion library table of docs/requirements.md as
named, parameterised functions with a gallery page that previews each for 2
seconds. Each must work for video and photos.
```

Done when: every item previews and exports without errors.

#### B7. Captions

```
Implement a caption track model, a list editor with timestamps that can be
set by pressing a key while the clip plays, five caption styles, and a
provider interface with a manual provider only. Render captions inside the
safe zone with Amharic-safe wrapping.
```

Done when: a 30 second Amharic clip is captioned manually in 3 minutes or less.

#### B8. Audio and music

```
Implement a music library from a manifest (title, mood, length, licence
note), per-track volume and fades, automatic ducking, loudness normalisation
to about -14 LUFS, and mixing for both preview and export through the same
code path.
```

Done when: voice stays clear over music in the exported file.

#### B9. Projects, brand kits and gallery

```
Implement the template gallery with tags and 3-second previews, saved brand
kits per client, and project save and load as a folder. Copying the folder to
another computer must reopen the same project.
```

Done when: a project made on the Mac opens unchanged on the ZBook.

#### B10. Showcase mode

```
Implement a mode that takes a logo, three photos, a business name and a phone
number and builds a draft video with the best matching template and no
further edits, with a removable watermark.
```

Done when: a draft is ready in under 3 minutes.

#### B11. Template pack

```
Build the nine remaining launch templates from the template table in
docs/requirements.md, each with sample inputs, a golden render and three
edge-case tests (empty slot, long text, landscape video).
```

Done when: all ten templates pass their tests.

## Using the clone as a reference only

The clone stays outside the new repository. Open it in a separate VS Code window and ask Copilot to read it and write notes, never code, into `reference/` of the new repository. Use this prompt in the clone's window:

```
Read this repository without changing anything. Write REFERENCE-NOTES.md
with: (1) the list of visual styles, templates, transitions and text
animations it contains, each in one line with its file path; (2) the colours,
fonts and layout values used by the best-looking template; (3) any trick that
solved a hard problem (fonts, timing, audio sync, rendering speed), with the
file and a plain explanation; (4) mistakes or limits you notice. Do not copy
code blocks longer than 5 lines. Do not propose a rewrite.
```

What to take from the notes:

- **Look and feel:** colours, font sizes, spacing, animation timings that already look good, rebuilt in the new canvas scenes.
- **Template ideas:** the layouts you like best become the first ten templates.
- **Lessons:** anything it learned about fonts, timing or audio that saves a day of debugging.

What to ignore: its rendering pipeline, its project format and its dependencies. If a template is worth keeping, recreate it by hand in `src/templates/` so it follows the new rules file.

## Risks to prove first

The four spikes settle the technical risks before any real build. The Amharic speech-recognition risk is not technical and has its own test.

| Risk | Why it matters | How we settle it |
| --- | --- | --- |
| Hardware H.264 or AAC encoding is missing on one machine | Export fails or is slow | S1 and S3 report `isConfigSupported` results on both machines; if one lacks AAC, export audio as Opus in a separate step or find the cause before building more |
| Long 4K clips use too much memory on the 8 GB Mac | Crashes during editing | S2 measures it; proxies and frame closing are mandatory |
| Ge'ez text breaks lines badly or shows wrong glyphs | Headlines and captions look wrong for the main market | S4 on both machines before any template work |
| Amharic speech recognition is inaccurate | Auto captions create more work than they save | See below; manual captions ship first |
| Safari or Firefox users | Not supported | State "use Chrome or Edge" in the app; check support at startup |
| Canvas motion looks plain compared with CSS or After Effects work | Videos look cheap | Build the motion library with a strict taste rule: one transition family and at most two text animations per video |

### Amharic speech recognition: what the sources say

- The Whisper model is the usual free choice, but a 2025 paper on fine-tuning Whisper for Amharic states that the base model struggles with Amharic because of limited training data.
- A speech-vendor benchmark (ElevenLabs) lists Whisper Large v3 at 99.8% word error rate on the FLEURS Amharic test, against 29.9% for its own Scribe v1 and 18.9% for Gemini Flash 2. These are the vendor's own figures, so treat them as indicative, not independent.
- Fine-tuned models exist on Hugging Face (for example BuzzASR Amharic), but their accuracy on noisy phone audio is unknown to me.

**Decision:** the caption provider interface has three slots: manual (ships first), a cloud service (optional, needs internet and usually a paid key), and a local model (only if a test shows it is good enough). **Test:** run each candidate on the same 10 real Amharic phone clips and count the corrections needed per 30 seconds. Adopt an automatic option only if correcting it is clearly faster than typing from scratch.
