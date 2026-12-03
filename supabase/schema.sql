-- Kupenkonsang Games: one table holding finished games.
-- Run this in the Supabase SQL editor, then set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.

create table if not exists public.games (
  id          text primary key,              -- hash of seed|map|roster|engine version
  seed        text not null,
  roster      jsonb not null,                -- ["satang","pann",...]
  map         text not null,                 -- map id, e.g. "paris"
  result      jsonb not null,                -- { winner, cycles, phases, kills, placements }
  created_at  timestamptz not null default now()
);

create index if not exists games_created_at_idx on public.games (created_at desc);

-- The site uses the public anon key, so allow anonymous read + insert (no update/delete).
-- Games are reproducible from seed + roster + map, so nothing here is secret.
alter table public.games enable row level security;

drop policy if exists "games are readable by anyone" on public.games;
create policy "games are readable by anyone" on public.games for select using (true);

drop policy if exists "anyone can record a game" on public.games;
create policy "anyone can record a game" on public.games for insert with check (true);

-- OPTIONAL: let the site delete games from the shared history ("Delete" in Past games).
-- Without this policy, deleting only hides games on the device that deleted them.
-- Warning: the anon key is public, so this lets ANY visitor delete ANY game. Only enable it if that's acceptable.
-- drop policy if exists "anyone can delete a game" on public.games;
-- create policy "anyone can delete a game" on public.games for delete using (true);
