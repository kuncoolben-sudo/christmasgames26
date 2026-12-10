-- Christmas Reindeer Race — Santa's Gift Rescue
-- Phase 1 schema. Explained in docs/DATABASE.md. Forward-only: never edit an applied migration.

-- ───────────────────────────── teachers ─────────────────────────────
create table public.teachers (
  id            uuid primary key default gen_random_uuid(),
  username      text not null,
  display_name  text not null,
  password_hash text not null,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  last_login_at timestamptz,
  constraint teachers_username_format check (username ~ '^[a-z0-9._-]{3,40}$'),
  constraint teachers_display_name_length check (char_length(display_name) between 1 and 80)
);
-- the format check only allows lower-case, so a plain unique index is case-insensitive uniqueness
create unique index teachers_username_key on public.teachers (username);

-- ───────────────────────────── game_sessions ─────────────────────────────
create table public.game_sessions (
  id              uuid primary key default gen_random_uuid(),
  teacher_id      uuid not null references public.teachers (id) on delete restrict,
  title           text not null check (char_length(title) between 1 and 60),
  status          text not null default 'active'
                    check (status in ('active', 'finished', 'aborted')),
  phase           text not null default 'lobby'
                    check (phase in ('lobby', 'intro', 'emoji_intro', 'emoji_question', 'emoji_race',
                                     'picture_intro', 'picture_question', 'picture_race',
                                     'boss_intro', 'boss_question', 'boss_result',
                                     'ending', 'podium', 'finished')),
  paused          boolean not null default false,
  version         integer not null default 0 check (version >= 0),
  device_epoch    integer not null default 0 check (device_epoch >= 0),
  content_version text not null,
  engine_state    jsonb not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  started_at      timestamptz,
  finished_at     timestamptz
);
create index game_sessions_teacher_created_idx on public.game_sessions (teacher_id, created_at desc);
create index game_sessions_active_idx on public.game_sessions (status) where status = 'active';

-- ───────────────────────────── session_teams ─────────────────────────────
create table public.session_teams (
  id            uuid primary key default gen_random_uuid(),
  session_id    uuid not null references public.game_sessions (id) on delete cascade,
  team_no       smallint not null check (team_no between 1 and 10),
  name          text not null check (char_length(name) between 1 and 24),
  color         text not null check (color ~ '^#[0-9a-fA-F]{6}$'),
  emoji         text not null check (char_length(emoji) between 1 and 16),
  card_code     text not null check (card_code ~ '^T(0[1-9]|10)$'),
  score         integer not null default 0 check (score >= 0),
  correct_count integer not null default 0 check (correct_count >= 0),
  unique (session_id, team_no),
  unique (session_id, card_code),
  unique (session_id, id) -- target for composite foreign keys (answers must stay within one session)
);

-- ───────────────────────────── session_questions ─────────────────────────────
create table public.session_questions (
  id             uuid primary key default gen_random_uuid(),
  session_id     uuid not null references public.game_sessions (id) on delete cascade,
  activity       text not null check (activity in ('emoji_challenge', 'picture_quiz', 'boss_battle')),
  position       smallint not null check (position >= 1),
  question_key   text not null,
  payload        jsonb not null,
  correct_option char(1) not null check (correct_option in ('A', 'B', 'C', 'D')),
  unique (session_id, activity, position),
  unique (session_id, question_key),
  unique (session_id, id),
  check ((activity = 'boss_battle' and position <= 5) or (activity <> 'boss_battle' and position <= 10)),
  -- the answer key must never sit inside the client-visible payload
  check (not (payload ? 'correct'))
);

-- ───────────────────────────── answers ─────────────────────────────
create table public.answers (
  id              uuid primary key default gen_random_uuid(),
  session_id      uuid not null references public.game_sessions (id) on delete cascade,
  question_id     uuid not null,
  team_id         uuid not null,
  selected_option char(1) not null check (selected_option in ('A', 'B', 'C', 'D')),
  is_correct      boolean not null,
  points_awarded  integer not null default 0 check (points_awarded >= 0),
  boss_damage     integer not null default 0 check (boss_damage >= 0),
  source          text not null default 'scanner' check (source in ('scanner', 'teacher')),
  scan_meta       jsonb,
  submitted_at    timestamptz not null default now(),
  voided_at       timestamptz,
  voided_by       uuid references public.teachers (id) on delete set null,
  void_reason     text,
  -- an answer's question and team must belong to the same session as the answer itself
  foreign key (session_id, question_id) references public.session_questions (session_id, id) on delete cascade,
  foreign key (session_id, team_id) references public.session_teams (session_id, id) on delete cascade,
  check (voided_at is not null or (voided_by is null and void_reason is null))
);
-- One answer per team per question. A voided (reopened) answer no longer counts, so the team may answer again.
create unique index answers_one_active_per_team_question
  on public.answers (question_id, team_id) where voided_at is null;
create index answers_session_question_idx on public.answers (session_id, question_id);

-- ───────────────────────────── game_events (audit log) ─────────────────────────────
create table public.game_events (
  id         bigint generated always as identity primary key,
  session_id uuid not null references public.game_sessions (id) on delete cascade,
  version    integer not null check (version >= 0),
  type       text not null,
  actor_role text not null check (actor_role in ('teacher', 'scanner', 'display', 'system')),
  actor_id   text,
  payload    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index game_events_session_idx on public.game_events (session_id, id);

-- ───────────────────────────── "exactly 10 teams" invariant ─────────────────────────────
-- Checked at COMMIT (deferred) so a session and its ten teams can be written in one transaction.
create function public.check_session_team_count(p_session uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  n integer;
begin
  -- a session that no longer exists (cascade delete) is fine
  if exists (select 1 from public.game_sessions where id = p_session) then
    select count(*) into n from public.session_teams where session_id = p_session;
    if n <> 10 then
      raise exception 'game session % must have exactly 10 teams (found %)', p_session, n
        using errcode = '23514';
    end if;
  end if;
end;
$$;

create function public.session_teams_ten_trigger()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform public.check_session_team_count(old.session_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    perform public.check_session_team_count(new.session_id);
  end if;
  return null;
end;
$$;

create function public.game_sessions_ten_trigger()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform public.check_session_team_count(new.id);
  return null;
end;
$$;

create constraint trigger session_teams_exactly_ten
  after insert or update or delete on public.session_teams
  deferrable initially deferred
  for each row execute function public.session_teams_ten_trigger();

create constraint trigger game_sessions_has_ten_teams
  after insert on public.game_sessions
  deferrable initially deferred
  for each row execute function public.game_sessions_ten_trigger();
