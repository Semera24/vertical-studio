# S2 findings and the proxy decision (Q13)

Written 2026-12-15 from the S2 results recorded in docs/progress.md
("2026-12-14 — Task S2: decode proof") and the S2 page code in
`spikes/s2-decode/`. The numbers below are real measurements from that run. The
S2 page was not re-run for this note.

## What was measured

Machine: HP ZBook, Windows 11, the Claude desktop app's built-in browser
(Chromium 156, 16 threads). **Nothing was measured on the Mac.**

Clips: synthetic, made in the page by `spikes/s2-decode/src/make-clip.ts`
(seeded noise tile plus a burned-in frame number), H.264 at 30 fps, **a key
frame every 1 s**, 60 s long.

| Clip | Stored size | Codec | File size |
| --- | --- | --- | --- |
| 4K | 3840×2160 with a 90° rotation flag → shown 2160×3840 | `avc1.640033` | 373 MB (~50 Mbps) |
| 1080p | 1920×1080 landscape | `avc1.640032` | 113 MB (~15 Mbps) |

Each test decodes with Mediabunny's `VideoSampleSink` (WebCodecs `VideoDecoder`
inside) and draws to a 1080×1920 canvas.

| Measurement | 4K | 1080p run 1 | 1080p run 2 |
| --- | --- | --- | --- |
| Open + first frame | 251 + 86 ms | 68 + 26 ms | — |
| Random seek (50 seeded), mean / p95 / max | **83.5** / 129.8 / 138.6 ms | 50.5 / 75.5 / 80.1 ms | 53.8 / 75.5 / 221.1 ms |
| Sequential decode + draw | **132 fps** | 408 fps | 226 fps |
| Fast scrub: frames drawn of 120 inputs | 40 | 63 | 24 |
| Fast scrub latency, mean / p95 | 83.5 / 149.4 ms | 55.7 / 75.1 ms | 96.6 / 138.1 ms |
| Settle after the last input | 155 ms | 44 ms | 53 ms |
| Wrong frames (seek and scrub) | 0 | 0 | 0 |
| JS heap peak during the tests | 135 MB | 159 MB | 174 MB |

Memory: only the JS heap was measured (`performance.memory`, Chromium only).
**Decoder and GPU memory were not measured**; a web page cannot see them.

## What the numbers mean

**Scrubbing (editor preview).**
- 1080p: a seek takes about 50–55 ms on average, so a scrub trails the hand by
  about one seek. It feels fair, not instant.
- 4K: about 85 ms on average and 150 ms at p95. Scrubbing works and is never
  wrong, but it lags visibly. Only about 7–20 distinct frames a second appear
  during a fast drag.
- Correctness is solid: no wrong frame and no flicker in any run, because the
  newest request wins and the canvas only receives whole frames.

**Export.** Export reads frames in order, not by seeking. Sequential decode ran
at 132 fps for 4K and 226–408 fps for 1080p: 4 to 13 times faster than real
time at 30 fps. Decoding the originals will not be the export bottleneck on
this machine; drawing and encoding will be (see Q23).

**Playback (preview at 1×).** Needs 30 fps sequential decode; 4K gives 132 fps
here, so playback of originals is fine on this machine.

## Decision rule (proposed thresholds — the user's proposal, not measured limits)

> If the average random seek on 4K is above **150 ms**, or sequential decode is
> below **30 fps**, then proxy generation (Q15) is mandatory before the editor
> (Q18), and clips above 1080p must use proxies for preview. Otherwise proxies
> are optional and used only for clips above 1080p.

These thresholds were proposed by the user in the Q10–Q24 task list. They are
marked as proposed in the code (`PROXY_THRESHOLDS` and `decideProxyPolicy` in
`src/media/proxy-policy.ts`, tested in `tests/proxy-policy.test.ts`) and here.

**Which case applies on this machine:** 4K average seek **83.5 ms ≤ 150 ms**
and sequential decode **132 fps ≥ 30 fps**. So **proxies are optional**: they
are used only for clips above 1080p, and the editor (Q18) does not have to wait
for them. Q15 still builds proxy generation, behind a setting.

## Risks

1. **Synthetic clips with 1 s key-frame spacing.** Seek time grows with the
   distance to the previous key frame. Phone cameras often use 1–2 s, and some
   use longer gaps or variable frame rate. Real clips may seek slower than
   measured, possibly past the threshold.
2. **The Mac was not measured.** The MacBook M1 has 8 GB of shared memory. Its
   hardware decoder is fast, but decoder and GPU memory under a 4K scrub are
   the main open risk. If the Mac crosses the threshold, the rule says proxies
   become mandatory there; the setting should then default to on.
3. **HEVC was not tested.** iPhones record HEVC by default, often 10-bit HDR.
   Whether Chrome can decode it depends on the operating system and GPU. Q14
   checks this per clip with `VideoDecoder.isConfigSupported` and explains
   when a clip must be converted.
4. **Run-to-run variation.** The two 1080p runs differed by up to 2× (226 vs
   408 fps). A hidden browser pane is throttled; the cause was not pinned down.
5. **Scrub p95 at 4K (149 ms) sits right at the 150 ms line**, even though the
   rule uses the average. A slower machine or real clips could tip it.
6. **Memory beyond the JS heap is unknown.** Read Chrome's Task Manager (Shift+Esc,
   "GPU Memory") during a 4K scrub on both machines.

## What a human should do

- Run `npm run spike:s2` on the Mac and on the ZBook with real phone clips
  (an iPhone HEVC clip and an Android H.264 clip, both portrait). Compare the
  4K average seek and the sequential fps against the thresholds above.
- If either machine crosses a threshold, turn the proxy setting on by default
  for that machine (or for everyone) and record it in docs/status.md.
