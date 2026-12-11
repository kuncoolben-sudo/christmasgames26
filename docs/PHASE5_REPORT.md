# Phase 5 report — the opening and ending films, the sound, and the upgraded 3D models

> **Status: Phase 5 is built, tested and documented (2026-12-11). It has been verified in simulation only: no real classroom
> computer, projector, speakers, iPhone, Supabase project or hosted deployment was involved; the frame rate has only been
> measured with software rendering, and the sound has been measured but never listened to by a person.** The Phase 2
> acceptance with a real iPhone is still pending ([PHASE2_REPORT.md](PHASE2_REPORT.md), [CARDS.md §8](CARDS.md)).
> Scope of the phase: 3D assets, animation, sound effects, the opening film and the ending film. **Phase 6 (integration
> testing and cloud deployment) has not been started** and will not be until the owner asks for it ([CLAUDE.md](../CLAUDE.md)).

## 1. Summary

Before this phase the projector played no music, the opening and the ending were the Phase 1 stack-check screen (snow and a
gift box), and the story the game promises — the Grinch beats Santa and steals the presents; Santa forgives him — was told
nowhere. Phase 5 tells it, in two short films on the projector, and gives the whole game a soundtrack.

What each screen does now:

| Screen | Phase 5 behaviour |
| --- | --- |
| **Projector — the opening film** | in the `intro` phase a **61-second film in seven shots** plays on its own 3D stage: the village on Christmas Eve → Santa's sleigh over the rooftops → the Grinch watching from his mountain → his trap brings the sleigh down → the presents go into his sack → Santa alone and sad → the ten team reindeer rally. A caption plate carries every line in **English and Thai**; the music and the sounds change with the mood; the picture dips to black between shots |
| **Projector — the ending film** | in the `ending` phase a **67-second film in seven shots**: the Grinch is beaten (or **worn out**, if the boss still had HP — only that shot's words change) → Santa walks up to him with a present → gives it → the Grinch's heart grows three sizes → the presents are given back → the village lights come on under fireworks and northern lights → "Merry Christmas, everyone!" with confetti |
| **Projector — the sound** | the **music follows the phase** (lobby, quiz, race, boss, victory; each film picks its own music shot by shot) and a **sound marks what happens** on screen: a question appears, each team's answer arrives (the pitch climbs team by team), answers close, the reveal, the race start and finish, the Grinch's sting, every bauble thrown and hit, the Grinch's fall, the victory fanfare and confetti. Nothing sounds before the teacher presses **Enable sound**; then *Mute*, *Stop music* and *Test sound* appear |
| **Projector — race, boss, podium** | unchanged pictures, now with their sounds |
| **Teacher dashboard** | unchanged — *Next step* leaves a film at any moment, as it leaves any phase |
| **Scanner phone** | unchanged |
| **`/story` (new)** | plays either film — and the *worn out* variant of the ending — without a game: play, pause, a scrubber, a button per shot, still pictures, 16:9 and 4:3 |
| **`/sounds` (new)** | the sound check page: every cue with a play button, for listening on the classroom speakers |

| | |
| --- | --- |
| Rules delivered | **none changed.** The server, the shared contract and the database are untouched: protocol version stays **3**, there is **no new migration**, the films and the soundtrack are decided by the projector from the published view alone |
| The films | data and a clock ([GDD §10](GDD.md)): a film is a pure function of its clock, so it can be paused, scrubbed, shown as one still per shot (reduced motion) and tested without a GPU |
| The sound pack | `@reindeer/sound`: **30 original cues synthesized by code** — 22 effects and ambience, 8 music loops, 213 s in all, **4.1 MB** as Ogg + MP3 (1.5 MB of Ogg, 2.6 MB of MP3), committed, so nobody needs a tool to run the game |
| Code added | against `main`: web ≈ 8,300 lines · `packages/sound` ≈ 2,600 · e2e ≈ 300, **plus ≈ 5,400 lines of tests**; 234 files changed (documents and generated audio included) |
| Automated tests | **2,337 tests in 157 files** (Phase 4 had 1,642 in 124): shared 69 · cards 23 · vision 78 · server 440 · **sound 336** · web 1,391 (Phase 4: 1,032) — §3.5 |
| Browser run | `npm run e2e`: **40 steps** (34 in Phase 4), WebGL required, under the production security headers; 159 s on the development machine. Six new steps (§3.4). Two new screenshots in [`docs/screenshots/`](screenshots) |
| Dependencies | **no new third-party dependency** (Howler and Three were installed in Phase 1); one new workspace package, `@reindeer/sound`; `npm audit --omit=dev --audit-level=high`: **0 vulnerabilities** |

**What was verified, and how.** The films as pure functions (every beat on its sound, every position finite and inside the
world, no jump inside a shot, the subjects inside the safe box for 16:9 and 4:3); the soundtrack as pure functions (which
music for which phase, which sound for which change); every component with Testing Library; the sound files by reading
them back (format, length, loudness, clipping, loop seams); every shot of both films rendered in a real browser, looked at
and measured; and the **whole game in real Chromium with WebGL**, from the lobby through the opening film, the lesson, the
ending film and the podium, with the music of every phase checked.

**What was NOT verified, and it matters.** Nobody has seen this on a real classroom computer or projector, so **the frame
rate there is unknown**. **Nobody has listened to the sound**: it is synthesized, and "it passes the measurements" is not
"it sounds good". Every character and prop is still a **code-built stand-in**, not artist-made art. The pronunciation of the
vocabulary words is still the browser's own voice — **no recordings were made**. The Thai captions were written by the
developer and have not been read by a Thai teacher. Only Chromium ran. See §6.

## 2. Deliverables

| Area | What | Where |
| --- | --- | --- |
| Sound pack | the cue registry (data only), a small synthesis library (filters, reverb, echo, limiter, WAV writer), the instruments, a score language, the composition of every cue, the build that renders the files and a verifier that reads them back | `packages/sound/` ([README](../packages/sound/README.md)), files in `apps/web/public/audio/` |
| Audio Manager | cue bank (all 30 cues load when the sound is switched on), one music at a time with fades and ducking under effects, mute and music switch, the browser-voice pronunciation from Phase 3 | `features/audio/` |
| Soundtrack | the music of each phase, the sound of each moment (answer ticks, race, battle, podium), a scheduler for sounds that follow the picture, the hook the display calls | `features/display/soundtrack/` |
| Sound check page | every cue, with play buttons, at `/sounds` | `features/sounds/` |
| Cinematic engine | keyframe tracks and easings, a pausable clock, the script types and their checks, the director (fires captions and sounds on time, re-applies the music after a seek), the runner that holds a film outside React, the `useStory` hook, the bilingual caption plate, stills for reduced motion, the dip to black | `features/cinematics/` |
| The two films | seven shots each, every caption in English and Thai, every sound on its beat | `features/cinematics/scripts/intro.ts`, `ending.ts` |
| Film stage | one film clock for the camera, the night light, the veil and every actor; a resting canvas is redrawn when the clock moves; the choreography of every actor per shot | `features/scene3d/story/` (`stage/`, `choreography/`, `props/`, `parts/`) |
| 3D models | Santa (jolly, sad, walking, sitting, slumped), the Grinch's four moods (scheming, surprised, smile, beaten), the sleigh (whole and wrecked), the sack, the village with lit windows, the Christmas heart, the catapult and snowball, fireworks and sparkle trails, northern lights, confetti, dizzy stars. The Phase 4 reindeer are used as they were | `features/scene3d/characters/`, `story/` |
| Scene Manager | two new scenes, `intro` and `ending`, lazy-loaded with the film's director passed down; the Phase 1 stack-check scene is gone | `features/scene3d/scene-manager.ts`, `SceneHost.tsx` |
| Display | captions over the film, no team strip while a film plays (the picture has the stage), the film begins when its picture is up (or the static one has taken its place) | `features/display/DisplayScreen.tsx` |
| Film preview page | `/story` | `features/story/` |
| A canvas with no room | draws nothing and draws again when the window grows back (finding 1, §5) | `features/scene3d/core/frame-loop.ts`, `SceneCanvas.tsx` |
| Tests | 695 more tests than Phase 4 (sound +336, web +359) | beside the code |

## 3. Evidence

### 3.1 How it was checked

1. **Pure functions.** The films' tracks, clock, director and choreography; the soundtrack's plan and moments; the sound
   package's compositions. No browser, no GPU, no speakers.
2. **Components** with Testing Library and a fake audio context: the caption plate, the film hook, the sound control, the
   soundtrack hook, the preview page, the canvas wrapper.
3. **The sound files** read back with ffprobe and ffmpeg (`npm run audio:verify`).
4. **Pictures.** Every shot of both films (and the worn-out variant) was rendered in Chromium at 16:9 and 4:3, looked at,
   and the staging fixed where it was wrong (finding 3).
5. **The whole game in real Chromium with WebGL** (`npm run e2e`), under the production security headers.

### 3.2 The films, and what keeps them honest

Both films are data (`cinematics/scripts/`) evaluated at the film's clock; nothing steps through animation state, which is
why they can be paused, scrubbed and shown as stills. The tests that matter:

* **Every beat is on its sound.** The throw, the hit, the crash, the three loading rounds, the run and the "go" of the opening
  each happen on the frame their cue plays (`choreography` tests).
* **Nothing leaves the world or jumps.** Every position is finite and inside the world; no actor jumps inside a shot; the
  subjects stay inside the safe box for 16:9 and 4:3.
* **Every caption has both languages and fits its time.** A caption without Thai, one that is too long, one that needs more
  time to read than the shot allows, and a sound outside its shot all fail `scriptProblems`; each film also stops every loop it
  starts, so nothing blows into the next screen.
* **The variants.** `endingVariantFor(view)` is *beaten* when the boss HP is 0 and *worn out* otherwise; only the first shot's
  words and summary differ.
* **Reduced motion** shows one still per shot and plays no film.
* **No stuck film.** A film scene that crashes, or a computer with no WebGL, ends in the static picture while the words and
  the sounds go on; the teacher can always leave with *Next step*.

### 3.3 The sound, and what "verified" means here

`npm run audio:verify` reads the committed **files** back and checks, for every cue in both formats: format, length (the
soundtrack's timing is built on it), no clipping (the loudest peak is `music-boss` at 0.91), a consistent level (most cues
sit at an RMS of about 0.13; the footsteps, the wind and the sleigh bells are quieter) and, for loops, the seam
(the jump at the loop point). *All 30 cues pass in Ogg and in MP3.* A unit test also renders every cue again and compares it
with `manifest.json`, so a composition changed without rebuilding its files fails the suite.

**That is a measurement, not a listening.** Nobody has heard these sounds. See §6 and [RISKS R36](RISKS_AND_TESTING.md).

### 3.4 Real browser, real WebGL, production policy

`npm run e2e` (WebGL required with `E2E_REQUIRE_WEBGL=1`, as in CI) plays the whole game as in Phase 4 and now also checks, on the
projector:

* **the sound switches on with one click**, and the lobby music (`music-lobby`) starts — read from the page's own
  `data-sound` / `data-music` attributes; later steps check `music-quiz` while a question is open, `music-race` on the race
  screens and the result of the battle, `music-boss` in the battle, `music-victory` on the podium, and at the end that **no
  cue failed to load** (`data-sound-errors` is 0);
* **the opening film** — the headline, the first shot (`village`) within 45 s, its caption in English and in Thai, no team strip
  and no race plates (the film has the stage), a drawn picture inside the 3D budget, the lobby music;
* **the ending film** — after the battle was won: the first shot (`beaten`), "The Grinch is beaten!" with its Thai line, the
  music `music-ending`, the same checks of the picture;
* **a window with no room for the 3D scene stops drawing it**, and **draws again when the window grows back** (finding 1) —
  a draw-call counter on the projector's page must stop moving, and move again;
* **the heaviest shot of each film on `/story`** (the last shot of the opening and of the ending, one second in) draws inside the
  3D budget.

The figures (software rendering; `?quality=high` so the adaptive quality cannot move them):

| Picture | Triangles | Draw calls | Frame rate (software) | Colours |
| --- | --- | --- | --- | --- |
| The opening film on the display (first shot) | 49,220 | 62 | 7 fps | ≈ 880 |
| The ending film on the display (first shot) | 107,550 | 211 | 6 fps | ≈ 770 |
| The last shot of the opening on `/story` | 79,502 | 121 | 1 fps | ≈ 1,290 |
| The last shot of the ending on `/story` | 138,424 | 263 | 1 fps | ≈ 1,210 |
| Race, arena, battle, podium | as Phase 4 (79 k – 107 k) | 187 – 196 | 6 – 17 fps | ≈ 1,000 – 1,450 |

Measured by hand, shot by shot on `/story` half a second in, the shots of the opening are **45,980 / 53** (village), **76,826 /
119** (sleigh), **29,314 / 32** (the Grinch watching), **47,374 / 72** (the trap), **49,486 / 62** (the sack), **38,102 / 48**
(Santa sad) and **122,400 / 237** (the rally); those of the ending **98,072 / 208** (beaten), **109,142 / 186** (Santa walks),
**78,076 / 138** (the present), **103,882 / 169** (the heart), **81,552 / 131** (giving back) and **139,136 / 270** (the lights and
"Merry Christmas") — all inside the 150,000 / 400 budget, the heaviest at 93 % of it.

**These frame rates are what a CPU draws in a container. They say nothing about a school PC.** The triangle and draw-call
counts are what matter here: they are device-independent.

The run also still checks what earlier phases proved: no console error or uncaught exception in any browser, the production
headers, the camera path, the reconnections.

### 3.5 Automated tests

| Workspace | Tests | Files | Phase 4 |
| --- | --- | --- | --- |
| `@reindeer/shared` | 69 | 6 | 69 |
| `@reindeer/cards` | 23 | 2 | 23 |
| `@reindeer/vision` | 78 | 7 | 78 |
| `@reindeer/server` (including PostgreSQL 16) | 440 | 17 | 440 |
| `@reindeer/sound` (new) | 336 | 5 | — |
| `@reindeer/web` | 1,391 | 120 | 1,032 |
| **Total** | **2,337** | **157** | 1,642 in 124 |

`npm run check` (typecheck, lint, all tests with `TEST_DATABASE_URL` set, so the database tests also ran on native PostgreSQL)
exits 0, with no skipped test. `npm run build` and `npm run audit:prod` pass.

## 4. Phase 5 exit criteria

The criteria and the test behind each are in [RISKS_AND_TESTING §4C](RISKS_AND_TESTING.md). Summary: both films are data with
captions in both languages and every sound on its beat (met); the ending variants follow the boss HP (met); the soundtrack
follows the published game and nothing else (met); the sound files are consistent (met, **by measurement only**); reduced motion
shows stills (met); no blank or stuck screen (met); every shot inside the budget (met in software); a canvas with no room draws
nothing (met); the whole game plays in real browsers with films and sound (met). **Not met, because only the owner can:** listening
to the sound, judging the look of the stand-in models, reading the Thai captions, and a rehearsal on the real projector.

## 5. Findings and decisions

1. **The projector froze for half a minute after the sound was switched on and its window was resized (found by the end-to-end
   run; fixed).** The run shrinks the projector's window to idle the software renderer while the phone steps run. With the sound
   buttons on, the header of a 480 × 270 window was **taller than the window**, so the 3D scene had **no height at all**. React
   Three Fiber does not configure a canvas whose container has no size, so it went on drawing, unseen, at full speed
   (≈ 53 frames a second, measured) while the same scene, visible, is paced at the 5–9 frames a second the software graphics
   driver (SwiftShader) can draw. My reading of the evidence — I did not trace the driver's queue — is that the driver fell
   minutes behind (one of its threads sat at 100 % for the whole freeze, everything else idle), and that when the window was
   restored the page waited for the whole backlog (30–40 s; the projector's link to the game missed its pings and showed
   *Connection lost*). I found it by bisecting: sound off → no freeze; no shrink or no restore → no freeze; the
   layout probe showed the header at 275 px in a 270 px window and the scene at 461 × 0.
   **The fix is in the app, not only in the test:** `SceneCanvas` switches React Three Fiber's loop off through the canvas's own
   store while the canvas has no width or height and on again afterwards (`frame-loop.ts`; the `frameloop` prop cannot do it,
   because R3F applies props only while the container has a size). Unit tests cover the rule (`frame-loop`, `hasArea`) and the wiring (`SceneCanvas`: two of its five
   tests fail without the fix); two e2e steps with a draw-call counter on the projector's page check that the scene stops drawing
   in a window with no room, and draws again when it grows back. A real graphics card would hardly show this, but the rule is the same on every machine
   ([RISKS R37](RISKS_AND_TESTING.md)). One side effect: React Three Fiber resets its own clock when the loop is switched, so an
   animation driven by that clock starts again from zero when a squeezed window is restored (the films run on their own clock
   and are not affected).
2. **The preview page's Play / Pause button was inverted (found by the new page test; fixed).** Clicking *Play* never showed
   *Pause*, and a finished film did not offer to play again. The page test caught it; the condition is now one named value and
   the test covers play, pause, replay, seeking, switching film and a crashing film.
3. **Looking at the first real pictures changed the staging.** Ten reindeer lined up behind a house in the rally (now they face
   the camera in the open field); the Grinch's face was hidden in the loot shot (the camera now sees it from the west, with
   Santa out of the way); Santa's brows read angry instead of sad (redrawn); the sleigh, the snowball and the catapult did not
   fit one picture in the trap shot (re-framed); the lights shot's fireworks were small and its northern lights too bright
   (bigger rockets, dimmer aurora). None of this could have been found by a test; it needed looking.
