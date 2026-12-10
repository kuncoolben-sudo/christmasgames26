# Game state machine

The machine is a **pure function** — `reduce(state, command, context) → {state, events} | {error}` — in
`apps/server/src/game/machine.ts`. It performs no I/O, so every transition and guard is unit-tested exhaustively. The
`GameEngine` wraps it for one live session; the `GameSessionManager` owns the engines.

State is hierarchical:

1. **Session status** (`active` → `finished` | `aborted`) — lifecycle of the lesson.
2. **Phase** — where the lesson is in the story/activity flow (14 phases).
3. **Question status** — only inside `*_question` phases (4 statuses).
4. **Paused flag** — orthogonal; freezes everything without losing the position.

## 1. Phase flow

```mermaid
stateDiagram-v2
  direction TB
  [*] --> lobby
  lobby --> intro: advance (game starts)
  intro --> emoji_intro: advance
  state "Activity 1 — Christmas Emoji Challenge (10 Q)" as A1 {
    emoji_intro --> emoji_question: advance
    emoji_question --> emoji_question: advance (question cycle ×10)
    emoji_question --> emoji_race: advance after last reveal
  }
  emoji_race --> picture_intro: advance
  state "Activity 2 — Santa's Picture Quiz (10 Q, Thai)" as A2 {
    picture_intro --> picture_question: advance
    picture_question --> picture_question: advance (question cycle ×10)
    picture_question --> picture_race: advance after last reveal
  }
  picture_race --> boss_intro: advance
  state "Activity 3 — Battle of Christmas (5 Q, shared boss)" as A3 {
    boss_intro --> boss_question: advance
    boss_question --> boss_question: advance (question cycle ×5)
    boss_question --> boss_result: advance after last reveal
  }
  boss_result --> ending: advance
  ending --> podium: advance
  podium --> finished: advance
  finished --> [*]
```

| Phase | Display shows | Content owner |
| --- | --- | --- |
| `lobby` | title, team roster, device status | P1 |
| `intro` | **opening cinematic** — the Grinch defeats Santa and steals the presents | P5 |
| `emoji_intro` / `picture_intro` / `boss_intro` | activity title card + rules (boss: the Grinch appears, HP bar 100) | P1 text / P4–P5 art |
| `*_question` | the current question (see cycle below) | P3 |
| `emoji_race` / `picture_race` | 3D race track: each team advances by *its own* correct answers | P4 |
| `boss_result` | boss HP outcome + final race leg | P4 |
| `ending` | **ending cinematic** — Santa forgives the Grinch, Christmas is restored | P5 |
| `podium` | final ranking and awards | P4 |
| `finished` | "The End" / thanks screen | P1 |

> **Open design question (flagged for the owner, see [GDD §12](GDD.md)):** with 100 HP and 10 damage per correct team
> answer, the boss dies after **10 correct answers in total** — possible within a single question when all 10 teams
> answer correctly (max 5 × 10 = 50 hits). The machine therefore treats boss HP as a number clamped at 0 and *always*
> plays all 5 questions (scores still count); "boss defeated" is a derived fact shown in `boss_result`. The confirmed
> rules are preserved unchanged; only the presentation policy is open.

## 2. Question cycle (inside every `*_question` phase)

```mermaid
stateDiagram-v2
  [*] --> presenting: enter phase / next question
  presenting --> open: advance — scanning accepted
  open --> closed: advance — scanning stopped
  closed --> revealed: advance — answer shown, scores/race/boss applied
  revealed --> presenting: advance (more questions)
  revealed --> [*]: advance (last question → race/result phase)
```

| Status | Scanner accepts answers | Display shows | Notes |
| --- | --- | --- | --- |
| `presenting` | no | question (+ audio in Activity 1) | teacher reads it out |
| `open` | **yes** (once per team) | question + "who has answered" ticks (no correctness) | P3 |
| `closed` | no | question, "answers locked" | |
| `revealed` | no | correct answer + score changes + boss damage | answer key becomes visible to clients only here |

**Reopen (P3).** `reopen_answer{teamId}` voids that team's active answer for the *current* question (reversing its
points/boss damage) and puts the team on a `reopened` list. A team on that list may submit once even if the question is
`closed`/`revealed`; the new answer is applied immediately and, after a reveal, is revealed immediately. Everyone else
stays locked out. This keeps the main flow linear while still allowing corrections.

## 3. Commands and guards (Phase 1)

| Command | Guard (otherwise error) | Result |
| --- | --- | --- |
| `advance` | `status=active`, `!paused` (`GAME_PAUSED`), `phase≠finished`, `expectedVersion = version` (`STALE_STATE`) | next step per §1/§2; version +1; audit events |
| `pause` | `status=active`, phase ∉ {`lobby`,`finished`}, `!paused`; optional `expectedVersion` | `paused=true` |
| `resume` | `status=active`, `paused`; optional `expectedVersion` | `paused=false` |
| `rename_team` | `status=active`, team exists, valid name; optional `expectedVersion` | team renamed (renaming to the current name is an accepted **no-op**: no version bump, no event) |
| `end_session` | `status=active`, `expectedVersion = version` | `status=aborted`, `paused=false`, `finished_at` set |

Violations return `INVALID_TRANSITION`, `GAME_PAUSED`, `STALE_STATE`, `SESSION_CLOSED` or `NOT_FOUND`
(unknown team) — never an exception. A rejected command **does not change the version**.

Two things that are *not* machine commands also touch the state: **revoking devices** (`POST /api/sessions/:id/devices/revoke`)
increments `deviceEpoch` and the version, and **audit-only events** (a device paired, a device connected) are written to the
event log without changing the version.

`allowedCommands` and `nextStep` are computed by the same module and shipped in the `TeacherView`, so the dashboard
only renders what the server will accept.

### `nextStep` keys (UI label is chosen client-side)

`start_game` · `continue` · `begin_questions` · `open_question` · `close_question` · `reveal_answer` ·
`next_question` · `show_race` · `show_results` · `finish_game` · `null` (terminal).

## 4. Invariants (all unit-tested)

1. `version` increases by exactly 1 for every accepted command **that changes the state**; a rejected command or an accepted no-op
   (e.g. renaming a team to its current name) leaves it unchanged, and so does an audit-only event. Revoking devices also adds 1.
2. There are always exactly **10** teams; team ids are stable; `score ≥ 0`; `0 ≤ boss.hp ≤ boss.maxHp`.
3. `question` is non-null **iff** `phase ∈ {emoji_question, picture_question, boss_question}`.
4. From `lobby`, repeating `advance` reaches `finished` in **exactly 110 steps** for 10/10/5 questions
   (`3 intro steps + 40 + 2 + 40 + 2 + 20 + 3 outro steps`, i.e. 4 steps per question) and visits every phase in the
   documented order.
5. After `finished` or `end_session` no command is accepted (`SESSION_CLOSED`).
6. `pause` and `resume` change only the `paused` flag (and the version): the phase, the question cursor, scores and boss HP are untouched.
7. A snapshot round-trips: `restore(serialize(state))` equals `state`.

## 5. Race, score and boss rules the machine must serve (implemented P3/P4)

| Rule | Where applied |
| --- | --- |
| Correct = +10 pts, incorrect/no answer = 0 | on submit (P3), made visible at `revealed` |
| Boss: each **correct** team answer = −10 HP, shared by all teams, clamped at 0 | `boss_question` only (P4) |
| Race progress is computed **per team** from that team's own correct answers | after each activity (P4) |
| Exactly one active answer per team per question | machine guard + DB partial unique index |
| Server validates every answer | the key never leaves the server before `revealed` |
