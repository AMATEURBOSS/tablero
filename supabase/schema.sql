-- Tablero: everything the database needs.
-- In Supabase, open SQL Editor, paste this whole file and press Run.
-- It is safe to run again: it keeps players, games and scores.

-- ---------- Tables ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 24),
  created_at timestamptz not null default now()
);

create table if not exists public.games (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'waiting' check (status in ('waiting', 'active', 'finished', 'expired')),
  created_by uuid not null references public.profiles (id) on delete cascade,
  invited uuid references public.profiles (id) on delete cascade, -- set for rematches: only this player may join
  white uuid references public.profiles (id) on delete cascade,
  black uuid references public.profiles (id) on delete cascade,
  board int[] not null default '{0,-2,0,0,0,0,5,0,3,0,0,0,-5,5,0,0,0,-3,0,-5,0,0,0,0,2,0}', -- from White's side
  turn smallint not null default 1 check (turn in (1, -1)), -- 1 White, -1 Black
  dice int[],                                               -- null = the player has to roll
  move_count int not null default 0,
  winner uuid references public.profiles (id) on delete set null,
  points smallint,
  resigned boolean not null default false,
  rematch_id uuid references public.games (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- How a game begins: each player rolls one die ('opening'), the higher one decides whether to
-- play that roll or make a new one ('choice'), and then normal turns follow ('play').
alter table public.games add column if not exists phase text not null default 'play' check (phase in ('opening', 'choice', 'play'));
alter table public.games add column if not exists opening int[] not null default '{0,0}'; -- White's die, Black's die, 0 = not rolled
create index if not exists games_status_idx on public.games (status, updated_at desc);

create table if not exists public.moves (
  game_id uuid not null references public.games (id) on delete cascade,
  n int not null,
  side smallint not null,
  dice int[] not null,
  steps jsonb not null, -- [{"from":13,"die":5,"hit":false}, ...] from the mover's side
  created_at timestamptz not null default now(),
  primary key (game_id, n)
);

-- ---------- Groups ----------
-- Everything happens inside a group. Players only see the people, games and scores of their own groups.
create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  owner uuid references public.profiles (id) on delete set null,
  invite_code text not null unique default left(replace(gen_random_uuid()::text, '-', ''), 16),
  score_from timestamptz not null default '-infinity', -- games that ended before this no longer count
  created_at timestamptz not null default now()
);
create table if not exists public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  player_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, player_id)
);
create index if not exists group_members_player_idx on public.group_members (player_id);
alter table public.games add column if not exists group_id uuid references public.groups (id) on delete cascade;
create index if not exists games_group_idx on public.games (group_id, status);

-- Players and games from before groups existed go into one group.
do $$
declare gid uuid;
begin
  if not exists (select 1 from public.groups) and exists (select 1 from public.profiles) then
    insert into public.groups (name, owner) select 'Family', id from public.profiles order by created_at limit 1 returning id into gid;
    insert into public.group_members (group_id, player_id) select gid, id from public.profiles;
    update public.games set group_id = gid where group_id is null;
  end if;
end $$;

-- ---------- Who can see and change what ----------
-- Players can read what belongs to their groups. Nobody can write to groups, games or
-- moves directly: every change goes through the functions below.
create or replace function public.my_group_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select group_id from public.group_members where player_id = (select auth.uid())
$$;
-- Me, everyone in my groups, and anyone who has played there.
create or replace function public.my_player_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select (select auth.uid())
  union select player_id from public.group_members where group_id in (select public.my_group_ids())
  union select unnest(array[white, black, created_by]) from public.games
    where group_id in (select public.my_group_ids()) or (select auth.uid()) in (white, black, invited)
$$;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
drop policy if exists "players read their groups" on public.groups;
create policy "players read their groups" on public.groups for select to authenticated using (id in (select public.my_group_ids()));
drop policy if exists "players read their group members" on public.group_members;
create policy "players read their group members" on public.group_members for select to authenticated using (group_id in (select public.my_group_ids()));
revoke all on public.groups, public.group_members from anon, authenticated;
grant select on public.groups, public.group_members to authenticated;

alter table public.profiles enable row level security;
alter table public.games enable row level security;
alter table public.moves enable row level security;

drop policy if exists "players read profiles" on public.profiles;
create policy "players read profiles" on public.profiles for select to authenticated using (id in (select public.my_player_ids()));
drop policy if exists "players rename themselves" on public.profiles;
create policy "players rename themselves" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
drop policy if exists "players read games" on public.games;
create policy "players read games" on public.games for select to authenticated
  using (group_id in (select public.my_group_ids()) or (select auth.uid()) in (white, black, created_by, invited));
