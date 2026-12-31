-- Tablero, part 2: matches, doubling cube, turn timer, chat, records, seasons and notifications.
-- Run this after schema.sql, the same way. If you ever run schema.sql again, run this again too.

-- ---------- Game options ----------
alter table public.games
  add column if not exists match_to int not null default 1,            -- points needed to win the match
  add column if not exists score int[] not null default '{0,0}',       -- White, Black: before this game, or after it once finished
  add column if not exists cube_on boolean not null default false,
  add column if not exists cube int not null default 1,
  add column if not exists cube_owner smallint not null default 0,     -- 0 = either player may double
  add column if not exists cube_free boolean not null default false,   -- house rule: either player may always double
  add column if not exists crawford boolean not null default false,    -- no doubling in this one game
  add column if not exists turn_limit int,                             -- seconds per turn, null = no timer
  add column if not exists turn_started timestamptz not null default now(),
  add column if not exists missed int[] not null default '{0,0}';      -- turns in a row that ran out
alter table public.games drop constraint if exists games_phase_check;
alter table public.games add constraint games_phase_check check (phase in ('opening', 'choice', 'play', 'double'));

-- Who has to act: 1 White, -1 Black, 0 both or nobody.
create or replace function public.bg_side(g public.games) returns int
language sql immutable set search_path = '' as $$
  select case when g.status <> 'active' or g.phase = 'opening' then 0 when g.phase = 'double' then -g.turn else g.turn end
$$;

create or replace function public.bg_game_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.status, new.phase, new.turn, new.move_count, new.opening) is distinct from (old.status, old.phase, old.turn, old.move_count, old.opening) then
    new.turn_started := now();
  end if;
  if new.move_count > old.move_count then new.missed[case when old.turn = 1 then 1 else 2 end] := 0; end if;
  if new.status = 'finished' and old.status = 'active' then
    new.points := new.points * new.cube;
    if new.winner = new.white then new.score[1] := new.score[1] + new.points; else new.score[2] := new.score[2] + new.points; end if;
  end if;
  return new;
end $$;
drop trigger if exists bg_game_change on public.games;
create trigger bg_game_change before update on public.games for each row execute function public.bg_game_change();

