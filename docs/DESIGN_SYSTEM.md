# Design system — "Christmas clay"

The visual language of the three web screens (teacher dashboard, classroom display, scanner phone). Everything below
is implemented in `apps/web/src/index.css` (Tailwind 4 `@theme` tokens + three utilities) and `apps/web/src/components/`.
The numbers in this document are measured from the real tokens; `apps/web/test/theme-contrast.test.ts` fails the build if
a pair the UI relies on drops below its WCAG threshold, so the tables cannot silently go stale.

## 1. Principles

| Principle | What it means in practice |
| --- | --- |
| **Readable from the back of a classroom** | The projector uses fluid `text-hud-*` sizes (headline 4.4 vw, up to 6.5 rem), white/gold on deep night blue (12–17 : 1), ten team chips that never scroll. |
| **A toy, not a spreadsheet** | *Claymorphism*: thick borders, large radii, a hard under-edge shadow plus a soft drop shadow and an inner highlight. Raised things look pressable and press down 4 px when pressed. |
| **State is never colour alone** | Every status carries a word, and the status components add an icon (`Live · 12 ms`, `Answers are open` with a check, `Game paused` with a pause glyph). |
| **Big targets, forgiving taps** | Every control is at least 48 px high (`md` 48, `lg` 56, `xl` 64); the teacher's phone is used standing up, often one-handed. |
| **Calm when asked** | `prefers-reduced-motion` removes decorative animation everywhere (CSS, GSAP and the 3D scene read the same media query). |
| **Thai-ready** | Mali (Thai glyphs) is bundled next to Fredoka; all copy lives in a typed catalogue (`src/i18n`), never in components. |

Two surfaces: **snow** (light) for the teacher tools and the phone, **night** (dark) for the projector. The `.surface-night`
class swaps the focus ring from ink to gold.

## 2. Palette

Defined with `--color-*: initial` first, so *only* these colours exist (no accidental Tailwind defaults).

| Role | Token(s) | Hex | Used for |
| --- | --- | --- | --- |
| Page / card | `snow`, `white` | `#fffbf5`, `#ffffff` | backgrounds on light surfaces |
| Quiet fills | `frost`, `mist` | `#eaf2fb`, `#d3e0f0` | disabled controls, table stripes, resting borders |
| Control edge | `edge` | `#6f83a3` | input borders, disabled outlines (3.7 : 1 on snow) |
| Text | `ink`, `ink-soft` | `#14213d`, `#3f4f6b` | body text (15.5 : 1) and secondary text (8.0 : 1) |
| Projector | `night-950/900/800/700` | `#060f20` … `#17386a` | main screen background, scene sky, overlay |
| Primary / good | `holly-100/600/700/800` | `#ddf3e4`, `#15803d`, `#116a33`, `#0d5228` | primary button (white on 600 = 5.0 : 1), "ok" badges |
| Brand / danger | `cherry-100/600/700/800` | `#fde3e6`, `#c8102e`, `#a30d26`, `#7e0a1d` | logo disc, destructive button (white on 700 ≈ 8 : 1), errors |
| Accent / warning | `gold-100/400/500/700` | `#fff1c2`, `#ffd23f`, `#f5b301`, `#8a5a00` | headline accent on night (12.0 : 1), accent button (ink on 400 = 11.1 : 1), focus glow |
| Information | `ice-100/400/700` | `#dcf0fc`, `#7cc8f2`, `#14588a` | info notices, links on night (9.4 : 1) |
| Medals (Phase 4) | `gold-400/700`, `silver-300/700`, `bronze-400/800` | `#ffd23f`/`#8a5a00`, `#c2ccdb`/`#46546b`, `#e3a05a`/`#6e3b0e` | the disc (fill + rim) of the 1st / 2nd / 3rd place on the race plates and the podium ranking; the **place number is always printed on it** |