4. **Everything is still code-built stand-in art.** The brief forbids replacing real 3D assets with unrelated placeholders
   without documenting it. These are not unrelated — they are the real characters and places of the story — but they are
   primitives built by code, not artist-made models, and this is documented in the GDD (§8), [ARCHITECTURE §9](ARCHITECTURE.md),
   the design system, the risk register (R34) and the README. Each model is asked only for its place and pose, so an artist's
   model can replace a stand-in one at a time.
5. **The sound is synthesized by code, on purpose.** I have no recording studio, no licensed library and no network access to
   one; synthesis gives sounds with no licence behind them (the tunes are public domain, the rest is original). The price is
   that they are only as good as the composition code, and **nobody has heard them** (the owner's list, §7, item 1).
   Any cue can be replaced by a recording of the same name without touching code.
6. **All 30 cues load when the sound is switched on.** 4.1 MB on disk (1.5 MB of Ogg is what a Chrome or Firefox downloads), about
   27 MB decoded. That makes every cue instant and keeps the code simple; a lazier cue bank is possible if a computer ever
   struggles with it. It was **not** the cause of the freeze in finding 1: with that fixed, the same sound activity freezes
   nothing.
7. **No recordings of the pronunciation were made.** Phase 3's browser voice stays; the GDD had placed recordings in Phase 5 but
   there is nothing to record without a voice and a script from the owner (Q7).
8. **No server change.** The films and the soundtrack are decided from the published view by the projector. The one thing that
   could not be: **a film restarts if the projector reloads in the middle of it**, because its clock lives in the page
   ([RISKS R39](RISKS_AND_TESTING.md)).
9. **The test that shrinks the window now says what it does.** It used to rely on a window being small; now it shrinks the window
   on purpose below the point where the header fits, and checks the consequence.

## 6. Limitations and what was not verified

* **The sound has never been listened to.** Levels, loudness and loop seams were measured; whether the tunes are pleasant,
  the effects are the right size, the music is too loud under the questions or the lobby tune gets tedious is for a person
  with classroom speakers to say. Open `/sounds`, and replace any file you do not like (§7).
* **Frame rate on real hardware is unknown.** 1–17 fps in the e2e is a CPU renderer in a container. The films are the heaviest
  pictures of the game: the busiest shots sit at 93 % of the triangle budget (139 k of 150 k), so a computer that coped with
  the race may struggle with the ending's last shots. The picture lowers its own resolution below about 22 fps (`?quality=high`
  turns that off); a lower-detail variant of the films is not built.