drop function if exists public.create_game(uuid);
drop function if exists public.create_game(uuid, int, boolean, int);
create or replace function public.create_game(grp uuid default null, points_to int default 1, with_cube boolean default false, seconds int default null, either_doubles boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.bg_me();
  gid uuid;
begin
  if points_to not in (1, 3, 5, 7) or seconds not between 10 and 604800 then raise exception 'bad_options'; end if;
  if grp is null then
    select group_id into grp from public.group_members where player_id = me order by joined_at limit 1;
    if grp is null then grp := public.create_group((select name from public.profiles where id = me)); end if;
  elsif not exists (select 1 from public.group_members where group_id = grp and player_id = me) then
    raise exception 'not_found';
  end if;
  select id into gid from public.games where status = 'waiting' and created_by = me and invited is null and group_id = grp limit 1;
  if gid is null then
    insert into public.games (created_by, group_id) values (me, grp) returning id into gid;
  end if;
  update public.games set match_to = points_to, cube_on = with_cube, cube_free = with_cube and either_doubles, turn_limit = seconds, updated_at = now() where id = gid;
  return gid;
end $$;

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
  insert into public.games (created_by, group_id, invited, match_to, cube_on, cube_free, turn_limit)
  values (me, g.group_id, case when me = g.white then g.black else g.white end, g.match_to, g.cube_on, g.cube_free, g.turn_limit)
  returning id into nid;
  update public.games set rematch_id = nid where id = gid;
  return nid;
end $$;

-- The next game of a match. The first game after someone gets one point away from winning has no
-- doubling (the Crawford rule).
create or replace function public.next_game(gid uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.bg_me();
  g public.games;
  before int;
  nid uuid;
begin
  select * into g from public.games where id = gid for update;
  if g.status is distinct from 'finished' or not (me in (g.white, g.black)) or greatest(g.score[1], g.score[2]) >= g.match_to then
    raise exception 'not_found';
  end if;
  if g.rematch_id is not null then return g.rematch_id; end if;
  before := case when g.winner = g.white then greatest(g.score[1] - g.points, g.score[2]) else greatest(g.score[1], g.score[2] - g.points) end;
  insert into public.games (created_by, group_id, status, phase, white, black, match_to, score, cube_on, cube_free, turn_limit, crawford)
  values (me, g.group_id, 'active', 'opening', g.white, g.black, g.match_to, g.score, g.cube_on, g.cube_free, g.turn_limit,
    greatest(g.score[1], g.score[2]) = g.match_to - 1 and before < g.match_to - 1)
  returning id into nid;
  update public.games set rematch_id = nid where id = gid;
  return nid;
end $$;

-- ---------- Doubling cube ----------
create or replace function public.offer_double(gid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.bg_me();
  g public.games;
begin
  select * into g from public.games where id = gid for update;
  if g.status is distinct from 'active' or g.phase <> 'play' or g.dice is not null or not g.cube_on or g.crawford
     or g.cube >= 64 or g.cube_owner not in (0, g.turn) or me is distinct from (case when g.turn = 1 then g.white else g.black end) then
    raise exception 'not_your_turn';
  end if;
  update public.games set phase = 'double', updated_at = now() where id = gid;
end $$;

-- Take it, own the cube and play on for twice the points, or give up the game for what it was worth before.
create or replace function public.answer_double(gid uuid, take boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.bg_me();
  g public.games;
begin
  select * into g from public.games where id = gid for update;
  if g.status is distinct from 'active' or g.phase <> 'double' or me is distinct from (case when g.turn = 1 then g.black else g.white end) then
    raise exception 'not_your_turn';
  end if;
  if take then
    update public.games set phase = 'play', cube = g.cube * 2, cube_owner = case when g.cube_free then 0 else -g.turn end, updated_at = now() where id = gid;
  else
    update public.games set phase = 'play', status = 'finished', resigned = true, points = 1, updated_at = now(),
      winner = case when g.turn = 1 then g.white else g.black end where id = gid;
  end if;
end $$;

-- ---------- Turn timer ----------
create or replace function public.server_now() returns timestamptz
language sql stable set search_path = '' as $$ select now() $$;

-- Some legal way to play the dice.
create or replace function public.bg_any_play(b int[], dice int[]) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  rem int[] := case when dice[1] = dice[2] then array_fill(dice[1], array[4]) else dice end;
  steps jsonb := '[]';
  most int;
  d int;
  p int;
  found_one boolean;
begin
  loop
    most := public.bg_max_dice(b, rem);
    exit when most = 0;
    found_one := false;
    for d in select distinct x from unnest(rem) x order by x desc loop
      p := array_position(rem, d);
      for f in reverse 25..1 loop
        if public.bg_can_step(b, f, d) and 1 + public.bg_max_dice(public.bg_step(b, f, d), rem[:p - 1] || rem[p + 1:]) = most then
          steps := steps || jsonb_build_object('from', f, 'die', d);
          b := public.bg_step(b, f, d);
          rem := rem[:p - 1] || rem[p + 1:];
          found_one := true;
          exit;
        end if;
      end loop;
      exit when found_one;
    end loop;
  end loop;
  return steps;
end $$;

-- Either player's app calls this when a turn has run out. The turn is then played automatically
-- (a double is declined), and a player who misses 3 turns in a row loses the game.
create or replace function public.time_up(gid uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.bg_me();
  mine text := current_setting('request.jwt.claims', true);
  g public.games;
  side int;
  late uuid;
  misses int;
  roll int[];
begin
  select * into g from public.games where id = gid for update;
  if g.status is distinct from 'active' or not (me in (g.white, g.black)) then raise exception 'not_found'; end if;
  if g.turn_limit is null or now() < g.turn_started + make_interval(secs => g.turn_limit + 1) then return false; end if;
  side := public.bg_side(g);
  if side = 0 then
    perform set_config('request.jwt.claims', json_build_object('sub', g.white)::text, true);
    perform public.roll_dice(gid);
    perform set_config('request.jwt.claims', json_build_object('sub', g.black)::text, true);
    perform public.roll_dice(gid);
  else
    late := case when side = 1 then g.white else g.black end;
    misses := g.missed[case when side = 1 then 1 else 2 end] + 1;
    perform set_config('request.jwt.claims', json_build_object('sub', late)::text, true);
    if misses >= 3 then
      perform public.resign_game(gid);
    elsif g.phase = 'choice' then
      perform public.choose_opening(gid, false);
    elsif g.phase = 'double' then
      perform public.answer_double(gid, false);
    else
      roll := public.roll_dice(gid);
      perform public.play_move(gid, public.bg_any_play(case when g.turn = 1 then g.board else public.bg_flip(g.board) end, roll));
    end if;
    update public.games set missed[case when side = 1 then 1 else 2 end] = misses where id = gid;
  end if;
  perform set_config('request.jwt.claims', mine, true);
  return true;
end $$;

-- ---------- Chat ----------
create table if not exists public.messages (
  id bigint generated always as identity primary key,
  game_id uuid not null references public.games (id) on delete cascade,
  player_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 200),
  created_at timestamptz not null default now()
);
create index if not exists messages_game_idx on public.messages (game_id, id);
alter table public.messages enable row level security;
drop policy if exists "players read messages" on public.messages;
create policy "players read messages" on public.messages for select to authenticated using (game_id in (select id from public.games));
revoke all on public.messages from anon, authenticated;
grant select on public.messages to authenticated;

create or replace function public.send_message(gid uuid, message text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.bg_me();
begin
  if not exists (select 1 from public.games where id = gid and me in (white, black)) then raise exception 'not_found'; end if;
  if (select count(*) from public.messages where game_id = gid) >= 500 then raise exception 'too_many_messages'; end if;
  insert into public.messages (game_id, player_id, body) values (gid, me, left(trim(message), 200));
end $$;

-- ---------- Seasons and records ----------
alter table public.groups
  add column if not exists seasons boolean not null default false,     -- scores start again every month
  add column if not exists time_zone text not null default 'America/Chicago';

create or replace function public.set_seasons(grp uuid, monthly boolean, zone text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.bg_own(grp);
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = zone) then zone := 'America/Chicago'; end if;
  update public.groups set seasons = monthly, time_zone = zone where id = grp;
end $$;

drop view if exists public.leaderboard;
create view public.leaderboard with (security_invoker = on) as
select gr.id as group_id, p.id, p.name,
  count(g.id) filter (where g.winner = p.id)::int as wins,
  count(g.id) filter (where g.winner <> p.id)::int as losses,
  count(g.id) filter (where g.winner = p.id and g.points >= 2 * g.cube)::int as gammons,
  coalesce(sum(g.points) filter (where g.winner = p.id), 0)::int as points
from public.groups gr
join public.group_members m on m.group_id = gr.id
join public.profiles p on p.id = m.player_id
left join public.games g on g.group_id = gr.id and g.status = 'finished' and g.winner is not null
  and g.updated_at > gr.score_from and p.id in (g.white, g.black)
  and (not gr.seasons or g.updated_at >= date_trunc('month', now() at time zone gr.time_zone) at time zone gr.time_zone)
group by gr.id, p.id, p.name;

-- Each player against each other player, since the group's last reset.
create or replace view public.head_to_head with (security_invoker = on) as
select g.group_id, x.me, x.them,
  count(*) filter (where g.winner = x.me)::int as wins,
  count(*) filter (where g.winner = x.them)::int as losses,
  coalesce(sum(g.points) filter (where g.winner = x.me), 0)::int as points_for,
  coalesce(sum(g.points) filter (where g.winner = x.them), 0)::int as points_against
from public.games g join public.groups gr on gr.id = g.group_id
cross join lateral (values (g.white, g.black), (g.black, g.white)) x (me, them)
where g.status = 'finished' and g.winner is not null and g.updated_at > gr.score_from
group by g.group_id, x.me, x.them;

-- The champion of each past month, for groups that play seasons.
create or replace view public.champions with (security_invoker = on) as
select distinct on (group_id, month) group_id, month, winner, points
from (
  select g.group_id, to_char(g.updated_at at time zone gr.time_zone, 'YYYY-MM') as month, g.winner,
    sum(g.points)::int as points, count(*) as wins
  from public.games g join public.groups gr on gr.id = g.group_id
  where gr.seasons and g.status = 'finished' and g.winner is not null and g.updated_at > gr.score_from
    and g.updated_at < date_trunc('month', now() at time zone gr.time_zone) at time zone gr.time_zone
  group by 1, 2, 3
) t
order by group_id, month, points desc, wins desc, winner;
revoke all on public.leaderboard, public.head_to_head, public.champions from anon, authenticated;
grant select on public.leaderboard, public.head_to_head, public.champions to authenticated;

-- ---------- Notifications ----------
create table if not exists public.push_subscriptions (
  endpoint text primary key check (endpoint like 'https://%' and char_length(endpoint) < 1000),
  player_id uuid not null references public.profiles (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  lang text not null default 'en'
);
create index if not exists push_player_idx on public.push_subscriptions (player_id);
create table if not exists public.notices (
  id bigint generated always as identity primary key,
  player_id uuid not null references public.profiles (id) on delete cascade,
  game_id uuid not null references public.games (id) on delete cascade,
  kind text not null,
  created_at timestamptz not null default now()
);
-- One row: the keys that sign notifications (the notify function makes them) and that function's address.
create table if not exists public.push_config (
  id boolean primary key default true check (id),
  public_key text,
  private_key jsonb,
  function_url text
);
insert into public.push_config default values on conflict do nothing;
alter table public.push_subscriptions enable row level security;
alter table public.notices enable row level security;
alter table public.push_config enable row level security;
revoke all on public.push_subscriptions, public.notices, public.push_config from anon, authenticated;
grant select, update on public.push_config to service_role;
grant select, delete on public.push_subscriptions to service_role;

create or replace function public.push_key() returns text
language sql stable security definer set search_path = '' as $$ select public_key from public.push_config $$;
create or replace function public.save_push(address text, key text, secret text, language text) returns void
language sql security definer set search_path = '' as $$
  insert into public.push_subscriptions (endpoint, player_id, p256dh, auth, lang)
  values (address, public.bg_me(), key, secret, case when language = 'es' then 'es' else 'en' end)
  on conflict (endpoint) do update set player_id = excluded.player_id, p256dh = excluded.p256dh, auth = excluded.auth, lang = excluded.lang
$$;
create or replace function public.drop_push(address text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where endpoint = address and player_id = public.bg_me()
$$;

create or replace function public.bg_notify(who uuid, gid uuid, what text) returns void
language plpgsql security definer set search_path = '' as $$
declare url text;
begin
  if not exists (select 1 from public.push_subscriptions where player_id = who) then return; end if;
  insert into public.notices (player_id, game_id, kind) values (who, gid, what);
  select function_url into url from public.push_config;
  if url is not null then execute 'select net.http_post(url := $1, body := ''{}''::jsonb, timeout_milliseconds := 30000)' using url; end if;
exception when others then null; -- a notification must never stop a move
end $$;

create or replace function public.bg_game_notices() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  other uuid := case when me = new.white then new.black else new.white end;
  side int := public.bg_side(new);
begin
  if tg_op = 'INSERT' then
    if new.invited is not null then perform public.bg_notify(new.invited, new.id, 'rematch'); end if;
    if new.status = 'active' then perform public.bg_notify(other, new.id, 'next'); end if;
  elsif old.status = 'waiting' and new.status = 'active' then
    perform public.bg_notify(new.created_by, new.id, 'joined');
  elsif old.status = 'active' and new.status = 'finished' then
    perform public.bg_notify(other, new.id, 'over');
  elsif side <> 0 and side is distinct from public.bg_side(old) then
    perform public.bg_notify(case when side = 1 then new.white else new.black end, new.id, case when new.phase = 'double' then 'double' else 'turn' end);
  end if;
  return null;
end $$;
drop trigger if exists bg_game_notices on public.games;
create trigger bg_game_notices after insert or update on public.games for each row execute function public.bg_game_notices();

create or replace function public.bg_message_notice() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.bg_notify((select case when new.player_id = white then black else white end from public.games where id = new.game_id), new.game_id, 'chat');
  return null;
end $$;
drop trigger if exists bg_message_notice on public.messages;
create trigger bg_message_notice after insert on public.messages for each row execute function public.bg_message_notice();

-- What the notify function should send now. Turns that were already played are skipped.
create or replace function public.claim_notices() returns table (kind text, game_id uuid, who text, endpoint text, p256dh text, auth text, lang text)
language sql security definer set search_path = '' as $$
  with taken as (delete from public.notices where created_at < now() - interval '8 seconds' returning *),
  latest as (select distinct on (player_id, game_id) * from taken order by player_id, game_id, id desc)
  select n.kind, n.game_id, p.name, s.endpoint, s.p256dh, s.auth, s.lang
  from latest n
  join public.games g on g.id = n.game_id
  join public.push_subscriptions s on s.player_id = n.player_id
  left join public.profiles p on p.id = case when n.player_id = coalesce(g.white, g.invited) then coalesce(g.black, g.created_by) else coalesce(g.white, g.created_by) end
  where n.kind not in ('turn', 'double') or n.player_id = case public.bg_side(g) when 1 then g.white when -1 then g.black end
$$;

-- ---------- Permissions and live updates ----------
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'bg\_%' or p.proname in
      ('create_game', 'rematch', 'next_game', 'offer_double', 'answer_double', 'server_now', 'time_up', 'send_message',
       'set_seasons', 'push_key', 'save_push', 'drop_push', 'claim_notices'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname = 'claim_notices' then execute format('grant execute on function %s to service_role', f.sig);
    elsif f.proname not like 'bg\_%' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages') then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;
