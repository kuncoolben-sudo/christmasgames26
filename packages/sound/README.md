# @reindeer/sound

The game's sound: **30 original cues** (22 effects and ambience, 8 music loops) that are **synthesized by code**, so the
sound pack has no licence, no sample library and no recording session behind it.

| Part                          | What it is                                                                                                  |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `src/cues.ts`                 | The **cue registry**: every id, its length, whether it loops, its place in the mix. Data only — the web app imports it. |
| `src/dsp/`                    | The synthesis library: filters, reverb, echo, limiter, WAV writer, and the measurements the tests use.      |
| `src/instruments.ts`          | The voices (music box, glockenspiel, bell, piano, pluck, pad, bass, drums, brass …).                         |
| `src/score.ts`, `effects.ts`  | A tiny score language (`melody('E4:1 G4+B4:2 r:1')`, `chord`, `Score`) and the building blocks of effects.   |
| `src/sfx/`, `src/music/`      | The composition of every cue.                                                                               |
| `scripts/build-audio.ts`      | Renders every cue and writes `apps/web/public/audio/<id>.ogg`, `<id>.mp3` and `manifest.json`.               |
| `scripts/verify-audio.ts`     | Reads the **files** back (ffprobe + ffmpeg) and checks format, length, loudness, clipping and loop seams.   |

The melodies are public domain (Jingle Bells, the first phrase of Silent Night, We Wish You a Merry Christmas); the
arrangements, the sounds and everything else are original.

## Commands (from the repository root)

```bash
npm run audio:build    # render all cues to apps/web/public/audio (needs ffmpeg with libvorbis and libmp3lame)
npm run audio:verify   # check the files that are there (needs ffmpeg and ffprobe)
npm test -w @reindeer/sound
```

The rendered files are **committed**, so nobody needs ffmpeg to run the game. After changing a composition, run
`audio:build` and commit the files together with the code: a unit test renders every cue again and compares it with
`manifest.json`, so a composition that was changed without rebuilding its files fails the test suite.

## Replacing a cue with a recording

Put your own `<id>.ogg` and `<id>.mp3` in `apps/web/public/audio/` under the same name — nothing else changes. Keep the
length close to `seconds` in `src/cues.ts` (the soundtrack's timing is built on it), keep loops clean at the seam,
and keep the level near the others (`audio:verify` prints each file's loudness). If you replace a file, do not run
`audio:build` afterwards for that cue — it would write the synthesized one back.

## Adding a cue

1. Add the id to `SFX_IDS` or `MUSIC_IDS` and a line to `CUES` in `src/cues.ts`.
2. Add its composition to `COMPOSITIONS` in `src/compose.ts` (the type makes that list exhaustive: it does not compile
   without it).
3. `npm run audio:build`, then `npm test -w @reindeer/sound`.

## A limitation to know about

The audio has been checked by **measuring** it (length, loudness, clipping, loop seams, spectrum), not by listening to
it. Open `/sounds` in the running game to audition every cue, and replace whatever you do not like (see above).
