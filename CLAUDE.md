# CLAUDE.md — Christmas Reindeer Race: Santa's Gift Rescue

Read this file first. It records the **frozen decisions**, the **working rules** and the **workflow** for this repository.
Design and technical documentation lives in [`docs/`](docs) and must be kept up to date with the code
(start with `docs/ARCHITECTURE.md`; the game design is `docs/GDD.md`).

## What this is

A web-based, educational, **full-3D-cartoon** Christmas game for classrooms. Story: the Grinch defeats Santa and steals
all the presents; **ten teams of reindeer** help Santa chase the Grinch and recover them. Three activities:

1. **Christmas Emoji Challenge** — 10 questions, emoji prompt, four English vocabulary choices, audio pronunciation.
2. **Santa's Picture Quiz** — 10 Thai-language questions, four image choices.
3. **Battle of Christmas** — 5 boss questions vs the Grinch.

After each activity teams advance by their correct answers. The ending: Santa forgives the Grinch and restores Christmas.

**Game 2 — New Year Countdown Race** (`new_year`, [`docs/GDD_NEW_YEAR.md`](docs/GDD_NEW_YEAR.md)): the same cards, devices
and rules, a New Year story with blocky characters, 12 + 12 + 8 questions. The teacher picks the game when creating a session.

## Frozen decisions (do not change without the project owner's explicit decision)

* Visual style: Full 3D cartoon · Scanner: **one** phone operated by the teacher · **10** unique QR team cards
* Answer by **rotating the QR card** to A/B/C/D · Boss battle with **shared Boss HP** (starts 100) and individual team scores
* Cloud-based web app · Main screen = computer/projector · Mobile screen = teacher's QR scanner · Separate teacher dashboard
* Exactly 10 teams, exactly 1 QR card per team, one answer per team per question, **server validates every answer**
* Correct = 10 pts, incorrect = 0, no answer = 0 · Boss: each correct team answer = 10 damage · race progress is per team
* Duplicate submissions rejected · the teacher can reopen an answer
* Stack: React, TypeScript, Vite, Tailwind CSS, Three.js, React Three Fiber, GSAP, Howler.js · Node.js, Express, Socket.IO ·
  PostgreSQL on Supabase · OpenCV.js + a QR decoding library (+ asymmetric markers) · Vercel (frontend), Render or
  equivalent WebSocket host (backend)

## Working rules

* Build in separate modules; **no monolithic components**; keep frontend and backend logic separate
  (they share only `@reindeer/shared`).
* **Use TypeScript types consistently** (strict mode; no `any`).
* **Never hard-code quiz questions in components.** Questions and teams are data (`content/`, then the database).
* Important game state is controlled and validated **by the server**; the client only renders and sends commands.
* Include error handling and reconnection logic. Use Socket.IO for realtime communication.
* **Do not use a mock QR orientation detector as a final implementation.** Test with real smartphone cameras.
* Never replace real 3D assets with unrelated visual placeholders without documenting the limitation
  (see `docs/ARCHITECTURE.md` §9 for the current ones).
* Read and maintain the GDD and technical documentation in the same change as the behaviour they describe.
* Thai copies of `README.md`, `docs/GDD.md`, `docs/GDD_NEW_YEAR.md`, `docs/CARDS.md`, `docs/DEPLOYMENT.md` and
  `docs/PHASE6_REPORT.md` live in `README.th.md` and `docs/th/`. **English is authoritative**; when you change one of those six
  files, update its Thai copy in the same change or say in the pull request that the Thai copy is now stale.

