# Christmas Reindeer Race — Santa's Gift Rescue

> 🇹🇭 **ภาษาไทย:** [README.th.md](README.th.md) (Thai translations of the README, both GDDs, card guide, deployment guide and Phase 6
> report; the English files stay authoritative).

A web-based, full-3D-cartoon educational Christmas game for classrooms. The Grinch has beaten Santa and stolen every
present; **ten teams of reindeer** help Santa chase him and win them back through three activities —
a **Christmas Emoji Challenge** (English vocabulary with audio), **Santa's Picture Quiz** (Thai, four image choices) and
the **Battle of Christmas** (a shared boss with 100 HP). Pupils never touch a device: each team rotates a printed **QR
card** to show A, B, C or D, and the teacher scans the cards with one phone.

A **second game, *New Year Countdown Race***, is played with the same cards, phone, dashboard and rules: Gloomy the rain
cloud has swallowed the town's fireworks and frozen the clock, and ten teams of blocky characters race to the clock tower
to bring back midnight (12 + 12 + 8 questions, about an hour). The teacher picks the game when creating it
([`docs/GDD_NEW_YEAR.md`](docs/GDD_NEW_YEAR.md)).

| Screen | Route | Device |
| --- | --- | --- |
| Main game screen | `/display` | classroom computer / projector |
| Teacher dashboard | `/teacher` | teacher laptop |
| QR scanner | `/scanner` | the teacher's phone |
| Scanner Lab | `/lab` | any phone — tries the printed cards, no game needed |
| Story preview | `/story` | any computer — plays the opening and the ending film of either game, no game needed |
| Sound check | `/sounds` | any computer — plays every sound of the game, no game needed |

The server is the only authority for game state; the three screens are views that send commands and render snapshots
over Socket.IO.

## Status

**Phase 1 (foundation) is complete and tested** — monorepo, shared contract, authoritative server, teacher login,
single-use device pairing, realtime protocol with reconnection, PostgreSQL schema, the three web screens and an
end-to-end browser test ([`docs/PHASE1_REPORT.md`](docs/PHASE1_REPORT.md)).

**Phase 2 (QR cards and A/B/C/D detection) is built and tested; acceptance with a real iPhone is still to be done by the
project owner.** Ten print-ready team cards (four A4 sheets each, in [`print/cards`](print/cards)), the card reader
(zxing-wasm in a worker, a dot check that vetoes mis-assembled cards, a steady-reading vote), the scanner phone's camera
screen and the **Scanner Lab** for the distance test. It is verified on synthetic camera pictures, on the real print
files and in real Chromium with a camera playing a printed card — **not** on a real phone yet. Start with
[`docs/CARDS.md`](docs/CARDS.md) (print, assemble, test) and [`docs/PHASE2_REPORT.md`](docs/PHASE2_REPORT.md).

**Phase 3 (both quizzes, answers and scoring) is built and tested.** The server takes each team's answer from the scanner
phone — or from the teacher's *Enter answer* fallback — judges it against its own key, keeps one answer per team per
question, scores it (10 points; 10 boss damage in the boss battle) and lets the teacher *reopen* an answer. The projector
shows the question for each activity (emoji, four pictures, boss question) and reveals the right answer and each team's
result only when the teacher reveals it. Evidence, limitations and what the owner still has to do:
[`docs/PHASE3_REPORT.md`](docs/PHASE3_REPORT.md). The 40 pictures of the picture quiz are **generated sample art** and the
word pronunciation is the **browser's own voice** for now — both are documented limitations.

**Phase 4 (the 3D race, the shared boss battle and the podium) is built and tested.** After each activity the projector
runs a short 3D race in which every team's reindeer move up the track by their own right answers, with name plates,
medals and a one-line caption; the Battle of Christmas puts the question beside the Grinch's arena, where every right
answer is a hit on the one shared boss (100 HP); the game ends on a podium with the three awards. The server decides every
position, rank and hit and the screen only plays them. Evidence, measured numbers, limitations and what the owner still has
to check: [`docs/PHASE4_REPORT.md`](docs/PHASE4_REPORT.md).

