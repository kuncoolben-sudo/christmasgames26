-- Game 2, the New Year Countdown Race (docs/GDD_NEW_YEAR.md): every session plays one of the games, and game 2 has more
-- questions than game 1 (12 / 12 / 8 instead of 10 / 10 / 5). Sessions created before this migration are game 1.

alter table public.game_sessions
  add column game_id text not null default 'christmas'
    check (game_id in ('christmas', 'new_year'));

-- The question positions now allow the largest game: 12 per quiz and 8 for the boss. A check constraint cannot see the
-- session's game, so the exact count of each game is enforced by the server, which builds the question set
-- (docs/DATABASE.md). The old limit (10 per quiz, 5 for the boss) was an unnamed table check: it is found by what it says.
do $$
declare
  old_check text;
begin
  select c.conname into old_check
  from pg_constraint c
  where c.conrelid = 'public.session_questions'::regclass
    and c.contype = 'c'
    and pg_get_constraintdef(c.oid) like '%boss_battle%'
    and pg_get_constraintdef(c.oid) like '%position%';
  if old_check is null then
    raise exception 'the question position limit of session_questions was not found';
  end if;
  execute format('alter table public.session_questions drop constraint %I', old_check);
end $$;

alter table public.session_questions
  add constraint session_questions_position_max
    check ((activity = 'boss_battle' and position <= 8) or (activity <> 'boss_battle' and position <= 12));