## Phases (build in order; do not skip ahead)

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | architecture, frontend + backend foundation, DB connection, teacher auth, realtime | **done — see `docs/PHASE1_REPORT.md`** |
| 2 | QR card system and A/B/C/D orientation detection (real phones) | **built and tested; real-iPhone acceptance by the owner is pending — see `docs/PHASE2_REPORT.md`, `docs/CARDS.md` §8** |
| 3 | both quiz systems and scoring | **built and tested — see `docs/PHASE3_REPORT.md`; the picture-quiz images are generated samples and the pronunciation is the browser's voice** |
| 4 | 3D race and shared boss battle | **built and tested — see `docs/PHASE4_REPORT.md`; the models are procedural stand-ins and the frame rate is not yet measured on a real classroom PC** |
| 5 | 3D assets, animation, sound, opening and ending cinematics | **built and tested — see `docs/PHASE5_REPORT.md`; the models are still code-built stand-ins, the sound is synthesized and has never been listened to, and the pronunciation is still the browser's voice** |
| 6 | integration testing and cloud deployment | **built and tested — see `docs/PHASE6_REPORT.md`; nothing has been deployed (no Supabase, Render or Vercel project exists), and no real iPhone, projector computer or school Wi-Fi has been tried** |

Do not start the next phase until the previous one is tested and documented, and the owner has asked for it.

## Commands

```bash
npm install            # all workspaces
npm run dev            # server :8787 + web :5173
npm run check          # typecheck + lint + all tests, no browser (run before every push)
npm run build          # server bundle + web build
npm run e2e            # builds both apps, then drives real Chromium contexts, camera included (needs Chromium; not part of check)
npm run audit:prod     # npm audit, production dependencies, high and above
npm run smoke:prod     # the BUILT server in production mode against a real PostgreSQL: refusal, migrate, lesson, restart, DB outage, overlap, transports, deployed-site checks (needs TEST_DATABASE_URL; part of CI)
npm run smoke:remote -- --api <url> --web <url>   # checks a DEPLOYED web app + game server (SMOKE_TEACHER_USERNAME/_PASSWORD in the environment, or --no-login); also a manual workflow
npm run load           # whole classes at once, a reconnect storm and memory rounds against the built server (needs TEST_DATABASE_URL; --quick in CI)
npm run db:migrate     # apply supabase/migrations to DATABASE_URL
npm run cards:build    # regenerate print/cards (PDF) from content/teams.json (needs Chromium)
npm run cards:verify   # read the real print PDFs back like a camera (needs poppler-utils)
npm run images:samples # redraw the 40 sample picture-quiz images in apps/web/public (needs Chromium)
npm run audio:build    # re-render the 30 sound cues into apps/web/public/audio (needs ffmpeg with libvorbis + libmp3lame)
npm run audio:verify   # read the committed audio files back and check format, length, loudness and loop seams (needs ffmpeg)
npm run build:lab -w @reindeer/web   # stand-alone Scanner Lab → apps/web/dist-lab
```

Requirements: Node ≥ 22.22. TypeScript is pinned to **6.0.x** because `typescript-eslint` does not support TS 7 yet.

Database tests run on PGlite by default. Set `TEST_DATABASE_URL` (a role that may `CREATE DATABASE`; each run creates and
drops its own database) to run them on native PostgreSQL too, as CI does — see `docs/DATABASE.md` §4 and
`docs/RISKS_AND_TESTING.md` §5.

## Workflow (standing instruction from the project owner)

* **Pull requests and merges are done automatically, every time.** When a piece of work is finished and `npm run check`
  (and `npm run e2e` when relevant) pass, push the working branch, open a PR into `main` and **merge it without asking**
  (use a merge commit; use the GitHub REST API via `gh api` — `gh pr` porcelain is not available in the cloud sandbox).
  Never merge with failing checks.
* Develop on the branch assigned to the session; never force-push or rewrite history that has been pushed.
* Commit messages: short imperative subject, explanatory body, plus the attribution trailers required by the harness.
* Never commit secrets (`.env*` is git-ignored; use `.env.example`). The repository is **public**: only *sample*
  quiz content may live in `content/` (see `docs/SECURITY.md` §7).

## Conventions

* Server is ESM (`"type": "module"`), bundled with esbuild; tests with Vitest; migrations are forward-only SQL in
  `supabase/migrations`.
* Time and ids are injected into managers so tests are deterministic.
* Log with the pino logger; never log tokens, passwords or card payloads.