**Phase 5 (the opening and ending films, the sound and the Santa model) is built and tested.** The lesson now opens and
closes with two short 3D films played by the projector: a 61-second *opening* (Santa's sleigh over the village, the
Grinch's snowball trap, the stolen presents, the ten reindeer rally) and a 67-second *ending* (the Grinch beaten or only
worn out, Santa walks over with a present, the Grinch's heart grows three sizes, the presents come back, the village
lights up under fireworks and northern lights, everybody in a row). Every caption is in English with the Thai line under
it, and a viewer who asked for reduced motion sees each shot as one still picture. A sound pack of 30 original cues
(8 music loops, 22 effects and ambience) is played by a soundtrack that follows the game: music for every phase, a sound for
each thing that happens, and the films' own music and effects. Watch both films before a lesson at `/story`, and audition
every sound at `/sounds`. Evidence, measured numbers, limitations and what the owner still has to do:
[`docs/PHASE5_REPORT.md`](docs/PHASE5_REPORT.md). **Every 3D model is still a procedural stand-in built in code, not artist
art; the sound was checked by measuring it, nobody has listened to it yet; the word pronunciation is still the browser's
own voice (no recordings were provided); and frame rate has only been measured with software rendering, not on a real
classroom PC.**

**Phase 6 (integration testing and cloud deployment) is built and tested — and nothing has been deployed yet.** The
**built** server now runs the way Render runs it, against a real PostgreSQL, in an automated suite
(`npm run smoke:prod`, part of CI): refusing unsafe settings, applying the migrations before it starts, playing a whole
lesson and checking it against the database, surviving a deploy and a crash in the middle of a question, a database that
refuses and then goes silent, two instances overlapping on one database, and networks that block WebSockets. That work found
and fixed real defects (the long-polling fallback did not exist; a deploy could hand the devices an older lesson; one refused
write could mark the whole database as unwritable; a lesson nobody used was never freed), all with regression tests. A load
script plays up to 40 classes at once (`npm run load`); the web build now locks the page to its own game server (the CSP
`connect-src`); `render.yaml` runs the migrations before each deploy; and `npm run smoke:remote` — also a manual GitHub
workflow — tells you in a minute whether a real Vercel + Render + Supabase deployment is connected correctly. **No Supabase
project, Render service or Vercel project exists yet, and the first real deploy, a real iPhone, the classroom projector and
the school's Wi-Fi have not been tried.** Evidence, numbers and the owner's list: [`docs/PHASE6_REPORT.md`](docs/PHASE6_REPORT.md);
how to deploy and verify: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

<p>
  <img src="docs/screenshots/05-display-lobby.png" alt="Main game screen in the lobby" width="49%">
  <img src="docs/screenshots/12-teacher-panel-answers-open.png" alt="Teacher control panel while answers are open" width="49%">
</p>

<p>
  <img src="docs/screenshots/16-display-race-emoji.png" alt="The 3D reindeer race after the Emoji Challenge, with a name plate and a medal for each team" width="49%">
  <img src="docs/screenshots/19-display-boss-battle.png" alt="The Battle of Christmas: the question beside the Grinch's arena and the shared strength meter" width="49%">
</p>

## Quick start

Requirements: **Node.js ≥ 22.22** (see `.nvmrc`). No database is needed for local development.

```bash
npm install
npm run dev          # game server on :8787, web app on :5173
```

