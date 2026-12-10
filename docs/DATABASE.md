# Database design (PostgreSQL on Supabase)

The authoritative SQL lives in [`supabase/migrations/`](../supabase/migrations). This document explains the model and the
invariants the schema enforces. Tables are in the `public` schema, but **no table is reachable through the Supabase Data
API**: RLS is enabled everywhere with no policies, and all access goes through the game server's direct connection.

## 1. Entity-relationship diagram

```mermaid
erDiagram
  teachers ||--o{ game_sessions : "owns"
  game_sessions ||--|{ session_teams : "has exactly 10"
  game_sessions ||--|{ session_questions : "snapshot of 25 questions"
  game_sessions ||--o{ answers : ""
  game_sessions ||--o{ game_events : "audit log"
  session_teams ||--o{ answers : "gives"
  session_questions ||--o{ answers : "receives"
  teachers ||--o{ answers : "voids (reopen)"

  teachers {
    uuid id PK
    text username "unique, lower-case"
    text display_name
    text password_hash "scrypt$N$r$p$salt$hash"
    boolean is_active
    timestamptz created_at
    timestamptz last_login_at
  }
  game_sessions {
    uuid id PK
    uuid teacher_id FK
    text title
    text status "active | finished | aborted"
    text phase "mirror of engine phase"
    boolean paused
    int version "monotonic engine version"
    int device_epoch "bumped to revoke device tokens"
    text content_version "hash of content files used"
    jsonb engine_state "flow snapshot for crash recovery"
    timestamptz created_at
    timestamptz updated_at
    timestamptz started_at
    timestamptz finished_at
  }
  session_teams {
    uuid id PK
    uuid session_id FK
    smallint team_no "1..10"
    text name
    text color
    text emoji
    text card_code "T01..T10 (QR identity)"
    int score
    int correct_count
  }
  session_questions {
    uuid id PK
    uuid session_id FK
    text activity "emoji_challenge | picture_quiz | boss_battle"
    smallint position "1-based"
    text question_key "stable id from content file"
    jsonb payload "prompt + options (no key)"
    char correct_option "A|B|C|D (server only)"
  }
  answers {
    uuid id PK
    uuid session_id FK
    uuid question_id FK
    uuid team_id FK
    char selected_option
    boolean is_correct
    int points_awarded
    int boss_damage
    text source "scanner | teacher"
    jsonb scan_meta "confidence, angle, frame"
    timestamptz submitted_at
    timestamptz voided_at "set when reopened"
    uuid voided_by FK
    text void_reason
  }
  game_events {
    bigint id PK
    uuid session_id FK
    int version
    text type
    text actor_role
    text actor_id
    jsonb payload
    timestamptz created_at
  }
```

## 2. Tables

### `teachers`
Teacher accounts. No student personal data is stored anywhere in the system (team names only — see
[SECURITY §8](SECURITY.md)). Passwords are stored as a self-describing scrypt string
`scrypt$<N>$<r>$<p>$<salt b64>$<hash b64>`; parameters can be raised later without a migration because they travel with
the hash. `username` is unique case-insensitively and constrained to `[a-z0-9._-]{3,40}`.

### `game_sessions`
One row per lesson/game. `engine_state` holds the *flow* snapshot (phase, paused flag, question cursor, boss HP);
team identity/score live in `session_teams`, questions in `session_questions`, answers in `answers`. `version` is the
engine's monotonic counter and is the same number clients see in `state:sync`.
`device_epoch` implements revocation: device JWTs carry the epoch they were issued under, and any token with a lower
epoch is rejected.

### `session_teams` — "exactly 10 teams" is a database invariant
* `team_no between 1 and 10`, `unique(session_id, team_no)`, `unique(session_id, card_code)`.
* A **deferred constraint trigger** (`enforce_ten_teams`) runs at commit and rejects any session that does not have
  exactly 10 teams (inserts, updates and deletes are all covered). A second deferred trigger on `game_sessions` rejects a
  session created with zero teams. Sessions and their ten teams are therefore always written in one transaction.
* `score`/`correct_count` are denormalised totals maintained by the server for fast reads; they can always be rebuilt
  from `answers`.

### `session_questions` — per-session snapshot
The content files (`content/questions/*.json`) are the authoring source. When a session is created, the 25 questions
(10 + 10 + 5) are copied here, together with `content_version`. A running or historical session therefore never changes
if the content files are edited later. `correct_option` is kept in its own column so it can never be included in the
`payload` that is sent to clients by accident.

### `answers` — one answer per team per question, with reopen support
* Composite foreign keys `(session_id, question_id)` and `(session_id, team_id)` guarantee that an answer's team and
  question belong to the *same* session.
* **Partial unique index** `unique (question_id, team_id) where voided_at is null` is the database-level guarantee of
  *"one answer per team per question; duplicates rejected"*.
