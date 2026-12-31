// Runs supabase/schema.sql in a small in-memory Postgres and plays real games through it.
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, expect, test } from 'vitest'
import { START, applyStep, diceLeft, diceToPlay, flip, legalSteps, maxDice, offCount, rollDice, seenBy, winPoints, type Board, type Step } from '../src/engine'

const db = new PGlite()
const A = '00000000-0000-0000-0000-00000000000a'
const B = '00000000-0000-0000-0000-00000000000b'
const C = '00000000-0000-0000-0000-00000000000c'
const sql = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8')

const as = async (id: string | null, q: string, p: unknown[] = []) => {
  await db.exec(`reset role; select set_config('test.uid', '${id ?? ''}', false); set role ${id ? 'authenticated' : 'anon'}`)
  try {
    return (await db.query<any>(q, p)).rows
  } finally {
    await db.exec('reset role')
  }
}
const game = async (id: string) => (await db.query<any>('select * from public.games where id = $1', [id])).rows[0]
const randomPlay = (b: Board, dice: number[]) => {
  const steps: Step[] = []
  for (let l; (l = legalSteps(b, diceLeft(dice, steps))).length; ) {
    const s = l[Math.floor(Math.random() * l.length)]
    steps.push(s)
    b = applyStep(b, s)
  }
  return { b, steps }
}

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create publication supabase_realtime;
    insert into auth.users values ('${C}', 'early@x.com', null);`)
  await db.exec(sql)
  await db.exec(sql) // safe to run twice
  await db.exec(`insert into auth.users values ('${A}', 'a@x.com', '{"name":"Ana"}'), ('${B}', 'beto@x.com', '{}')`)
  const [{ invite_code: code }] = await as(C, 'select * from public.groups') // made for the player who was already there
  await as(A, 'select public.join_group($1)', [code])
  await as(B, 'select public.join_group($1)', [code])
})

test('new accounts get a profile', async () => {
  expect((await as(A, 'select name from public.profiles order by name')).map(r => r.name)).toEqual(['Ana', 'beto', 'early'])
})

test('strangers and direct writes are refused', async () => {
  await expect(as(null, 'select * from public.games')).rejects.toThrow()
  await expect(as(null, 'select public.create_game()')).rejects.toThrow()
  const [{ create_game: id }] = await as(A, 'select public.create_game()')
  await expect(as(A, `update public.games set winner = '${A}' where id = '${id}'`)).rejects.toThrow()
  await expect(as(A, `insert into public.games (created_by) values ('${A}')`)).rejects.toThrow()
  await expect(as(A, 'select public.bg_die()')).rejects.toThrow()
  await as(A, `update public.profiles set name = 'hacked' where id = '${B}'`)
  expect(await as(A, `select name from public.profiles where id = '${B}'`)).toEqual([{ name: 'beto' }])
  await expect(as(A, 'select public.join_game($1)', [id])).rejects.toThrow('cannot_join')
  await as(A, 'select public.cancel_game($1)', [id])
  expect(await game(id)).toBeUndefined()
})

test('several games at once, played to the end, with correct scores', async () => {
  const ids: string[] = []
  for (let i = 0; i < 6; i++) {
    const [{ create_game: id }] = await as([A, B, C][i % 3], 'select public.create_game()')
    await as([B, C, A][i % 3], 'select public.join_game($1)', [id])
    ids.push(id)
  }
  const score: Record<string, number> = {}
  const live = new Set(ids)
  while (live.size)
    for (const id of live) {
      const g = await game(id)
      const me = g.turn === 1 ? g.white : g.black
      const other = g.turn === 1 ? g.black : g.white
      await expect(as(other, 'select public.roll_dice($1)', [id])).rejects.toThrow('not_your_turn')
      const [{ roll_dice: dice }] = await as(me, 'select public.roll_dice($1)', [id])
      expect((await as(me, 'select public.roll_dice($1)', [id]))[0].roll_dice).toEqual(dice) // no rerolling
      const { b, steps } = randomPlay(seenBy(g.board, g.turn), dice)
      await as(me, 'select public.play_move($1, $2)', [id, JSON.stringify(steps)])
      const after = await game(id)
      expect(after.board).toEqual(seenBy(b, g.turn))
      if (offCount(b) === 15) {
        expect([after.status, after.winner, after.points]).toEqual(['finished', me, winPoints(b)])
        score[me] = (score[me] ?? 0) + after.points
        live.delete(id)
      } else expect([after.turn, after.dice]).toEqual([-g.turn, null])
    }
  for (const r of await as(A, 'select * from public.leaderboard')) {
    expect(r.points).toBe(score[r.id] ?? 0)
    expect(r.wins + r.losses).toBe(4)
  }
  // Rematch: first asks, second joins.
  const g = await game(ids[0])
  const [{ rematch: r1 }] = await as(g.white, 'select public.rematch($1)', [ids[0]])
  const [{ rematch: r2 }] = await as(g.black, 'select public.rematch($1)', [ids[0]])
  expect(r1).toBe(r2)
  expect((await game(r1)).status).toBe('active')
  await as(g.white, 'select public.resign_game($1)', [r1])
  expect(await game(r1)).toMatchObject({ status: 'finished', winner: (await game(r1)).white === g.white ? (await game(r1)).black : (await game(r1)).white, points: 1 })
}, 180000)

test('opening roll: one die each, ties again, then the winner chooses', async () => {
  const seen = { tie: 0, kept: 0, again: 0 }
  for (let i = 0; i < 60; i++) {
    const [{ create_game: id }] = await as(A, 'select public.create_game()')
    await as(B, 'select public.join_game($1, true)', [id])
    let g = await game(id)
    expect([g.phase, g.dice, g.opening]).toEqual(['opening', null, [0, 0]])
    await expect(as(C, 'select public.roll_dice($1)', [id])).rejects.toThrow('not_your_turn')
    while (g.phase === 'opening') {
      const [x, y] = Math.random() < 0.5 ? [g.white, g.black] : [g.black, g.white]
      const [{ roll_dice: one }] = await as(x, 'select public.roll_dice($1)', [id])
      expect(one.filter((n: number) => n > 0)).toHaveLength(1)
      expect((await as(x, 'select public.roll_dice($1)', [id]))[0].roll_dice).toEqual(one) // no rerolling
      await expect(as(x, 'select public.play_move($1, $2)', [id, '[]'])).rejects.toThrow('not_your_turn')
      await expect(as(x, 'select public.choose_opening($1, true)', [id])).rejects.toThrow('not_your_turn')
      await as(y, 'select public.roll_dice($1)', [id])
      g = await game(id)
      if (g.phase === 'opening') { seen.tie++; expect(g.opening[0]).toBe(g.opening[1]) }
    }
    expect(g.phase).toBe('choice')
    expect(g.turn).toBe(g.opening[0] > g.opening[1] ? 1 : -1)
    const [first, second] = g.turn === 1 ? [g.white, g.black] : [g.black, g.white]
    await expect(as(second, 'select public.choose_opening($1, true)', [id])).rejects.toThrow('not_your_turn')
    const again = i % 2 === 0
    await as(first, 'select public.choose_opening($1, $2)', [id, again])
    await expect(as(first, 'select public.choose_opening($1, true)', [id])).rejects.toThrow('not_your_turn')
    const after = await game(id)
    expect(after.phase).toBe('play')
    if (again) seen.again++
    else { seen.kept++; expect(after.dice).toEqual(g.opening) }
    await as(first, 'select public.play_move($1, $2)', [id, JSON.stringify(randomPlay(seenBy(after.board, after.turn), after.dice).steps)])
    expect((await game(id)).turn).toBe(-g.turn)
  }
  expect(Math.min(...Object.values(seen))).toBeGreaterThan(0)
}, 60000)

test('groups: private, joined by link, run by their owner', async () => {
  const D = '00000000-0000-0000-0000-00000000000d', E = '00000000-0000-0000-0000-00000000000e'
  await db.exec(`insert into auth.users values ('${D}', 'dora@x.com', '{}'), ('${E}', 'eva@x.com', '{}')`)
  const names = async (id: string) => (await as(id, 'select name from public.profiles order by name')).map(r => r.name)
  const rows = async (id: string, t: string) => (await as(id, `select * from public.${t}`)).length
  // A newcomer sees nobody and nothing.
  expect(await names(D)).toEqual(['dora'])
  for (const t of ['games', 'moves', 'groups', 'group_members', 'leaderboard']) expect([t, await rows(D, t)]).toEqual([t, 0])
  expect(await names(A)).not.toContain('dora')

  const [{ create_group: grp }] = await as(D, `select public.create_group('Work')`)
  const invite = async () => (await as(D, 'select invite_code from public.groups where id = $1', [grp]))[0].invite_code
  const code = await invite()
  expect((await as(E, 'select public.group_invite($1) i', [code]))[0].i).toMatchObject({ name: 'Work', owner: 'dora', member: false })
  await expect(as(E, `select public.join_group('nope')`)).rejects.toThrow('not_found')
  await expect(as(E, 'select public.create_game($1)', [grp])).rejects.toThrow('not_found')
  await as(E, 'select public.join_group($1)', [code])
  await as(A, 'select public.join_group($1)', [code]) // Ana is now in both groups
  expect(await names(E)).toEqual(['Ana', 'dora', 'eva'])
  expect(await names(A)).toEqual(['Ana', 'beto', 'dora', 'early', 'eva'])
  expect(await names(B)).toEqual(['Ana', 'beto', 'early']) // Beto doesn't learn about Ana's other group

  // Games and scores stay in their group.
  const [{ create_game: id }] = await as(D, 'select public.create_game($1)', [grp])
  await as(E, 'select public.join_game($1, true)', [id])
  await as(E, 'select public.resign_game($1)', [id])
  const score = async (who: string, viewer: string) => (await as(viewer, 'select points from public.leaderboard where group_id = $1 and id = $2', [grp, who]))[0]?.points
  expect([await score(D, A), await score(D, B)]).toEqual([1, undefined])
  expect(await as(B, 'select id from public.games where id = $1', [id])).toEqual([])

  // Only the owner manages the group.
  for (const q of [`reset_scores('${grp}')`, `new_invite_link('${grp}')`, `rename_group('${grp}', 'x')`, `remove_member('${grp}', '${D}')`])
    await expect(as(E, `select public.${q}`)).rejects.toThrow('not_owner')
  await expect(as(D, `update public.groups set owner = '${D}'`)).rejects.toThrow()
  await expect(as(E, `insert into public.group_members values ('${grp}', '${E}')`)).rejects.toThrow()
  await expect(as(D, `select public.bg_own('${grp}')`)).rejects.toThrow()
  await as(D, 'select public.reset_scores($1)', [grp])
  expect(await score(D, A)).toBe(0)
  expect((await game(id)).winner).toBe(D) // the game itself is kept

  // Removing someone also retires the old link.
  await as(D, 'select public.remove_member($1, $2)', [grp, A])
  await expect(as(A, 'select public.join_group($1)', [code])).rejects.toThrow('not_found')
  expect(await names(A)).toEqual(['Ana', 'beto', 'early'])
  expect(await as(A, 'select id from public.games where id = $1', [id])).toEqual([])

  // A game link lets a newcomer in, and brings them into the group.
  const [{ create_game: id2 }] = await as(D, 'select public.create_game($1)', [grp])
  expect((await as(B, 'select public.game_invite($1) i', [id2]))[0].i).toEqual({ host: 'dora', group: 'Work' })
  await as(B, 'select public.join_game($1, true)', [id2])
  expect(await names(B)).toContain('eva')

  // The owner leaves: the group goes on. The last one leaves: it is gone.
  await as(D, 'select public.leave_group($1)', [grp])
  expect((await db.query<any>('select owner from public.groups where id = $1', [grp])).rows[0].owner).toBe(E)
  await as(E, 'select public.leave_group($1)', [grp])
  await as(B, 'select public.leave_group($1)', [grp])
  expect((await db.query('select 1 from public.groups where id = $1', [grp])).rows).toEqual([])
}, 60000)

test('server and app agree on what is legal, over thousands of random turns', async () => {
  const flags = { short: 0, bad: 0, max: 0 }
  let b = START
  for (let i = 0; i < 4000; i++) {
    const dice = rollDice()
    const all = diceToPlay(dice)
    const { b: next, steps } = randomPlay(b, dice)
    const call = (s: Step[]) => db.query<any>('select board from public.bg_play($1, $2, $3)', [b, dice, JSON.stringify(s)])
    expect((await call(steps)).rows[0].board).toEqual(next)
    if (steps.length < all.length) {
      flags.max++
      expect((await db.query<any>('select public.bg_max_dice($1, $2) m', [b, all])).rows[0].m).toBe(maxDice(b, all))
    }
    if (steps.length) {
      flags.short++
      await expect(call(steps.slice(0, -1))).rejects.toThrow('must_use')
    }
    // A random step must be accepted by the server only when the app would allow it.
    const s = { from: 1 + Math.floor(Math.random() * 25), die: dice[0] }
    const ok = legalSteps(b, all).some(l => l.from === s.from && l.die === s.die) && maxDice(b, all) === 1
    const got = await call([s]).then(() => true, () => false)
    expect(got).toBe(ok)
    if (!ok) flags.bad++
    b = offCount(next) === 15 ? START : flip(next)
  }
  expect(Math.min(...Object.values(flags))).toBeGreaterThan(50)
}, 180000)

test('idle games close with no score', async () => {
  const [{ create_game: id }] = await as(A, 'select public.create_game()')
  await as(B, 'select public.join_game($1)', [id])
  await db.query(`update public.games set updated_at = now() - interval '8 days' where id = $1`, [id])
  await as(C, 'select public.close_idle_games()')
  expect(await game(id)).toMatchObject({ status: 'expired', winner: null })
})
