# Template manifest reference

<!-- Generated from src/templates/manifest.ts by src/templates/manifest-doc.ts. Do not edit by hand: run `npm run docs:manifest`. -->

Every template folder has a `manifest.json`. The zod schema in
`src/templates/manifest.ts` is the source of truth; this page is generated from it.
Examples come from `src/templates/cafe-promo-01/manifest.json` where that template
uses the field. "Required: no" with a default means the default is filled in when
the field is left out.

Rules the table cannot show:

- Slot keys must be unique within a manifest.
- In a text slot, `fit.minPx` must not be larger than `fit.maxPx`.

## Top-level fields

| Field | Type | Required | Default | Constraints | Example | Meaning |
|---|---|---|---|---|---|---|
| `id` | string | yes | — | matches `^[a-z0-9]+(-[a-z0-9]+)*$` | `"cafe-promo-01"` | Template id, also its folder name. |
| `name` | string | yes | — | length ≥ 1 | `"Cafe promo, 30 s"` | Name shown in the gallery. |
| `tags` | array of string | no | `[]` | items length ≥ 1 | `["restaurant","cafe","promo"]` | Use-case tags for the gallery filter. |
| `format` | object | yes | — | no other keys | — | Output format; only 1080x1920 at 30 fps is allowed. |
| `format.width` | literal 1080 | yes | — | — | `1080` | Output width in pixels. |
| `format.height` | literal 1920 | yes | — | — | `1920` | Output height in pixels. |
| `format.fps` | literal 30 | yes | — | — | `30` | Frames per second. |
| `format.duration` | number | yes | — | > 0, ≤ 180 | `30` | Video length in seconds (the longest, when the length is variable). |
| `format.variable` | object | no | — | no other keys | — | Optional: the length follows the number of filled clips, clamped between minDuration and duration. |
| `format.variable.minDuration` | number | yes | — | > 0 | `30` | Shortest video, seconds. |
| `format.variable.fixedS` | number | yes | — | ≥ 0 | `6` | Seconds that do not depend on the clips (title and end card). |
| `format.variable.perClipS` | number | yes | — | > 0 | `2.5` | Seconds added per filled media slot. |
| `slots` | array of media slot \| image slot \| text slot | yes | — | at least 1 item | — | What the operator fills in; keys must be unique. |
| `theme` | object | yes | — | no other keys | — | Colours and font. |
| `theme.primary` | string | yes | — | matches `^#[0-9a-fA-F]{6}$` | `"#c0392b"` | Main brand colour, #rrggbb. |
| `theme.secondary` | string | no | — | matches `^#[0-9a-fA-F]{6}$` | `"#f5b301"` | Second brand colour, #rrggbb. |
| `theme.font` | string | yes | — | length ≥ 1 | `"Noto Sans Ethiopic"` | Font family; must be one of the bundled fonts. |
| `transition` | object | no | `{"id":"crossfade","duration":0.4}` | no other keys | — | The one transition family used between clips. |
| `transition.id` | "cut" \| "crossfade" \| "slide-up" \| "slide-down" \| "slide-left" \| "slide-right" \| "zoom-push" \| "wipe" | yes | — | — | `"slide-up"` | Transition family from src/motion/transitions.ts. |
| `transition.duration` | number | yes | — | ≥ 0.2, ≤ 0.6 | `0.4` | Seconds. |
| `music` | object | no | `{"default":null,"duckUnderVoice":true}` | no other keys | — | Background music. |
| `music.default` | string \| null | no | `null` | length ≥ 1 | `null` | Library track id, or null for no music. |
| `music.duckUnderVoice` | boolean | no | `true` | — | `true` | Lower the music while a voice is speaking. |
| `captions` | object | no | `{"supported":false,"style":"bold-bottom"}` | no other keys | — | Caption settings. |
| `captions.supported` | boolean | yes | — | — | `true` | Whether the template shows captions. |
| `captions.style` | "plain" \| "bold-bottom" \| "word-highlight" \| "boxed" \| "karaoke" | no | `"bold-bottom"` | — | `"bold-bottom"` | Caption style from src/captions/styles.ts. |