Team colours are **data** (`content/teams.json`), not tokens. The theme test checks every team colour for ≥ 3 : 1 against
the night background and picks ink or white text per team (`lib/color.ts → readableTextColor`). Some brand-saturated
colours (e.g. `#E63946`) only reach ~4.2 : 1 with white; they are only ever used for the large emoji badge, never for text.

## 3. Typography

| | |
| --- | --- |
| Display / headings | `Fredoka Variable` (rounded, friendly) → `Mali` → `ui-rounded` → `system-ui` |
| Body | same stack + `Noto Sans Thai`, `Leelawadee UI`, `Tahoma` for devices without the bundled fonts |
| Self-hosting | `@fontsource-variable/fredoka` and `@fontsource/mali` (Thai subset, weights 400/600/700); no Google Fonts request, so the game works behind school filters and the CSP can stay `font-src 'self'` |
| Base | 16 px, line-height 1.5; headings 1.15 with `text-wrap: balance` |

Projector sizes are fluid, so the layout is identical at 720p, 1080p and 4K:

| Token | `clamp()` | At 1920 px wide |
| --- | --- | --- |
| `text-hud-xs` | 0.875 rem – 1.375 rem, 0.95 vw | 18 px |
| `text-hud-sm` | 1 rem – 1.75 rem, 1.2 vw | 23 px |
| `text-hud-md` | 1.25 rem – 2.5 rem, 1.7 vw | 33 px |
| `text-hud-lg` | 1.75 rem – 4 rem, 2.8 vw | 54 px |
| `text-hud-xl` | 2.25 rem – 6.5 rem, 4.4 vw | 84 px |

## 4. Shape, depth and spacing

* Radii: `--radius-clay` 1.5 rem (cards, buttons), `--radius-clay-sm` 1 rem (inputs, chips).
* Spacing is Tailwind's 4 px scale; gaps between controls are ≥ 8 px so thumbs do not hit neighbours.
* **`clay`** — 3 px border + `0 5px 0 var(--edge)` hard under-edge + soft drop shadow + 3 px white inner highlight; components set `--edge` per variant.
* **`clay-pressable`** — lifts 2 px on hover (only where hover exists), sinks 4 px on press, `touch-action: manipulation`, no hover change when disabled.
* **`clay-inset`** — the sunken look of text fields.
* Focus: a 3 px ink ring with 3 px offset on every focusable element (gold on night); never removed.

## 5. Components (`apps/web/src/components`)

| Component | Notes |
| --- | --- |
| `Button` | variants `primary` (holly), `secondary` (white/ink), `danger` (cherry), `accent` (gold); sizes `md`/`lg`/`xl`; optional icon; `loading` shows a spinner, sets `aria-busy` and blocks clicks |
| `Badge` | tone (`ok`, `warn`, `error`, `info`, `neutral`) + text, and an icon for every status badge (the word is always there, so colour is never the only signal) |
| `Notice` | inline message; errors are `role="alert"`, everything else `role="status"`; optional action slot |
| `Card` | titled surface with an associated heading id |
| `CodeInput` | six-character pairing code: upper-case keyboard, auto-upper-casing, drops look-alike characters (0/O/1/I) and spaces/dashes, no autocorrect/spellcheck/autofill, "Go" enter key, 64 px tall |
| `ConnectionBadge` | `Live · 12 ms`, `Syncing…`, `Reconnecting…`, `No internet`, `Disconnected` — icon + word |
| `ConfirmDialog` | native `<dialog>` with `showModal()`: focus trap, Esc to cancel, used for *End game* and *Disconnect all devices* |
| `QrImage` | QR code from a data URL with a descriptive `alt` |
| `PageShell`, `BrandMark`, `Spinner`, `Icon` | layout, logo, loading indicator, one inline-SVG icon set (no emoji as icons) |
| `AppErrorBoundary`, `OutdatedNotice` | last-resort error screen; "this page is out of date, reload" for protocol mismatches |

### Quiz patterns (Phase 3)

