-- Row Level Security: defence in depth. The browser never talks to the database; only the game server does,
-- through a privileged connection. With RLS enabled and NO policies, the Supabase Data API (anon /
-- authenticated roles) can read and write nothing. See docs/DATABASE.md §3.

alter table public.teachers          enable row level security;
alter table public.game_sessions     enable row level security;
alter table public.session_teams     enable row level security;
alter table public.session_questions enable row level security;
alter table public.answers           enable row level security;
alter table public.game_events       enable row level security;

-- Strip every privilege from the Data API roles (they only exist on Supabase, so guard for plain PostgreSQL).
do $$
declare
  api_role text;
begin
  foreach api_role in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = api_role) then
      execute format('revoke all on all tables in schema public from %I', api_role);
      execute format('revoke all on all sequences in schema public from %I', api_role);
      execute format('revoke all on all functions in schema public from %I', api_role);
      execute format('alter default privileges in schema public revoke all on tables from %I', api_role);
      execute format('alter default privileges in schema public revoke all on sequences from %I', api_role);
      execute format('alter default privileges in schema public revoke all on functions from %I', api_role);
    end if;
  end loop;
end
$$;

-- Trigger helper functions must not be callable as RPC endpoints by anyone.
revoke all on function public.check_session_team_count(uuid) from public;
revoke all on function public.session_teams_ten_trigger() from public;
revoke all on function public.game_sessions_ten_trigger() from public;
