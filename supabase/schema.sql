-- GridLock leaderboard schema. Run this once in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- It is safe to run again (every statement is "if not exists", "create or replace", or checks first), and
-- running it again is also how a project made by an earlier version of this file is brought up to date.
--
-- The browser only ever holds the project's public key, so the tables themselves are closed to it (row level
-- security on, no policies, no grants). The six functions below are the only doors. Each runs as its
-- owner (SECURITY DEFINER), so it can read and write the table, and each checks its own arguments.
--
--   get_leaderboard(size, kind, player, perks, twist) → the top 10 for one board, plus the caller's own row if outside
--                                               (the Twist board of one twist, or of every twist: each player's best)
--   submit_score(player, name, size, kind, value, perks, twist) → keeps the highest value per player and board
--   get_daily(day, player)                      → the top 10 of one day's daily grid, plus the caller's own row
--   submit_daily(player, name, day, size, value) → the player's score on that day's grid (the highest, if posted twice)
--   rename_player(player, name)                 → a new name on every row of that player, daily rows included
--   remove_player(player)                       → a player who goes anonymous disappears from every board
--
-- The daily grid has a table of its own, one row per player and day (the day as the player's local date,
-- YYYY-MM-DD; the grid's size is hashed from the day in the game and stored here for display).
-- A board is a size, a kind and a mode: size is 5 or 6, kind is 'score' (best single-board score; 'level', the
-- highest level reached, is history: the level boards went in Dec 2026 and submit_score refuses the kind, though
-- old rows may sit in the table until deleted), perks is false for the base game and true for boards played with
-- a twist (Twist: a daily grid's twist or one chosen under Free Play; a run posts nothing). A Twist row also names its twist (the id from
-- js/daily.js TWISTS, such as 'long-haul'; '' on every other row), so a player has a row per twist, and the
-- Twist board can be read for one twist or across all of them (each player's best). player is a random id the
-- game makes up on the device; name is what the player typed (1 to 16 characters). hidden is for moderation:
-- tick it in the Table Editor and the row stays but leaves the boards.
--
-- If you ever change a function's parameter list, drop the old signature first ("create or replace" with
-- different parameters makes a second overload, and the API refuses ambiguous names). The drops below take
-- care of the signatures this file used before perks, and then twist, were columns.

begin;

create table if not exists public.leaderboard (
  player_id  uuid        not null,
  size       smallint    not null check (size in (5, 6)),
  kind       text        not null check (kind in ('score', 'level')),
  perks      boolean     not null default false,
  twist      text        not null default '' check (twist = '' or twist ~ '^[a-z][a-z0-9-]{0,31}$'),
  name       text        not null check (char_length(name) between 1 and 16),
  value      integer     not null check (value >= 0),
  hidden     boolean     not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (player_id, size, kind, perks, twist)
);

-- A table made by an earlier version of this script: add what is new. Existing rows are plain games (perks false)
-- with no twist; a Twist row from before the column (a twisted daily grid's, with no twist named) is read under no
-- twist in particular and is best cleared: delete from public.leaderboard where kind = 'score' and perks and twist = '';
alter table public.leaderboard add column if not exists hidden boolean not null default false;
alter table public.leaderboard add column if not exists perks boolean not null default false;
alter table public.leaderboard add column if not exists twist text not null default '';
alter table public.leaderboard drop constraint if exists leaderboard_twist_check;
alter table public.leaderboard add constraint leaderboard_twist_check check (twist = '' or twist ~ '^[a-z][a-z0-9-]{0,31}$');

-- The primary key must include perks and twist (one row per player and board). Replace it only if it does not yet.
do $$
declare
  v_pk text;
begin
  select c.conname into v_pk
  from pg_constraint c
  where c.conrelid = 'public.leaderboard'::regclass and c.contype = 'p';
  if v_pk is not null and not exists (
    select 1
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
    where c.conrelid = 'public.leaderboard'::regclass and c.contype = 'p' and a.attname = 'twist'
  ) then
    execute format('alter table public.leaderboard drop constraint %I', v_pk);
    alter table public.leaderboard add primary key (player_id, size, kind, perks, twist);
  end if;
end
$$;

drop index if exists public.leaderboard_rank_idx; -- the index from before perks
drop index if exists public.leaderboard_board_idx; -- the index from before twist
create index if not exists leaderboard_board_twist_idx on public.leaderboard (size, kind, perks, twist, value desc, updated_at asc);

alter table public.leaderboard enable row level security;
revoke all on table public.leaderboard from public, anon, authenticated;

-- The daily grid: one row per player and day. A post is taken for any day since the first grid (a grid played
-- from the archive joins its day's board) but never for a day in the future.
create table if not exists public.daily_leaderboard (
  player_id  uuid        not null,
  day        date        not null,
  size       smallint    not null check (size in (5, 6)),
  name       text        not null check (char_length(name) between 1 and 16),
  value      integer     not null check (value >= 0),
  hidden     boolean     not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (player_id, day)
);

create index if not exists daily_leaderboard_rank_idx on public.daily_leaderboard (day, value desc, updated_at asc);

alter table public.daily_leaderboard enable row level security;
revoke all on table public.daily_leaderboard from public, anon, authenticated;

-- The signatures from before perks, and from before twist: gone, so that only the new ones answer.
drop function if exists public.submit_score(uuid, text, integer, text, integer);
drop function if exists public.get_leaderboard(integer, text, uuid);
drop function if exists public.submit_score(uuid, text, integer, text, integer, boolean);
drop function if exists public.get_leaderboard(integer, text, uuid, boolean);

-- A name as the server keeps it: control and invisible characters removed (C0 and C1 controls, zero-width
-- spaces and joiners, direction marks, soft hyphens, the byte-order mark), every kind of whitespace collapsed
-- to one space, trimmed, at most 16 characters; null when nothing is left. The game applies the same rule
-- (cleanName in js/leaderboard.js) before sending.
create or replace function public.clean_name(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(
    btrim(left(btrim(regexp_replace(
      regexp_replace(coalesce(p_name, ''), '[\u0000-\u001f\u007f-\u009f­؜᠎​-‏‪-‮⁠-⁤⁦-⁯﻿]', '', 'g'),
      '[\s   -     　]+', ' ', 'g')), 16)),
    ''
  );
$$;

-- Post a result. The row keeps the highest value ever posted for that player and board; the name is
-- refreshed on every post so a rename shows up even if rename_player never reached the server. p_perks
-- defaults to false so a game from before the perk boards still posts to the plain ones. A Twist score (kind
-- 'score', perks true) names its twist; every other post is stored under no twist, whatever it sends.
create or replace function public.submit_score(p_player uuid, p_name text, p_size integer, p_kind text, p_value integer, p_perks boolean default false, p_twist text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := public.clean_name(p_name);
  v_max integer := case p_kind when 'score' then 5000 else -1 end; -- the level boards are gone (Dec 2026): a Multi Round run stays on its device
  v_twist text := case when p_kind = 'score' and coalesce(p_perks, false) then p_twist else '' end;
begin
  if p_player is null then raise exception 'player required'; end if;
  if v_name is null then raise exception 'name required'; end if;
  if p_size is null or p_size not in (5, 6) then raise exception 'size must be 5 or 6'; end if;
  if p_kind is null or p_kind <> 'score' then raise exception 'kind must be score'; end if; -- no level posts, even from an old build
  if p_value is null or p_value < 0 or p_value > v_max then raise exception 'value out of range'; end if;
  if v_twist is null or (v_twist <> '' and v_twist !~ '^[a-z][a-z0-9-]{0,31}$') or (p_kind = 'score' and coalesce(p_perks, false) and v_twist = '') then raise exception 'twist required on the Twist board'; end if;
  insert into public.leaderboard as l (player_id, size, kind, perks, twist, name, value)
  values (p_player, p_size, p_kind, coalesce(p_perks, false), v_twist, v_name, p_value)
  on conflict (player_id, size, kind, perks, twist) do update
    set name = excluded.name,
        value = greatest(l.value, excluded.value),
        updated_at = case when excluded.value > l.value then now() else l.updated_at end;
end;
$$;

-- Post a daily grid score. One row per player and day; the highest value stays if a day is posted twice. Any day
-- since the first grid is taken, so a grid played from the archive joins its day's board.
create or replace function public.submit_daily(p_player uuid, p_name text, p_day date, p_size integer, p_value integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := public.clean_name(p_name);
begin
  if p_player is null then raise exception 'player required'; end if;
  if v_name is null then raise exception 'name required'; end if;
  if p_day is null or p_day < date '2026-11-15' or p_day > current_date + 1 then raise exception 'day out of range'; end if; -- any day since the first grid (the archive), none from the future
  if p_size is null or p_size not in (5, 6) then raise exception 'size must be 5 or 6'; end if;
  if p_value is null or p_value < 0 or p_value > 5000 then raise exception 'value out of range'; end if;
  insert into public.daily_leaderboard as l (player_id, day, size, name, value)
  values (p_player, p_day, p_size, v_name, p_value)
  on conflict (player_id, day) do update
    set name = excluded.name,
        value = greatest(l.value, excluded.value),
        updated_at = case when excluded.value > l.value then now() else l.updated_at end;
end;
$$;

create or replace function public.rename_player(p_player uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := public.clean_name(p_name);
begin
  if p_player is null then raise exception 'player required'; end if;
  if v_name is null then raise exception 'name required'; end if;
  update public.leaderboard set name = v_name where player_id = p_player;
  update public.daily_leaderboard set name = v_name where player_id = p_player;
end;
$$;

create or replace function public.remove_player(p_player uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_player is null then raise exception 'player required'; end if;
  delete from public.leaderboard where player_id = p_player;
  delete from public.daily_leaderboard where player_id = p_player;
end;
$$;

-- The top 10 of one board (ties broken by who got there first), plus the caller's own row with its rank
-- when it sits outside the top 10. "me" marks the caller's row. Hidden rows are left out. p_perks defaults
-- to false so a game from before the perk boards still reads the plain ones. On the Twist board p_twist
-- picks one twist's rows; left out, the board spans every twist and each player stands once, at their best
-- (a Twist row from before the column, naming no twist, is on neither).
create or replace function public.get_leaderboard(p_size integer, p_kind text, p_player uuid default null, p_perks boolean default false, p_twist text default null)
returns table (rank integer, name text, value integer, me boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with best as (
    select distinct on (l.player_id) l.player_id, l.name, l.value, l.updated_at
    from public.leaderboard l
    where l.size = p_size and l.kind = p_kind and l.perks = coalesce(p_perks, false) and not l.hidden
      and (case when p_twist is null then (not coalesce(p_perks, false) or p_kind <> 'score' or l.twist <> '') else l.twist = p_twist end)
    order by l.player_id, l.value desc, l.updated_at asc
  ), ranked as (
    select b.player_id, b.name, b.value,
           (row_number() over (order by b.value desc, b.updated_at asc, b.player_id))::integer as rank
    from best b
  )
  select r.rank, r.name, r.value, (r.player_id = p_player) is true as me
  from ranked r
  where r.rank <= 10 or r.player_id = p_player
  order by r.rank;
$$;

-- The top 10 of one day's daily grid, plus the caller's own row when it sits outside the top 10.
create or replace function public.get_daily(p_day date, p_player uuid default null)
returns table (rank integer, name text, value integer, me boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with ranked as (
    select l.player_id, l.name, l.value,
           (row_number() over (order by l.value desc, l.updated_at asc, l.player_id))::integer as rank
    from public.daily_leaderboard l
    where l.day = p_day and not l.hidden
  )
  select r.rank, r.name, r.value, (r.player_id = p_player) is true as me
  from ranked r
  where r.rank <= 10 or r.player_id = p_player
  order by r.rank;
$$;

-- Only the public key's roles may call the six doors; the helper stays internal.
revoke all on function public.clean_name(text) from public, anon, authenticated;
revoke all on function public.submit_score(uuid, text, integer, text, integer, boolean, text) from public;
revoke all on function public.rename_player(uuid, text) from public;
revoke all on function public.remove_player(uuid) from public;
revoke all on function public.get_leaderboard(integer, text, uuid, boolean, text) from public;
revoke all on function public.submit_daily(uuid, text, date, integer, integer) from public;
revoke all on function public.get_daily(date, uuid) from public;
grant execute on function public.submit_daily(uuid, text, date, integer, integer) to anon, authenticated;
grant execute on function public.get_daily(date, uuid) to anon, authenticated;
grant execute on function public.submit_score(uuid, text, integer, text, integer, boolean, text) to anon, authenticated;
grant execute on function public.rename_player(uuid, text) to anon, authenticated;
grant execute on function public.remove_player(uuid) to anon, authenticated;
grant execute on function public.get_leaderboard(integer, text, uuid, boolean, text) to anon, authenticated;

notify pgrst, 'reload schema'; -- the API learns the new signatures at once

commit;
