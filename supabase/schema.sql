-- Project Buddy: one row of synced data per signed-in user.
-- Run this once in your Supabase project: Dashboard → SQL Editor → New query → paste → Run.

create table if not exists public.user_data (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Signed-in users may use the table (newer Supabase projects don't grant this automatically).
-- Anonymous visitors get no access at all.
grant select, insert, update on public.user_data to authenticated;
revoke all on public.user_data from anon;

-- Row Level Security: each user can only see and change their own row.
alter table public.user_data enable row level security;

drop policy if exists "Users read own data" on public.user_data;
create policy "Users read own data" on public.user_data
  for select using (auth.uid() = user_id);

drop policy if exists "Users insert own data" on public.user_data;
create policy "Users insert own data" on public.user_data
  for insert with check (auth.uid() = user_id);

drop policy if exists "Users update own data" on public.user_data;
create policy "Users update own data" on public.user_data
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Live updates: lets other open devices hear about changes right away.
do $$
begin
  alter publication supabase_realtime add table public.user_data;
exception when duplicate_object then null;
end $$;
