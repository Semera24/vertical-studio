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

Needs Node.js 22.12 or newer (Vitest 5 requires it; tested with Node 26) and npm.

```
npm install
npm run check      # type check + all unit tests
```

## Commands

| Command | What it does |
| --- | --- |
| `npm run check` | `typecheck` then `test`. Run before every commit. |
| `npm run typecheck` | `tsc --noEmit` (strict TypeScript). |
| `npm test` | Vitest, once (`tests/**/*.test.ts`). |
| `npm run gallery` | Motion gallery: every transition, text animation, camera move and caption style as a 2 s loop, plus a live preview of the cafe-promo-01 template and a real-pixel determinism check. |
| `npm run spike:s1` | S1 export proof: H.264 MP4 export, encoder benchmark. |
| `npm run spike:s2` | S2 decode proof: seek, scrub and memory with 4K and 1080p clips. |
| `npm run spike:s3` | S3 audio proof: voice + music mix with ducking, AAC encode, sync test. |
| `npm run spike:s4` | S4 Amharic text proof: font loading, wrapping, shrink-to-fit. |
| `npm run dev` | The app itself (a placeholder until the editor, task B3). |
| `npm run build` | Type check and production build into `dist/`. |

Each `spike:*`, `gallery` and `dev` command prints a local address such as
`http://localhost:5173/`. Open it in Chrome or Edge. Each page has a
**Copy report** button or a status line with its results.

## Folders

```
docs/          build brief, requirements, progress, status, questions
spikes/        proof pages S1–S4 (kept as they were; they import shared code from src/)
src/
  app/         the app; app/motion-gallery is the gallery page; app/fonts.ts loads Noto Sans Ethiopic
  engine/      scene interface and runner, easing, tweens, safe zones (UNVERIFIED), media fit, text layout and fitting
  motion/      transitions, text animations, camera moves (pure functions of progress)
  captions/    caption track model, editing, SRT/JSON, five styles, provider interface (manual only)
  media/       audio levels, ducking, mix plan, music library manifest
  export/      shared H.264 video and AAC audio encoding for Mediabunny
  project/     project.json schema, migration, relative paths, folder storage
  templates/   manifest schema, registry, form fields, and one folder per template (cafe-promo-01)
tests/         Vitest tests; tests/helpers has a recording fake canvas context
reference/     notes about the old HyperFrames clone (notes only, never code)
public/fonts/  reserved for bundled display fonts
```

A template is a folder `src/templates/<id>/` with a `manifest.json` (what the
operator can change) and a `scene.ts` that exports `scene`. Adding the folder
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