* **Every 3D model is a code-built stand-in** (finding 4). No modelled, rigged or textured asset exists; "animation" here is
  keyframed poses and paths. The Grinch is an original "Grinch-inspired" design (GDD Q9); a different look needs an artist.
* **Pronunciation is still the browser's voice** (finding 7, [GDD Q7](GDD.md)).
* **The Thai captions have not been read by a Thai teacher**, and the English wording was written for young learners
  without testing it on any. Both are plain data in `cinematics/scripts/`.
* **The films are about 1 minute each and not tied to the lesson's pace;** the teacher leaves them with *Next step*. There is
  no "skip" button of its own, and a film **restarts if the display reloads in the middle of it**.
* **The MP3 copies of the music loops are not gapless** (an MP3 encoder pads the ends); Ogg is tried first, and the browsers
  that only play MP3 will hear a short gap at the loop point.
* **Only Chromium ran.** Edge shares its engine; Safari and Firefox were not run.
* **Nothing ran on live infrastructure** — no Supabase project, Render service or Vercel deployment (Phase 6).
* Everything in [PHASE4_REPORT §6](PHASE4_REPORT.md) and [PHASE3_REPORT §6](PHASE3_REPORT.md) that is about real phones, sample
  pictures, real questions, the boss maths (Q1) and the projector's colours still applies.

