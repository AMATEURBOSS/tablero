// Runs supabase/schema.sql in a small in-memory Postgres and plays real games through it.
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, expect, test } from 'vitest'
import { START, applyStep, diceLeft, diceToPlay, flip, legalSteps, maxDice, offCount, rollDice, seenBy, winPoints, type Board, type Step } from '../src/engine'

const db = new PGlite()
const A = '00000000-0000-0000-0000-00000000000a'
const B = '00000000-0000-0000-0000-00000000000b'
const C = '00000000-0000-0000-0000-00000000000c'
const sql = ['schema', 'extras'].map(f => readFileSync(new URL(`../supabase/${f}.sql`, import.meta.url), 'utf8')).join('\n')

const as = async (id: string | null, q: string, p: unknown[] = []) => {
  await db.exec(`reset role; select set_config('request.jwt.claims', '${id ? JSON.stringify({ sub: id }) : ''}', false); set role ${id ? 'authenticated' : 'anon'}`)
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
    create role anon; create role authenticated; create role service_role;
    create schema auth; grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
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
  const versus = async () => (await as(D, 'select wins from public.head_to_head where group_id = $1 and me = $2', [grp, D])).map(r => r.wins)
  expect(await versus()).toEqual([1])
  await as(D, 'select public.reset_scores($1)', [grp])
  expect(await versus()).toEqual([])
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

/** Two players in a running game, past the opening. */
const start = async (options: string) => {
  const [{ create_game: id }] = await as(A, `select public.create_game(null, ${options})`)
  await as(B, 'select public.join_game($1)', [id])
  return id
}
const turnOf = async (id: string) => {
  const g = await game(id)
  return g.turn === 1 ? { g, me: g.white, other: g.black } : { g, me: g.black, other: g.white }
}
const playTurn = async (id: string) => {
  const { me } = await turnOf(id)
  await as(me, 'select public.roll_dice($1)', [id])
  const { g } = await turnOf(id)
  await as(me, 'select public.play_move($1, $2)', [id, JSON.stringify(randomPlay(seenBy(g.board, g.turn), g.dice).steps)])
}

test('doubling cube', async () => {
  const off = await start('1, false')
  await playTurn(off)
  await expect(as((await turnOf(off)).me, 'select public.offer_double($1)', [off])).rejects.toThrow('not_your_turn')

  const id = await start('1, true')
  await expect(as((await turnOf(id)).me, 'select public.offer_double($1)', [id])).rejects.toThrow('not_your_turn') // already rolled
  await playTurn(id)
  let { me, other } = await turnOf(id)
  await expect(as(other, 'select public.offer_double($1)', [id])).rejects.toThrow('not_your_turn')
  await as(me, 'select public.offer_double($1)', [id])
  await expect(as(me, 'select public.answer_double($1, true)', [id])).rejects.toThrow('not_your_turn')
  await as(me, 'select public.roll_dice($1)', [id])
  expect((await game(id)).dice).toBeNull() // no rolling while waiting for the answer
  await as(other, 'select public.answer_double($1, true)', [id])
  expect(await game(id)).toMatchObject({ phase: 'play', cube: 2, cube_owner: -(await game(id)).turn })
  await expect(as(me, 'select public.offer_double($1)', [id])).rejects.toThrow('not_your_turn') // the other player has the cube now
  await playTurn(id)
  ;({ me, other } = await turnOf(id))
  await as(me, 'select public.offer_double($1)', [id])
  await as(other, 'select public.answer_double($1, false)', [id])
  expect(await game(id)).toMatchObject({ status: 'finished', winner: me, points: 2, cube: 2 })
})

test('the cube goes back and forth up to 64, or is open to both with the house rule', async () => {
  const id = await start('1, true')
  await playTurn(id)
  const doubles = async (gid: string) => { const { me, other } = await turnOf(gid); await as(me, 'select public.offer_double($1)', [gid]); await as(other, 'select public.answer_double($1, true)', [gid]) }
  for (const value of [2, 4, 8, 16, 32, 64]) {
    await doubles(id)
    expect((await game(id)).cube).toBe(value)
    const before = await turnOf(id)
    await expect(as(before.me, 'select public.offer_double($1)', [id])).rejects.toThrow('not_your_turn')
    await playTurn(id) // whoever offered still plays the turn
    expect((await game(id)).turn).toBe(-before.g.turn)
    if ((await game(id)).status !== 'active') return
  }
  await expect(as((await turnOf(id)).me, 'select public.offer_double($1)', [id])).rejects.toThrow('not_your_turn')

  const house = await start('3, true, null, true')
  await playTurn(house)
  await doubles(house)
  await doubles(house) // the same player again
  expect(await game(house)).toMatchObject({ cube: 4, cube_owner: 0 })
  await as(A, 'select public.resign_game($1)', [house])
  if (Math.max(...(await game(house)).score) >= 3) {
    const [{ rematch: r }] = await as(A, 'select public.rematch($1)', [house])
    expect(await game(r)).toMatchObject({ cube_free: true })
    await as(A, 'select public.cancel_game($1)', [r])
  }
})

test('matches carry the score, and the Crawford game has no doubling', async () => {
  let id = await start('3, true')
  await as((await game(id)).black, 'select public.resign_game($1)', [id]) // White 1-0
  expect(await game(id)).toMatchObject({ score: [1, 0], points: 1 })
  const next = async () => {
    const [{ next_game: n }] = await as(A, 'select public.next_game($1)', [id])
    expect((await as(B, 'select public.next_game($1)', [id]))[0].next_game).toBe(n)
    id = n
  }
  await next()
  expect(await game(id)).toMatchObject({ phase: 'opening', score: [1, 0], match_to: 3, crawford: false })
  await as((await game(id)).black, 'select public.resign_game($1)', [id])
  await next()
  expect(await game(id)).toMatchObject({ score: [2, 0], crawford: true })
  await as((await game(id)).white, 'select public.resign_game($1)', [id])
  await next()
  expect(await game(id)).toMatchObject({ score: [2, 1], crawford: false })
  await as((await game(id)).black, 'select public.resign_game($1)', [id])
  expect(await game(id)).toMatchObject({ score: [3, 1] })
  await expect(as(A, 'select public.next_game($1)', [id])).rejects.toThrow('not_found')
  const [{ rematch: again }] = await as(A, 'select public.rematch($1)', [id])
  expect(await game(again)).toMatchObject({ match_to: 3, cube_on: true, score: [0, 0] })
  await as(A, 'select public.cancel_game($1)', [again])
})

test('turn timer', async () => {
  const late = (id: string) => db.query(`update public.games set turn_started = now() - interval '40 seconds' where id = $1`, [id])
  await expect(as(A, 'select public.create_game(null, 1, false, 1)')).rejects.toThrow('bad_options')
  const free = await start('1, false')
  await late(free)
  expect((await as(A, 'select public.time_up($1) t', [free]))[0].t).toBe(false) // no timer in this game
  // An opening nobody rolled, then a choice nobody made.
  const [{ create_game: slow }] = await as(A, 'select public.create_game(null, 1, false, 30)')
  await as(B, 'select public.join_game($1, true)', [slow])
  for (let i = 0; i < 40 && (await game(slow)).phase !== 'play'; i++) { await late(slow); expect((await as(B, 'select public.time_up($1) t', [slow]))[0].t).toBe(true) }
  expect((await game(slow)).phase).toBe('play')

  const id = await start('1, true, 30')
  const { g, me, other } = await turnOf(id)
  expect((await as(other, 'select public.time_up($1) t', [id]))[0].t).toBe(false) // not yet
  await expect(as(C, 'select public.time_up($1)', [id])).rejects.toThrow('not_found')
  await late(id)
  expect((await as(other, 'select public.time_up($1) t', [id]))[0].t).toBe(true)
  let now = await game(id)
  expect([now.turn, now.move_count, now.missed[g.turn === 1 ? 0 : 1]]).toEqual([-g.turn, 1, 1])
  expect((await as(other, 'select public.time_up($1) t', [id]))[0].t).toBe(false) // the clock started again
  await playTurn(id) // the other player is on time
  await late(id); await as(other, 'select public.time_up($1)', [id])
  await playTurn(id)
  await late(id); await as(other, 'select public.time_up($1)', [id])
  now = await game(id)
  expect(now).toMatchObject({ status: 'finished', winner: other })
  expect(me).not.toBe(other)
  // Playing in time clears the count, and an unanswered double is declined.
  const d = await start('1, true, 30')
  await late(d); await as(A, 'select public.time_up($1)', [d])
  await playTurn(d); await playTurn(d)
  expect((await game(d)).missed).toEqual([0, 0])
  const t = await turnOf(d)
  await as(t.me, 'select public.offer_double($1)', [d])
  await late(d); await as(t.me, 'select public.time_up($1)', [d])
  expect(await game(d)).toMatchObject({ status: 'finished', winner: t.me, points: 1 })
})

test('automatic plays are always legal', async () => {
  let b = START
  for (let i = 0; i < 600; i++) {
    const dice = rollDice()
    const [{ s }] = (await db.query<any>('select public.bg_any_play($1, $2) s', [b, dice])).rows
    const next = (await db.query<any>('select board from public.bg_play($1, $2, $3)', [b, dice, JSON.stringify(s)])).rows[0].board
    b = offCount(next) === 15 ? START : flip(next)
  }
}, 60000)

test('chat stays between the group, and only players write', async () => {
  const id = await start('1, false')
  await as(A, `select public.send_message($1, '  hola  ')`, [id])
  await expect(as(C, `select public.send_message($1, 'x')`, [id])).rejects.toThrow('not_found')
  await expect(as(A, `select public.send_message($1, '  ')`, [id])).rejects.toThrow()
  expect(await as(B, 'select body from public.messages where game_id = $1', [id])).toEqual([{ body: 'hola' }])
  const F = '00000000-0000-0000-0000-00000000000f'
  await db.exec(`insert into auth.users values ('${F}', 'f@x.com', '{}')`)
  for (const t of ['messages', 'head_to_head', 'champions']) expect([t, await as(F, `select * from public.${t}`)]).toEqual([t, []])
})

test('records and seasons', async () => {
  const [{ group_id: grp }] = (await db.query<any>(`select group_id from public.group_members where player_id = '${C}'`)).rows
  const [r] = await as(A, `select * from public.head_to_head where me = '${A}' and them = '${B}' and group_id = '${grp}'`)
  const [o] = await as(A, `select * from public.head_to_head where me = '${B}' and them = '${A}' and group_id = '${grp}'`)
  expect([r.wins, r.losses, r.points_for, r.points_against]).toEqual([o.losses, o.wins, o.points_against, o.points_for])
  expect(r.wins + r.losses).toBeGreaterThan(5)
  await expect(as(A, `select public.set_seasons('${grp}', true, 'UTC')`)).rejects.toThrow('not_owner')
  const total = async () => (await as(A, `select sum(points)::int n from public.leaderboard where group_id = '${grp}'`))[0].n
  const all = await total()
  await db.query(`update public.games set updated_at = updated_at - interval '40 days' where group_id = $1 and winner = $2`, [grp, A])
  await as(C, `select public.set_seasons('${grp}', true, 'America/Mexico_City')`)
  expect(await total()).toBeLessThan(all)
  expect(await as(B, 'select winner from public.champions where group_id = $1', [grp])).toEqual([{ winner: A }])
  await as(C, `select public.set_seasons('${grp}', false, 'nowhere')`)
  expect(await total()).toBe(all)
})

test('notifications: only for people who asked, and only while they still matter', async () => {
  const claim = async () => {
    await db.exec(`update public.notices set created_at = now() - interval '1 minute'; set role service_role`)
    try { return (await db.query<any>('select kind, endpoint, who from public.claim_notices()')).rows } finally { await db.exec('reset role') }
  }
  const silent = await start('1, false')
  await playTurn(silent)
  expect(await claim()).toEqual([])
  await expect(as(A, 'select * from public.claim_notices()')).rejects.toThrow()
  for (const t of ['push_subscriptions', 'notices', 'push_config']) await expect(as(A, `select * from public.${t}`)).rejects.toThrow()
  await expect(as(A, `select public.save_push('http://bad', 'k', 's', 'en')`)).rejects.toThrow()
  await as(A, `select public.save_push('https://push/a', 'k', 's', 'es')`)
  const id = await start('1, true')
  expect((await claim())[0]).toMatchObject({ kind: expect.stringMatching('joined|turn'), endpoint: 'https://push/a', who: 'beto' })
  while ((await turnOf(id)).me !== A) await playTurn(id)
  await claim()
  await playTurn(id) // Ana plays, then Beto: now it's Ana's turn
  await playTurn(id)
  expect(await claim()).toEqual([{ kind: 'turn', endpoint: 'https://push/a', who: 'beto' }])
  await playTurn(id); await playTurn(id); await playTurn(id) // she already played: nothing to say
  expect(await claim()).toEqual([])
  await as(B, 'select public.offer_double($1)', [id])
  expect((await claim())[0].kind).toBe('double')
  await as(A, 'select public.answer_double($1, true)', [id])
  await as(B, `select public.send_message($1, 'suerte')`, [id])
  expect((await claim())[0].kind).toBe('chat')
  await as(B, 'select public.resign_game($1)', [id])
  expect((await claim())[0].kind).toBe('over')
  await as(A, `select public.drop_push('https://push/a')`)
  await as(B, 'select public.rematch($1)', [id])
  expect(await claim()).toEqual([])
})