Built from the same tokens; the colour pairs below are read from the components' own class strings by
`test/theme-contrast.test.ts`, so a change that drops one under its threshold fails the build.

| Pattern | Where | Notes |
| --- | --- | --- |
| **Letter badge** | `display/question/tile-style.ts → LETTER_BADGE` | A cherry-600 · B ice-700 · C gold-400 (ink text) · D holly-600 — four different colours **and** the letter itself, so the tiles are told apart by shape and word, not only hue; all ≥ 4.5 : 1 |
| **Answer tile** | `OptionTile`, `PictureTile` | three states: *open* (white, night border), *correct* (holly-100 with a tick **and** the words "Correct answer"), *wrong* (frost, pale but not see-through, so its text stays readable). The picture quiz uses a single row of four tiles (`OptionGrid layout="row"`), the other two a 2 × 2 grid |
| **Team chip sticker** | `display/team-status.ts → CHIP_STICKER` | a round tick / cross / dash on the chip's corner; before the reveal only the tick ("Answered") exists, never a verdict. The sentence under the team name carries the same status in words |
| **Reveal footer** | `StageFooter` | the progress line before the reveal ("N of 10 teams have answered"), the answer line after it ("The answer is B · 1 of 10 teams got it right") |
| **Scanner tile status** | `scanner/TeamReadings.tsx`, `tile-status.ts` | one word per state (*Sending…, Sent C, Already C, Answered, Answer again, Tap to send, Not accepted, Not sent*) with the tile a real `<button>` only when tapping can do something (≥ 48 px) |
| **Answer row** | `teacher/panel/AnswerRow.tsx` | a responsive list, not a table: it adapts to the **width of its own column** with container queries (`@container`, `@min-[40rem]:`, `@max-[24rem]:`), because at a 1024 px window the panel sits in a narrow left column and viewport breakpoints would pick the wrong layout. Status = icon + word; the Reopen / Enter buttons keep their words (icons drop out first when the column is very narrow) |

### Race, battle and podium patterns (Phase 4)

The 3D scenes carry no text: everything a person must read is **HTML laid over the canvas**, so Thai and English are crisp,
selectable, scalable and in the fonts above. The overlays use the same tokens and are in the contrast test.

| Pattern | Where | Notes |
| --- | --- | --- |
| **Race plate** | `scene3d/race/RacePlates.tsx` | one clay plate per team, level with its lane: emoji badge in the team colour, name, points, and the medal disc for the top three. Its lettering is sized from the lane pitch (`plate-size.ts`) and never drops below what can be read from the back of a classroom. The `<li>` has one `aria-label` ("Red Rockets, 100 points, First place"), the printed pieces are `aria-hidden`, so a screen reader hears each team once |
| **Medal** | `race/medals.ts → MEDAL_STYLE` | gold / silver / bronze fills with a dark rim **and the number 1 / 2 / 3** — colour is never the only cue. A team without points has no medal; teams on equal points share one |
| **Race caption** | `race/RaceCaption.tsx` | lower third: the outcome of the battle (gold), who is in front (white) and the award of the leg (cherry), `aria-live="polite"` |
| **Damage pop** | `boss/DamagePops.tsx`, `.damage-pop` in `index.css` | "Hit! −10" floating up from the Grinch for 1.3 s in four fixed columns (`pop-slot.ts`) so ten pops in a row never overlap; the HUD meter and caption say the same in words |
| **Boss caption** | `boss/BossCaption.tsx` | "7 hits this round · 50 strength left", or "The Grinch is down! Every right answer still scores points." |
| **Strength meter** | `display/BossMeter.tsx` | `role="meter"`; the number is printed next to the bar; steps down blow by blow while a round plays out |
| **Podium ranking** | `podium/PodiumRanking.tsx` | all ten teams as a list: place disc (medal colours for 1–3, "–" for everybody when nobody scored), emoji badge, name, points; ties share the place number |
| **Award pill** | `podium/PodiumAwards.tsx` | one cherry pill per award, as words ("Boss Buster: Red Rockets and Dasher (5 right)") |