## Slots

`slots` is a list. Each slot is one of the kinds below, chosen by its `type` field.

### `media` slot

A video clip or photo slot.

| Field | Type | Required | Default | Constraints | Example | Meaning |
|---|---|---|---|---|---|---|
| `slots[media].key` | string | yes | — | matches `^[a-z][a-zA-Z0-9]*$` | `"clip1"` | Unique name of the slot inside this template; the scene reads inputs by this key. |
| `slots[media].type` | literal "media" | yes | — | — | `"media"` | A video clip or photo slot. |
| `slots[media].label` | string | no | — | length ≥ 1 | `"Opening clip"` | Name shown in the editor form; the key is used when missing. |
| `slots[media].accepts` | array of "video" \| "image" | yes | — | at least 1 item | `["video","image"]` | Which media kinds the slot takes. |
| `slots[media].maxDuration` | number | no | — | > 0 | `7` | Longest part of a video clip used, in seconds. |
| `slots[media].required` | boolean | no | `false` | — | `true` | Export is blocked while a required slot is empty. |

### `image` slot

A still image slot, such as a logo.

| Field | Type | Required | Default | Constraints | Example | Meaning |
|---|---|---|---|---|---|---|
| `slots[image].key` | string | yes | — | matches `^[a-z][a-zA-Z0-9]*$` | `"logo"` | Unique name of the slot inside this template; the scene reads inputs by this key. |
| `slots[image].type` | literal "image" | yes | — | — | `"image"` | A still image slot, such as a logo. |
| `slots[image].label` | string | no | — | length ≥ 1 | `"Logo"` | Name shown in the editor form; the key is used when missing. |
| `slots[image].required` | boolean | no | `false` | — | `true` | Export is blocked while a required slot is empty. |

### `text` slot

A text slot, fitted into a measured box.

| Field | Type | Required | Default | Constraints | Example | Meaning |
|---|---|---|---|---|---|---|
| `slots[text].key` | string | yes | — | matches `^[a-z][a-zA-Z0-9]*$` | `"headline"` | Unique name of the slot inside this template; the scene reads inputs by this key. |
| `slots[text].type` | literal "text" | yes | — | — | `"text"` | A text slot, fitted into a measured box. |
| `slots[text].label` | string | no | — | length ≥ 1 | `"Headline"` | Name shown in the editor form; the key is used when missing. |
| `slots[text].lang` | array of "am" \| "en" | no | `["am","en"]` | at least 1 item | `["am","en"]` | Languages the slot is tested with. |
| `slots[text].pattern` | "phone" | no | — | — | `"phone"` | Input check applied by the form. |
| `slots[text].maxChars` | integer | no | — | > 0 | `28` | Soft hint for the form counter only; the real limit is fit. |
| `slots[text].fit` | object | yes | — | no other keys | — | The measured box the text must fit in. |
| `slots[text].fit.width` | integer | yes | — | ≥ 40, ≤ 1080 | `720` | Box width in pixels at 1080x1920. |
| `slots[text].fit.maxLines` | integer | yes | — | ≥ 1, ≤ 6 | `2` | Most lines the text may use. |
| `slots[text].fit.maxPx` | integer | yes | — | ≥ 12, ≤ 400 | `104` | Largest font size in pixels; text starts here. |
| `slots[text].fit.minPx` | integer | yes | — | ≥ 12, ≤ 400 | `56` | Smallest font size the text shrinks to; must not exceed maxPx. |
| `slots[text].fit.wordSplit` | boolean | no | `false` | — | `false` | Allow a word wider than the box to be split between characters. |
| `slots[text].fit.overflow` | "truncate" \| "shrink" | no | `"truncate"` | — | `"truncate"` | "truncate" ends with "…" at minPx; "shrink" keeps shrinking and never drops characters. |
| `slots[text].example` | string | no | — | — | `"Selam Cafe"` | Sample text for previews and tests; never drawn when the slot is empty. |
| `slots[text].required` | boolean | no | `false` | — | `false` | Export is blocked while a required slot is empty. |
