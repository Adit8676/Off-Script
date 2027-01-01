create table public.story_sessions (
  id uuid primary key,
  call_id text not null check (length(trim(call_id)) > 0),
  revision integer not null default 0 check (revision >= 0),
  state jsonb not null check (jsonb_typeof(state) = 'object'),
  created_at timestamptz not null default now()
);

alter table public.story_sessions enable row level security;
-- Access is restricted to the server's service role.
revoke all on public.story_sessions from anon, authenticated;
grant select, insert, update on public.story_sessions to service_role;