drop policy if exists "players read moves" on public.moves;
create policy "players read moves" on public.moves for select to authenticated using (game_id in (select id from public.games));

revoke all on public.profiles, public.games, public.moves from anon, authenticated;
grant select on public.profiles, public.games, public.moves to authenticated;
grant update (name) on public.profiles to authenticated;

-- ---------- New accounts ----------
create or replace function public.bg_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name)
  values (new.id, left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1), 'Player'), 24))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists bg_new_user on auth.users;
create trigger bg_new_user after insert on auth.users for each row execute function public.bg_new_user();
-- Accounts made before this file was run get a profile too.
insert into public.profiles (id, name)
select id, left(coalesce(nullif(trim(raw_user_meta_data ->> 'name'), ''), split_part(email, '@', 1), 'Player'), 24)
from auth.users on conflict (id) do nothing;

-- ---------- Rules ----------
-- Same board layout as src/engine.ts. SQL arrays start at 1, so point p is b[p + 1].
create or replace function public.bg_flip(b int[]) returns int[]
language sql immutable set search_path = '' as $$
  select array_agg(-b[27 - i] order by i) from generate_series(1, 26) i
$$;

create or replace function public.bg_off(b int[]) returns int
language sql immutable set search_path = '' as $$
  select 15 - coalesce(sum(greatest(v, 0)), 0)::int from unnest(b) v
$$;

create or replace function public.bg_can_step(b int[], f int, d int) returns boolean
language plpgsql immutable set search_path = '' as $$
declare t int := f - d;
begin
  if f is null or d is null or f < 1 or f > 25 or d < 1 or d > 6 or b[f + 1] <= 0 then return false; end if;
  if b[26] > 0 and f <> 25 then return false; end if;
  if t >= 1 then return b[t + 1] >= -1; end if;
  for i in 7..25 loop if b[i + 1] > 0 then return false; end if; end loop;
  if t < 0 then
    for i in f + 1..6 loop if b[i + 1] > 0 then return false; end if; end loop;
  end if;
  return true;
end $$;

create or replace function public.bg_step(b int[], f int, d int) returns int[]
language plpgsql immutable set search_path = '' as $$
declare t int := f - d;
begin
  b[f + 1] := b[f + 1] - 1;
  if t >= 1 then
    if b[t + 1] = -1 then
      b[t + 1] := 0;
      b[1] := b[1] - 1;
    end if;
    b[t + 1] := b[t + 1] + 1;
  end if;
  return b;
end $$;

-- The most dice that can be played from here.
create or replace function public.bg_max_dice(b int[], dice int[]) returns int
language plpgsql immutable set search_path = '' as $$
declare
  best int := 0;
  total int := coalesce(array_length(dice, 1), 0);
  d int;
  p int;
begin
  if total = 0 then return 0; end if;
  foreach d in array (select array_agg(distinct x) from unnest(dice) x) loop
    p := array_position(dice, d);
    for f in reverse 25..1 loop
      if b[f + 1] > 0 and public.bg_can_step(b, f, d) then
        best := greatest(best, 1 + public.bg_max_dice(public.bg_step(b, f, d), dice[:p - 1] || dice[p + 1:]));
        if best = total then return best; end if;
      end if;
    end loop;
  end loop;
  return best;
end $$;

-- Checks a whole turn. Returns the new board and the steps with hits marked, or raises an error.
create or replace function public.bg_play(b int[], dice int[], steps jsonb, out board int[], out played jsonb)
language plpgsql immutable set search_path = '' as $$
declare
  remaining int[] := case when dice[1] = dice[2] then array[dice[1], dice[1], dice[1], dice[1]] else dice end;
  all_dice int[] := remaining;
  s jsonb;
  f int;
  d int;
  p int;
  used int := 0;
