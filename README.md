# Vertical Studio

A local web app that makes 1080x1920, 30 fps vertical promo videos from phone
clips and photos, using templates. It runs in current **Chrome or Edge** on
Windows and macOS. There is no server: frames are drawn on Canvas 2D, and video
is decoded and encoded with WebCodecs and read and written with Mediabunny.

The plan is in [docs/build-brief.md](docs/build-brief.md) and
[docs/requirements.md](docs/requirements.md). What has been done is in
[docs/progress.md](docs/progress.md), where to resume is in
[docs/status.md](docs/status.md), and open decisions are in
[docs/questions.md](docs/questions.md).

## Setup

Needs Node.js 22.12 or newer (Vitest 5 requires it; tested with Node 26), npm,
and a current **Chrome or Edge** (Chromium 120 or newer; tested with Edge 159
and Chromium 156 on Windows 11).

```
npm install
npm run check      # type check + all unit tests
```

## Run the editor

```
npm run dev
```

Open the printed address (for example `http://localhost:5173/`) in Chrome or
Edge. The app first runs its **startup checks** (WebCodecs, H.264 and AAC
encoding, fonts, storage, memory). Export is blocked only when a required check
fails; **Copy diagnostics** copies a plain-text report.

Then:

- **New project** opens the **template gallery**: filter by use case, watch the
  live previews, pick or create a **brand kit** (colours, font, logo, phone,
  address), and press "Use this template".
- The **editor** has the media bin (add phone clips and photos), the preview
  (Space plays, arrow keys step a frame, safe-zone overlay), the slot panel
  (text, focus point, camera move, watermark) and the clip strip (reorder,
  trim, "Auto-fill from the bin"). **Export** writes an H.264 + AAC MP4 at
  1080x1920, 30 fps in a background worker. The project is saved in the
  browser's storage (OPFS); after a reload, add the same files again to re-link
  them.
- **Showcase** builds a ready-to-send draft from a logo, up to three photos, a
  business name and a phone number, with a removable SAMPLE watermark.

Address options for testing: `?test` adds an "Add generated test media" button
and `window.editor`; `?fresh` ignores the saved project; `?template=<id>` starts
with that template; `?skipchecks` skips the startup screen;
`?test&fakefail=<check-id>` pretends a check failed.

Templates: `cafe-promo-01`, `restaurant-promo-02`, `event-recap-01` (30–45 s,
grows with the number of clips) and `product-closeup-01`.

## Commands

| Command | What it does |
| --- | --- |
| `npm run check` | `typecheck` then `test`. Run before every commit. |
| `npm run typecheck` | `tsc --noEmit` (strict TypeScript). |
| `npm test` | Vitest, once (`tests/**/*.test.ts`, no browser needed). |
| `npm run test:browser` | Playwright tests in `tests/browser` against the export-check page, headless, using the browser already installed (Edge on Windows, Chrome elsewhere; `BROWSER_CHANNEL` overrides). Downloads nothing. |
| `npm run benchmark` | Exports a 30 s project from generated media 3 times through the real export pipeline in headless Edge/Chrome and rewrites `docs/performance.md`. Set `BENCH_LABEL` to describe the machine. |
| `npm run dev` | The app (startup checks, gallery, editor, showcase). |
| `npm run gallery` | Motion gallery: every transition, text animation, camera move and caption style as a 2 s loop, a live cafe-promo-01 preview and a pixel determinism check. |
| `npm run media-check` | Media probing and proxy checks with generated files, plus "Probe your own files". |
| `npm run export-check` | The page behind `test:browser`: export, cancel, retry and queue checks by hand. |
| `npm run spike:s1` | S1 export proof: H.264 MP4 export, encoder benchmark. |
| `npm run spike:s2` | S2 decode proof: seek, scrub and memory with 4K and 1080p clips. |
| `npm run spike:s3` | S3 audio proof: voice + music mix with ducking, AAC encode, sync test. |
| `npm run spike:s4` | S4 Amharic text proof: font loading, wrapping, shrink-to-fit. |
| `npm run docs:manifest` | Regenerates `docs/manifest.md` from the manifest schema (a test fails when it is out of date). |
| `npm run build` | Type check and production build into `dist/`. |

Each page command prints a local address such as `http://localhost:5173/`.
Open it in Chrome or Edge. The spike and check pages have a **Copy report**
button or a status line with their results.

## Folders

```
docs/          build brief, requirements, progress, status, questions, manifest reference, performance record
spikes/        proof pages S1–S4 (kept as they were; they import shared code from src/)
scripts/       update-docs.mjs (docs:manifest), benchmark.mjs (benchmark)
src/
  app/         the app: main.tsx, startup/ checks, gallery/, editor/, showcase/; check pages
               motion-gallery/, media-check/, export-check/, benchmark/; fonts.ts; generated-media.ts
  engine/      scene interface and runner, easing, tweens, safe-zone presets, media fit, text layout, watermark
  motion/      transitions, text animations, camera moves (pure functions of progress)
  captions/    caption track model, editing, SRT/JSON, five styles, provider interface (manual only)
  media/       media model and probing, proxies, auto-fit, audio levels, ducking, mix plan, music manifest
  export/      export spec, worker pipeline, queue, H.264 + AAC encoding, audio mix rendering
  project/     project.json schema, migration, relative paths, storage
  brand/       brand kits and their storage
  showcase/    showcase template choice and draft building
  templates/   manifest schema, registry, shared toolkit, and one folder per template
  bench/       performance report formatting
tests/         Vitest tests; helpers/ (recording fake canvas), golden/ (template draw logs), browser/ (Playwright)
reference/     notes about the old HyperFrames clone (notes only, never code)
public/fonts/  reserved for bundled display fonts (empty; fonts load from src/app/fonts.ts)
```

A template is a folder `src/templates/<id>/` with a `manifest.json` (what the
operator can change, see [docs/manifest.md](docs/manifest.md)), a
`sample/inputs.json`, and a `scene.ts` that exports `scene`. Adding the folder
adds the template.

## Rules

The full rules are in [CLAUDE.md](CLAUDE.md). That file and
[.github/copilot-instructions.md](.github/copilot-instructions.md) must stay
identical. The most important ones:

- A scene is a pure function of time: `render(ctx, t, inputs)`. No `Date.now()`, no unseeded random, no DOM reads. The preview and the exporter call the same scene code.
- Always close `VideoFrame` and `AudioData`. Feature-detect encoders and say plainly when something is missing.
- Never assume Latin text. Test with Amharic and with a 200-character string. A template must still look good with an empty slot.
- No new dependency without a reason written in docs/progress.md. Prefer browser APIs.
- **Commit after every finished task**, after `npm run check` passes, and add a short note to docs/progress.md.

There are no lint or format tools in this repository, on purpose. Strict
TypeScript and the tests are the gate.