* **Reopen** never deletes: the teacher voids the active answer (`voided_at`, `voided_by`, `void_reason`), points and boss
  damage are reversed by the server, and the team may answer again. History stays auditable.
* `points_awarded` / `boss_damage` are stored per answer so totals can be recomputed and audited.

### `game_events`
Append-only audit log written by the server (`phase_changed`, `team_renamed`, `paused`, `answer_accepted`, …). Used for
debugging a lesson after the fact and to show a recent-activity feed on the dashboard after a server restart.

## 3. Security model (RLS)

* `alter table … enable row level security` on **every** table, **no policies**, and
  `revoke all … from anon, authenticated`. The Supabase Data API (PostgREST/GraphQL) therefore returns nothing, even if
  the anon key leaks.
* The game server connects with the database owner role through the **Supavisor pooler** connection string
  (`DATABASE_URL`). That role bypasses RLS by design. The string is a server secret and never reaches the browser; the web
  app contains **no** Supabase client and **no** Supabase keys.
* Supabase's advisor will report "RLS enabled, no policy" (INFO). This is intentional.

## 4. Migrations

| Rule | Detail |
| --- | --- |
| Location | `supabase/migrations/<timestamp>_<name>.sql` (same naming as the Supabase CLI) |
| Runner | `npm run db:migrate -w @reindeer/server` — applies pending files in order, each in a transaction, guarded by an advisory lock, recorded in `supabase_migrations.schema_migrations` (the table the Supabase CLI/MCP use, so both tools interoperate) |
| Immutability | an applied migration is never edited; fix forward with a new file |
| Testing | the whole migration set is applied to **PGlite** on every `npm test` and to a **native PostgreSQL 16** database when `TEST_DATABASE_URL` is set (CI always sets it, using a service container). The same constraint suite (10 teams, duplicate answers, cascade/restrict rules, RLS flags, privileges) and the same store-contract suite run on both |

Phase 1 migration set:

1. `20261210000000_init_schema.sql` — tables, constraints, indexes, triggers.
2. `20261210000100_enable_rls.sql` — RLS + privilege revocation.

Local development works **without** a database (in-memory repositories, loud warning, refused in production).
Set `DATABASE_URL` to use PostgreSQL/Supabase.

**Native PostgreSQL in tests.** The `anon` / `authenticated` roles exist only on Supabase. The RLS migration therefore
revokes their privileges *only if the roles exist*, and the privilege test creates them on PGlite itself. A plain
PostgreSQL server has to be given them once, otherwise that one test logs a "skipped" warning instead of running:

```bash
psql "$TEST_DATABASE_URL" -c "create role anon nologin" -c "create role authenticated nologin"
```

Every test run creates and drops its own `reindeer_t_<random>` database, so nothing in the maintenance database is
touched; the role used therefore needs `CREATEDB` (and the two roles above are created by a superuser).

## 5. `engine_state` snapshot (schema version 1)

```jsonc
{
  "schemaVersion": 1,
  "phase": "emoji_question",
  "paused": false,
  "question": { "activity": "emoji_challenge", "index": 3, "status": "open" }, // null outside *_question phases
  "boss": { "hp": 100, "maxHp": 100 }
}
```

`question.index` is 0-based in the snapshot and 1-based in `session_questions.position`. Unknown `schemaVersion`
values are rejected at load time instead of being guessed at.

## 6. Persistence strategy

* The **in-memory engine is authoritative while a session is live**; PostgreSQL is the durable copy.
* After each accepted mutation the engine enqueues a snapshot. The `PersistenceQueue` coalesces to the latest snapshot
  per session, writes it (plus pending audit events) in **one transaction**, and retries with exponential backoff.
* The snapshot write is guarded by `where version <= :new`, so a late retry can never overwrite newer data; such a
  write is reported as *stale* and skipped. Audit events are appended in the same transaction either way.
* While the queue is failing or backlogged the dashboard shows **"persistence degraded"**. The game keeps running.
* **Audit events are at-least-once.** A failed transaction is rolled back as a whole and the batch is retried, so
  nothing is lost or half-written. The one ambiguous case is a commit that succeeded but whose acknowledgement was
  lost (for example the connection dropped right after `COMMIT`): the retry then appends the same events again.
  `game_events` is a diagnostic feed, not a ledger, so Phase 1 accepts a rare duplicate row; nothing derives scores or
  state from it (scores come from `answers` in Phase 3).
* **Durability guarantee:** on a hard crash at most the mutations that were still in the queue (normally < 1 s of
  activity) can be lost. After a restart the server rehydrates from the last snapshot and the clients resync; the teacher
  sees the previous step and can repeat it.
* Graceful shutdown (`SIGTERM`) flushes the queue before exiting.