Open <http://localhost:5173/teacher> and sign in with the development account **`teacher` / `reindeer`**. It is created
only in development mode with the in-memory store (no `DATABASE_URL`) and can never exist in production or against a
real database. Create a game, then under *Connect devices* press *Show pairing code* for the **Main screen** and the
**Scanner phone**: type the 6-character code on the device, or open the link / scan the QR code beside it. In development
the pages run on `localhost` only; an iPhone opens its camera only over HTTPS, so trying the printed cards on a real phone
goes through the Scanner Lab on an https page — see [`docs/CARDS.md` §8](docs/CARDS.md) and
[`docs/DEPLOYMENT.md` §8](docs/DEPLOYMENT.md).

## Everyday commands

```bash
npm run check        # typecheck + lint + all tests (no browser) — run before every push
npm run build        # server bundle + web build
npm run e2e          # builds both apps and drives real Chromium contexts, camera included (needs Chromium)
npm run smoke:prod   # the BUILT server in production mode against a real PostgreSQL (needs TEST_DATABASE_URL)
npm run load         # whole classes at once, reconnect storm, memory (needs TEST_DATABASE_URL)
npm run smoke:remote -- --api <server URL> --web <web URL>   # checks a DEPLOYED site (docs/DEPLOYMENT.md §9)
npm run db:migrate   # apply supabase/migrations to DATABASE_URL
npm run cards:build  # regenerate the print-ready cards in print/ from content/teams.json (needs Chromium)
npm run cards:verify # read the real print PDFs back like a camera would (needs poppler-utils)
npm run images:samples # redraw the 40 sample pictures of the picture quiz (needs Chromium)
```

Database tests run on PGlite out of the box; export `TEST_DATABASE_URL` to run them on a real PostgreSQL as well
(see [`docs/RISKS_AND_TESTING.md`](docs/RISKS_AND_TESTING.md#5-test-data-and-tooling-notes)).

## Repository layout

```text
apps/server     authoritative backend (Node 22, Express 5, Socket.IO, PostgreSQL)
apps/web        React 19 + Vite + Tailwind 4 SPA (and the Three.js scenes): /teacher, /display, /scanner, /lab
packages/shared types, zod schemas and constants shared by both sides (@reindeer/shared)
packages/cards  the answer cards: layout, artwork, print files (@reindeer/cards)
packages/vision the card reader: finds the cards in a camera picture and reads the letter (@reindeer/vision)
print/          the ten team cards as print-ready PDFs (4 × A4 each) and previews
content/        sample teams and questions (data, never hard-coded in components)
scripts/        helper scripts (the sample-picture generator)
supabase/       forward-only SQL migrations
e2e/            Playwright end-to-end run
ops/            production-mode integration tests, the deployed-site smoke test and the load test (@reindeer/ops)
docs/           game design + technical documentation
```

## Documentation

Start with [`CLAUDE.md`](CLAUDE.md) (frozen decisions and working rules) and
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), then:
[GDD](docs/GDD.md) · [Database](docs/DATABASE.md) · [Realtime protocol](docs/REALTIME_PROTOCOL.md) ·
[State machine](docs/STATE_MACHINE.md) · [Security](docs/SECURITY.md) · [Deployment](docs/DEPLOYMENT.md) ·
[Risks & testing](docs/RISKS_AND_TESTING.md) · [Design system](docs/DESIGN_SYSTEM.md) ·
[Answer cards](docs/CARDS.md) · [Phase 1 report](docs/PHASE1_REPORT.md) · [Phase 2 report](docs/PHASE2_REPORT.md) ·
[Phase 3 report](docs/PHASE3_REPORT.md) · [Phase 4 report](docs/PHASE4_REPORT.md) ·
[Phase 5 report](docs/PHASE5_REPORT.md) · [Phase 6 report](docs/PHASE6_REPORT.md)

## Content and licence notes

* The questions in `content/` are **sample content** only. This repository is public, so real answer keys must not be
  committed here ([`docs/SECURITY.md`](docs/SECURITY.md) §7).
* The Grinch is a protected character: the game needs an original design before any public release
  ([`docs/RISKS_AND_TESTING.md`](docs/RISKS_AND_TESTING.md) R19).
