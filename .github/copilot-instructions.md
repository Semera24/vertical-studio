# Rules for this repository

Product: a local web app that makes 1080x1920, 30 fps vertical promo videos
from phone clips and photos, using templates. Read docs/requirements.md and
docs/build-brief.md before large changes.

## Stack
- TypeScript (strict), Vite, React. Runs in current Chrome and Edge on
  Windows and macOS only. No other browsers.
- Frames are drawn on Canvas 2D. Video is decoded and encoded with WebCodecs
  and read and written with Mediabunny.
- No server. No network calls except optional, clearly separated caption
  providers.

## Hard rules
- A template scene is a pure function of time: render(ctx, t, inputs). No
  Date.now(), no unseeded random, no DOM reads.
- The preview and the exporter must call the same scene code.
- Always call VideoFrame.close() and AudioData.close() when done.
- Feature-detect with VideoEncoder.isConfigSupported and show a clear message
  on failure.
- No hard-coded path slashes, no shell commands, nothing macOS-only.
- Never assume Latin text. Test text with Amharic and with a 200-character
  string.
- A template must still produce a good video when a slot is empty.

## Working style
- Small changes. After each task run `npm run typecheck` and `npm test` and
  report the results.
- No new dependency without saying why. Prefer the browser's built-in APIs.
- Ask if a requirement is unclear. Do not guess.
- Commit after every finished task.
- CLAUDE.md and .github/copilot-instructions.md hold the same rules. Keep the
  two files identical.
- After each task, add a short note to docs/progress.md: what changed, what is
  unfinished, what you were unsure about.