Projector text for questions uses `text-hud-lg` for the prompt and answers, so a question and its four answers are readable at
≈ 54 px on a 1920-px screen; the layouts were checked at 1920 × 1080 and 1280 × 720 with no scrolling.

## 6. Motion

| What | How | Reduced motion |
| --- | --- | --- |
| Hover / press / colour changes | CSS, 160 ms ease-out | durations forced to 0.01 ms |
| Phase banner on the projector | GSAP: headline and detail spring in (`y 28 → 0`, `opacity 0 → 1`, 0.45 s, `back.out(1.4)`, 0.08 s stagger) whenever the banner key changes | no tween, text just changes |
| `float`, `live` keyframes | decorative, infinite | disabled |
| 3D scene | slow idle motion, falling snow, `frameloop: 'always'` | `prefers-reduced-motion` is read live; the scene switches to `frameloop: 'demand'` (no animation), as it also does while the game is paused |
| The race | the reindeer start lane by lane, ease into a gallop and ease out; the leader hops and cheers when it has stopped | everybody is shown where they finished; nothing runs |
| The battle | baubles arc to the Grinch one team after another, the meter steps down as each lands, "Hit! −10" pops, the Grinch topples at 0 | nothing is played: the meter and the Grinch show the published state at once |
| The podium | winners proud, the fans cheer, confetti falls | still poses, no confetti motion, the ranking list is the same |

Motion always conveys meaning (new phase, answers opened) and never carries information on its own.

## 7. Accessibility checklist (enforced where possible)

* Text pairs ≥ 4.5 : 1, large text and control borders ≥ 3 : 1 — `test/theme-contrast.test.ts`.
* Colour is never the only signal — every status has a word, status components add an icon (component tests).
* Touch targets ≥ 44 px — size map in `Button`; form controls `min-h-11`+.
* Keyboard: every action is a real `<button>`/`<a>`/`<input>`, visible focus ring, dialogs trap focus and close on Esc.
* Live regions: connection and answer-state changes use `role="status"`/`aria-live="polite"`; errors use `role="alert"`.
* The projector layout is verified at 1920×1080 with no scrolling; the phone layout at 390 px with no sideways scroll (`e2e/run-e2e.mjs`).

## 8. Internationalisation

All user-visible strings are keys in `src/i18n/en.ts` (typed `MessageKey`), looked up with `t('key', { placeholders })`.
`<html lang="en">` is static today; `setLocale` already keeps the attribute in sync. To ship Thai: add `th.ts` typed as
`Catalogue` (the compiler then lists every missing key), add `'th'` to `Locale` and call `setLocale('th')`. Guidelines for
Thai copy (not yet exercised): no letter-spacing, line-height ≥ 1.3, allow 30 % more width than English for buttons. Quiz content is separate data (`content/`), also locale-aware by design (see `docs/GDD.md`).

## 9. Known limitations

* The 3D scenes are **procedural stand-in art** (reindeer, Santa, Grinch, sleigh, village, arena, lair, podium, tree,
  presents — all built in code from primitives), including the two films of Phase 5. Nobody has modelled, rigged or
  textured them (see `docs/ARCHITECTURE.md` §9). There is no bloom and no real shadow.
* The films' caption plate (`StoryCaptions`) carries English and Thai at the bottom of the picture; every film caption has both
  languages, and the sound the films make is always paired with the words.
* No dark theme for the teacher tools (the classroom is bright; the projector already uses the dark surfaces).
* The 40 pictures of the picture quiz are **generated samples** (emoji font + a few SVGs), not designed art
  (`docs/ARCHITECTURE.md` §9); and pronunciation uses the browser's voice until somebody records the words.
* The Teams table of the dashboard scrolls sideways on a phone-sized window (the question panel does not); a Phase 1 layout.
* Only English copy exists; the Thai catalogue is structure-ready, not translated.
