import { expect, test } from 'vitest'
import { allPlays, choosePlay, wouldDouble, wouldTake, type Level } from '../src/computer'
import { START, applyStep, diceLeft, flip, legalSteps, offCount, rollDice } from '../src/engine'
import { answer, canDouble, choose, giveUp, matchOver, newMatch, nextGame, offer, playSteps, roll, timeUp, type Local, type LocalOptions } from '../src/flow'

const options: LocalOptions = { matchTo: 1, cube: true, seconds: null, computer: null }

const versus = (a: Level, b: Level, games: number) => {
  let wins = 0
  for (let i = 0; i < games; i++) {
    let board = START
    for (let turn = i % 2; ; turn++) {
      for (const s of choosePlay(board, rollDice(), turn % 2 ? b : a)) board = applyStep(board, s)
      if (offCount(board) === 15) { if (turn % 2 === 0) wins++; break }
      board = flip(board)
    }
  }
  return wins / games
}
test('the computer only makes legal, complete plays', () => {
  let b = START
  for (let i = 0; i < 400; i++) {
    const dice = rollDice()
    for (const p of allPlays(b, dice)) expect(legalSteps(p.board, diceLeft(dice, p.steps))).toEqual([])
    const steps = choosePlay(b, dice, i % 2 ? 'normal' : 'easy')
    steps.forEach((s, k) => { expect(legalSteps(b, diceLeft(dice, steps.slice(0, k)))).toContainEqual(s); b = applyStep(b, s) })
    b = offCount(b) === 15 ? START : flip(b)
  }
}, 60000)
test('levels really differ', () => {
  const normal = versus('normal', 'easy', 150)
  const hard = versus('hard', 'normal', 60)
  expect(normal).toBeGreaterThan(0.5)
  expect(hard).toBeGreaterThan(0.33)
}, 300000)
test('it takes and drops doubles sensibly', () => {
  expect(wouldTake(START)).toBe(true)
  expect(wouldDouble(START)).toBe(false)
  // Four checkers left against fifteen that haven't come home.
  const winning = Array(26).fill(0); winning[1] = 3; winning[2] = 1; winning[3] = -15
  expect(wouldTake(flip(winning))).toBe(false)
})

const opened = (g: Local) => { while (g.phase === 'opening') g = roll(g); return choose(g, false) }
const turn = (g: Local) => { const r = g.dice ? g : roll(g); return playSteps(r, choosePlay(r.turn === 1 ? r.board : flip(r.board), r.dice!, 'normal')) }
test('a whole match on one device', () => {
  let g = newMatch({ ...options, matchTo: 5 })
  for (let games = 0; games < 30; games++) {
    g = opened(g)
    while (!g.winner) g = turn(g)
    if (matchOver(g)) break
    const s = g.score
    g = nextGame(g)
    expect([g.score, g.phase]).toEqual([s, 'opening'])
  }
  expect(Math.max(...g.score)).toBeGreaterThanOrEqual(5)
  expect(nextGame(g).score).toEqual([0, 0])
})
test('doubling on one device', () => {
  let g = opened(newMatch(options))
  expect(canDouble(g, true)).toBe(false)
  g = turn(g)
  expect([canDouble(g, true), canDouble(g, false)]).toEqual([true, false])
  g = answer(offer(g), true)
  expect([g.cube, g.cubeOwner, canDouble(g, true)]).toEqual([2, -g.turn, false])
  const free = answer(offer({ ...g, cube: 1, cubeOwner: 0, options: { ...options, cubeFree: true } }), true)
  expect([free.cube, free.cubeOwner, canDouble(free, true)]).toEqual([2, 0, true])
  g = turn(g)
  const by = g.turn
  g = answer(offer(g), false)
  expect([g.winner, g.points, g.score[by === 1 ? 0 : 1]]).toEqual([by, 2, 2])
  expect(giveUp(opened(newMatch(options)), 1)).toMatchObject({ winner: -1, points: 1, gaveUp: true })
})
test('running out of time always moves the game on', () => {
  let g = newMatch(options)
  for (let i = 0; i < 5000 && !g.winner; i++) g = timeUp(g)
  expect(g.winner).not.toBe(0)
})