## 7. For the project owner

1. **Listen to the sound.** Open `/sounds` on the classroom speakers and play all 30 cues, then play one game. Tell me what is
   too loud, too quiet, harsh or dull; or put a recording named like the cue in `apps/web/public/audio/` (Ogg and MP3;
   [`packages/sound/README.md`](../packages/sound/README.md)).
2. **Watch both films** at `/story` (or play a game): the opening, the ending, and the *worn out* ending
   (`/story?film=ending&variant=worn-out`). Is the story clear? Is a minute the right length? Is anything too scary for the
   class? Please **read the Thai captions** or have a Thai teacher read them.
3. **Look at the stand-in models** (`docs/screenshots/22` and `23`, the race and the podium pictures, or live) and decide whether
   they are good enough or whether this needs an artist — Santa, the Grinch (GDD Q9), the reindeer, the village.
4. **Run the whole game once on the real projector computer** (the one you will use in class), in its own browser, with its
   speakers. Is it smooth, especially the last shots of the ending? Tell me the computer's model and browser if it stutters.
5. **Decide who records the words** of the Emoji Challenge (GDD Q7), or accept the browser's voice.
6. **Still open from earlier phases:** the real-iPhone card test (Scanner Lab, [CARDS §8](CARDS.md)), the OpenCV / security policy
   (Q10), the real seating distance and whether the phone is hand-held, the boss maths (Q1), replacing the sample questions and
   pictures, the public-repository question (Q8), and making `main` the repository's default branch.
7. **When you want Phase 6** (integration testing and cloud deployment) say so — it has not been started.

## 8. Reproducing everything

```bash
npm run check                    # typecheck + lint + all tests (set TEST_DATABASE_URL to include native PostgreSQL)
npm run e2e                      # builds both apps, plays a whole game with the films and the sound in real Chromium with WebGL
node e2e/run-e2e.mjs --docs      # the same, and refreshes docs/screenshots/
npm run audio:verify             # reads the committed sound files back (needs ffmpeg)
npm run audio:build              # renders the sound files again from the compositions (needs ffmpeg with libvorbis and libmp3lame)
npm run audit:prod               # production dependencies, high and above
npm run dev                      # then open /story, /sounds, or play a game
```
