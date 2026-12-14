# Open questions

Each question has my recommended answer. Where the code had to pick something,
it uses the safe choice below and is marked in the code. Priority order is set
in Q9; until then, newest at the bottom.

## Ducking threshold, lookahead and hold (Q1, Q6)

Question: what counts as "voice is active"? The task fixes the depth (12 dB),
window (50 ms), attack (~50 ms) and release (~300 ms) but not the threshold.

Recommended: threshold -40 dBFS window RMS, 50 ms lookahead (the export is
offline, so the music is already down when the first word starts) and 200 ms
hold to bridge gaps between words so the music does not pump. Code:
`DEFAULT_DUCKING` in `src/media/audio-ducking.ts`. Needs listening tests on real
phone voice-overs with room noise: noisy recordings may sit above -40 dBFS all
the time, which would keep the music ducked for the whole video.

## S3 file-mode video length (Q1)

Question: in the S3 spike's "my files" mode, how long is the video?

Chosen (spike only): the voice length, clamped to 5–30 s; music plays once from
0 s and is cut at the end; no fades. Code: `exportDurationS` in
`spikes/s3-audio/src/util.ts`. In the real app the template length decides.