begin
  board := b;
  played := '[]';
  if jsonb_typeof(steps) is distinct from 'array' or jsonb_array_length(steps) > 4 then raise exception 'illegal_move'; end if;
  for s in select value from jsonb_array_elements(steps) loop
    f := (s ->> 'from')::int;
    d := (s ->> 'die')::int;
    p := array_position(remaining, d);
    if p is null or not public.bg_can_step(board, f, d) then raise exception 'illegal_move'; end if;
    played := played || jsonb_build_object('from', f, 'die', d, 'hit', f > d and board[f - d + 1] = -1);
    board := public.bg_step(board, f, d);
    remaining := remaining[:p - 1] || remaining[p + 1:];
    used := used + 1;
  end loop;
  if used < array_length(all_dice, 1) then
    if used < public.bg_max_dice(b, all_dice) then raise exception 'must_use_more_dice'; end if;
    -- Only one of two different dice can be played: it has to be the higher one if possible.
    if used = 1 and array_length(all_dice, 1) = 2 and (steps -> 0 ->> 'die')::int < greatest(dice[1], dice[2]) then
      for i in 1..25 loop
        if public.bg_can_step(b, i, greatest(dice[1], dice[2])) then raise exception 'must_use_higher_die'; end if;
      end loop;
    end if;
  end if;
end $$;

-- 1 normal, 2 gammon, 3 backgammon. The board is from the winner's side.
create or replace function public.bg_points(b int[]) returns int
language sql immutable set search_path = '' as $$
  select case
    when public.bg_off(public.bg_flip(b)) > 0 then 1
    when exists (select 1 from unnest(b[1:7]) v where v < 0) then 3
    else 2 end
$$;

create or replace function public.bg_die() returns int
language sql volatile set search_path = '' as $$ select floor(random() * 6)::int + 1 $$;

-- ---------- What players can do ----------
create or replace function public.bg_me() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  return auth.uid();
end $$;

