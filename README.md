# Christmas Reindeer Race — Santa's Gift Rescue

A web-based, full-3D-cartoon educational Christmas game for classrooms. The Grinch has beaten Santa and stolen every
present; **ten teams of reindeer** help Santa chase him and win them back through three activities —
a **Christmas Emoji Challenge** (English vocabulary with audio), **Santa's Picture Quiz** (Thai, four image choices) and
the **Battle of Christmas** (a shared boss with 100 HP). Pupils never touch a device: each team rotates a printed **QR
card** to show A, B, C or D, and the teacher scans the cards with one phone.

| Screen | Route | Device |
| --- | --- | --- |
| Main game screen | `/display` | classroom computer / projector |
| Teacher dashboard | `/teacher` | teacher laptop |
| QR scanner | `/scanner` | the teacher's phone |

The server is the only authority for game state; the three screens are views that send commands and render snapshots
over Socket.IO.

## Status

**Phase 1 (foundation) is complete and tested** — monorepo, shared contract, authoritative server, teacher login,
single-use device pairing, realtime protocol with reconnection, PostgreSQL schema, the three web screens and an
end-to-end browser test. Read [`docs/PHASE1_REPORT.md`](docs/PHASE1_REPORT.md) for the evidence and the known limitations.
The QR camera and orientation detection (Phase 2), the quizzes and scoring (Phase 3), the 3D race and boss (Phase 4) and
the final art, sound and cinematics (Phase 5) are **not built yet**.

<p>
  <img src="docs/screenshots/05-display-lobby.png" alt="Main game screen in the lobby" width="49%">
  <img src="docs/screenshots/12-teacher-panel-answers-open.png" alt="Teacher control panel while answers are open" width="49%">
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
the pages run on `localhost` only; testing the scanner on a real phone needs HTTPS for the camera and is covered in
Phase 2.

## Everyday commands

```bash
npm run check        # typecheck + lint + all tests (no browser) — run before every push
npm run build        # server bundle + web build
npm run e2e          # builds both apps and drives 3 real Chromium contexts (needs Chromium)
npm run db:migrate   # apply supabase/migrations to DATABASE_URL
```

Database tests run on PGlite out of the box; export `TEST_DATABASE_URL` to run them on a real PostgreSQL as well
(see [`docs/RISKS_AND_TESTING.md`](docs/RISKS_AND_TESTING.md#5-test-data-and-tooling-notes)).

## Repository layout

```text
apps/server     authoritative backend (Node 22, Express 5, Socket.IO, PostgreSQL)
apps/web        React 19 + Vite + Tailwind 4 SPA: /teacher, /display, /scanner
packages/shared types, zod schemas and constants shared by both sides (@reindeer/shared)
content/        sample teams and questions (data, never hard-coded in components)
supabase/       forward-only SQL migrations
e2e/            Playwright end-to-end run
docs/           game design + technical documentation
```

## Documentation

Start with [`CLAUDE.md`](CLAUDE.md) (frozen decisions and working rules) and
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), then:
[GDD](docs/GDD.md) · [Database](docs/DATABASE.md) · [Realtime protocol](docs/REALTIME_PROTOCOL.md) ·
[State machine](docs/STATE_MACHINE.md) · [Security](docs/SECURITY.md) · [Deployment](docs/DEPLOYMENT.md) ·
[Risks & testing](docs/RISKS_AND_TESTING.md) · [Design system](docs/DESIGN_SYSTEM.md) ·
[Phase 1 report](docs/PHASE1_REPORT.md)

## Content and licence notes

* The questions in `content/` are **sample content** only. This repository is public, so real answer keys must not be
  committed here ([`docs/SECURITY.md`](docs/SECURITY.md) §7).
* The Grinch is a protected character: the game needs an original design before any public release
  ([`docs/RISKS_AND_TESTING.md`](docs/RISKS_AND_TESTING.md) R19).