create or replace function public.create_group(group_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.bg_me();
  grp uuid;
begin
  if (select count(*) from public.groups where owner = me) >= 20 then raise exception 'too_many_groups'; end if;
  insert into public.groups (name, owner) values (left(trim(group_name), 40), me) returning id into grp;
  insert into public.group_members (group_id, player_id) values (grp, me);
  return grp;
end $$;

-- What someone sees when they open an invitation link, before they join.
create or replace function public.group_invite(code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', g.id, 'name', g.name, 'owner', p.name,
    'member', exists (select 1 from public.group_members m where m.group_id = g.id and m.player_id = public.bg_me()))
  from public.groups g left join public.profiles p on p.id = g.owner where g.invite_code = code
$$;
create or replace function public.join_group(code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.bg_me();
  grp uuid;
begin
  select id into grp from public.groups where invite_code = code;
  if grp is null then raise exception 'not_found'; end if;
  insert into public.group_members (group_id, player_id) values (grp, me) on conflict do nothing;
  return grp;
end $$;

-- If the owner leaves, whoever has been there longest takes over. An empty group is deleted.
create or replace function public.leave_group(grp uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.bg_me();
  heir uuid;
begin
  perform 1 from public.groups where id = grp for update;
  delete from public.group_members where group_id = grp and player_id = me;
  if not found then raise exception 'not_found'; end if;
  delete from public.games where group_id = grp and status = 'waiting' and created_by = me;
  select player_id into heir from public.group_members where group_id = grp order by joined_at, player_id limit 1;
  if heir is null then
    delete from public.groups where id = grp;
  else
    update public.groups set owner = heir where id = grp and owner = me;
  end if;
end $$;

-- The rest is for the group's owner.
create or replace function public.bg_own(grp uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not exists (select 1 from public.groups where id = grp and owner = public.bg_me()) then raise exception 'not_owner'; end if;
end $$;
create or replace function public.rename_group(grp uuid, group_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.bg_own(grp);
  update public.groups set name = left(trim(group_name), 40) where id = grp;
end $$;
-- Scores start from zero again. The old games are kept, they just stop counting.
create or replace function public.reset_scores(grp uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.bg_own(grp);
  update public.groups set score_from = clock_timestamp() where id = grp;
end $$;
create or replace function public.new_invite_link(grp uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.bg_own(grp);
  update public.groups set invite_code = left(replace(gen_random_uuid()::text, '-', ''), 16) where id = grp;
end $$;
-- Also changes the link, so the person can't come straight back with the old one.
create or replace function public.remove_member(grp uuid, player uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.bg_own(grp);
  if player = public.bg_me() then raise exception 'not_owner'; end if;
  delete from public.group_members where group_id = grp and player_id = player;
  delete from public.games where group_id = grp and status = 'waiting' and player in (created_by, invited);
  perform public.new_invite_link(grp);
end $$;

-- Start a game in a group and wait for someone to join. One open invitation per player and group
-- at a time; there is no limit on games being played.
drop function if exists public.create_game();
create or replace function public.create_game(grp uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.bg_me();
  gid uuid;
begin
  if grp is null then
    select group_id into grp from public.group_members where player_id = me order by joined_at limit 1;
    if grp is null then grp := public.create_group((select name from public.profiles where id = me)); end if;
  elsif not exists (select 1 from public.group_members where group_id = grp and player_id = me) then
    raise exception 'not_found';
  end if;
  select id into gid from public.games where status = 'waiting' and created_by = me and invited is null and group_id = grp limit 1;
  if gid is null then
    insert into public.games (created_by, group_id) values (me, grp) returning id into gid;
  else
    update public.games set updated_at = now() where id = gid;
  end if;
  return gid;
end $$;

-- What someone sees when they open a link to a game they can't see yet.
create or replace function public.game_invite(gid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('host', p.name, 'group', gr.name)
  from public.games g join public.profiles p on p.id = g.created_by join public.groups gr on gr.id = g.group_id
  where g.id = gid and g.status = 'waiting' and g.invited is null and public.bg_me() is not null
$$;

-- Joining a game from its link also adds the player to the group it belongs to.
-- open_roll: the players make the opening roll themselves. Without it, the server does it for them.
drop function if exists public.join_game(uuid);
create or replace function public.join_game(gid uuid, open_roll boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.bg_me();
  g public.games;
  a int;
  b int;
  me_white boolean := random() < 0.5;
begin
  select * into g from public.games where id = gid for update;
  if g.id is null then raise exception 'not_found'; end if;
  if me in (g.white, g.black) then return gid; end if;
  if g.status <> 'waiting' or g.created_by = me or (g.invited is not null and g.invited <> me) then
    raise exception 'cannot_join';
  end if;
  if g.invited is null and g.group_id is not null then
    insert into public.group_members (group_id, player_id) values (g.group_id, me) on conflict do nothing;
  end if;
  -- One die each, higher starts and plays both.
  loop
    a := public.bg_die();
    b := public.bg_die();
    exit when a <> b;
  end loop;
  update public.games set
    status = 'active',
    white = case when me_white then me else g.created_by end,
    black = case when me_white then g.created_by else me end,
    turn = case when open_roll or a > b then 1 else -1 end,
    dice = case when open_roll then null else array[a, b] end,
    phase = case when open_roll then 'opening' else 'play' end,
    updated_at = now()
  where id = gid;
  return gid;
end $$;

create or replace function public.cancel_game(gid uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.games where id = gid and status = 'waiting' and public.bg_me() in (created_by, invited)
$$;

create or replace function public.roll_dice(gid uuid) returns int[]
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.bg_me();
  g public.games;
  i int;
begin
  select * into g from public.games where id = gid for update;
  if g.status = 'active' and g.phase = 'opening' and me in (g.white, g.black) then
    -- One die each. A tie is rolled again.
    i := case when me = g.white then 1 else 2 end;
    if g.opening[1] = g.opening[2] then g.opening := '{0,0}'; end if;
    if g.opening[i] = 0 then
      g.opening[i] := public.bg_die();
      update public.games set opening = g.opening, updated_at = now() where id = gid;
      if 0 <> all (g.opening) and g.opening[1] <> g.opening[2] then
        update public.games set phase = 'choice', turn = case when g.opening[1] > g.opening[2] then 1 else -1 end where id = gid;
      end if;
    end if;
    return g.opening;
  end if;
  if g.status is distinct from 'active' or me is distinct from (case when g.turn = 1 then g.white else g.black end) then
    raise exception 'not_your_turn';
  end if;
  if g.dice is null and g.phase = 'play' then
    g.dice := array[public.bg_die(), public.bg_die()];
    update public.games set dice = g.dice, updated_at = now() where id = gid;
  end if;
  return g.dice;
end $$;

-- The winner of the opening roll plays those two dice, or rolls both dice again.
create or replace function public.choose_opening(gid uuid, again boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.bg_me();
  g public.games;
begin
  select * into g from public.games where id = gid for update;
  if g.status is distinct from 'active' or g.phase <> 'choice'
     or me is distinct from (case when g.turn = 1 then g.white else g.black end) then
    raise exception 'not_your_turn';
  end if;
  update public.games set
    phase = 'play',
    dice = case when again then array[public.bg_die(), public.bg_die()] else g.opening end,
    updated_at = now()
  where id = gid;
end $$;

create or replace function public.play_move(gid uuid, steps jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.bg_me();
  g public.games;
  mine int[];
  r record;
begin
  select * into g from public.games where id = gid for update;
  if g.status is distinct from 'active' or g.dice is null
     or me is distinct from (case when g.turn = 1 then g.white else g.black end) then
    raise exception 'not_your_turn';
  end if;
  mine := case when g.turn = 1 then g.board else public.bg_flip(g.board) end;
  select * into r from public.bg_play(mine, g.dice, steps);
  insert into public.moves (game_id, n, side, dice, steps) values (gid, g.move_count + 1, g.turn, g.dice, r.played);
  update public.games set
    board = case when g.turn = 1 then r.board else public.bg_flip(r.board) end,
    move_count = g.move_count + 1,
    dice = null,
    turn = case when public.bg_off(r.board) = 15 then g.turn else -g.turn end,
    status = case when public.bg_off(r.board) = 15 then 'finished' else 'active' end,
    winner = case when public.bg_off(r.board) = 15 then me end,
    points = case when public.bg_off(r.board) = 15 then public.bg_points(r.board) end,
    updated_at = now()
  where id = gid;
end $$;

-- Giving up costs 1 point, or the full gammon value if the other player is already bearing off.
create or replace function public.resign_game(gid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.bg_me();
  g public.games;
  theirs int[];
begin
  select * into g from public.games where id = gid for update;
  if g.status is distinct from 'active' or not (me in (g.white, g.black)) then raise exception 'not_found'; end if;
  theirs := case when me = g.black then g.board else public.bg_flip(g.board) end;
  update public.games set
    status = 'finished', dice = null, resigned = true,
    winner = case when me = g.white then g.black else g.white end,
    points = case when public.bg_off(theirs) > 0 then public.bg_points(theirs) else 1 end,
    updated_at = now()
  where id = gid;
end $$;

-- The first player to ask creates the rematch; the second one joins it.
drop function if exists public.rematch(uuid);
create or replace function public.rematch(gid uuid, open_roll boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.bg_me();
  g public.games;
  nid uuid;
begin
  select * into g from public.games where id = gid for update;
  if g.status is distinct from 'finished' or not (me in (g.white, g.black)) then raise exception 'not_found'; end if;
  if g.rematch_id is not null then
    if exists (select 1 from public.games where id = g.rematch_id and status = 'waiting' and invited = me) then
      return public.join_game(g.rematch_id, open_roll);
    end if;
    return g.rematch_id;
  end if;
  insert into public.games (created_by, group_id, invited) values (me, g.group_id, case when me = g.white then g.black else g.white end)
  returning id into nid;
  update public.games set rematch_id = nid where id = gid;
  return nid;
end $$;

-- Games nobody has touched for 7 days end with no score. The app calls this when someone opens
-- the lobby. Change '7 days' (twice) to end them sooner or later.
create or replace function public.close_idle_games() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.bg_me();
  delete from public.games where status = 'waiting' and updated_at < now() - interval '7 days';
  update public.games set status = 'expired', dice = null where status = 'active' and updated_at < now() - interval '7 days';
end $$;

-- Only signed-in players can call the functions above; the helpers can't be called from outside.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'bg\_%' or p.proname in
      ('create_game', 'join_game', 'cancel_game', 'roll_dice', 'choose_opening', 'play_move', 'resign_game', 'rematch', 'close_idle_games',
       'my_group_ids', 'my_player_ids', 'create_group', 'group_invite', 'join_group', 'leave_group', 'rename_group',
       'reset_scores', 'new_invite_link', 'remove_member', 'game_invite'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname not like 'bg\_%' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;

-- ---------- Scores ----------
drop view if exists public.leaderboard;
create view public.leaderboard with (security_invoker = on) as
select gr.id as group_id, p.id, p.name,
  count(g.id) filter (where g.winner = p.id)::int as wins,
  count(g.id) filter (where g.winner <> p.id)::int as losses,
  count(g.id) filter (where g.winner = p.id and g.points >= 2)::int as gammons,
  coalesce(sum(g.points) filter (where g.winner = p.id), 0)::int as points
from public.groups gr
join public.group_members m on m.group_id = gr.id
join public.profiles p on p.id = m.player_id
left join public.games g on g.group_id = gr.id and g.status = 'finished' and g.winner is not null
  and g.updated_at > gr.score_from and p.id in (g.white, g.black)
group by gr.id, p.id, p.name;
revoke all on public.leaderboard from anon, authenticated;
grant select on public.leaderboard to authenticated;

-- ---------- Live updates ----------
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'games') then
    alter publication supabase_realtime add table public.games;
  end if;
end $$;
