/* The course of a match on one device: opening, turns, doubling and score. Online games follow the
   same course on the server (see supabase/). */
import { START, applyStep, isHit, offCount, rollDice, rollDie, seenBy, winPoints, type Opening, type Phase, type Side, type Step } from './engine'
import { choosePlay, type Level } from './computer'
import type { Turn } from './Match'

export type Options = { matchTo: number; cube: boolean; /** House rule: either player may always double. */ cubeFree?: boolean; seconds: number | null }
export type LocalOptions = Options & { computer: Level | null }
export type Local = {
  options: LocalOptions
  board: number[]
  turn: Side
  dice: number[] | null
  phase: Phase
  opening: Opening
  history: Turn[]
  winner: Side | 0
  points: number
  gaveUp: boolean
  score: [number, number]
  cube: number
  cubeOwner: Side | 0
  crawford: boolean
  turnStarted: number
}

const now = () => Date.now()
export const newMatch = (options: LocalOptions): Local => ({
  options, board: START, turn: 1, dice: null, phase: 'opening', opening: [0, 0], history: [], winner: 0, points: 0, gaveUp: false,
  score: [0, 0], cube: 1, cubeOwner: 0, crawford: false, turnStarted: now(),
})
export const matchOver = (g: Local) => g.winner !== 0 && Math.max(...g.score) >= g.options.matchTo
export function nextGame(g: Local): Local {
  if (matchOver(g)) return newMatch(g.options)
  const { matchTo } = g.options
  const before = Math.max(g.score[0] - (g.winner === 1 ? g.points : 0), g.score[1] - (g.winner === -1 ? g.points : 0))
  return { ...newMatch(g.options), score: g.score, crawford: Math.max(...g.score) === matchTo - 1 && before < matchTo - 1 }
}

export function roll(g: Local): Local {
  if (g.phase !== 'opening') return { ...g, dice: rollDice() }
  // One die each, White first. A tie is rolled again.
  let [w, r] = g.opening
  if (w === r) w = r = 0
  if (!w) w = rollDie()
  else r = rollDie()
  const done = r > 0 && w !== r
  return { ...g, opening: [w, r], turnStarted: now(), ...(done ? { phase: 'choice', turn: w > r ? 1 : -1 } : {}) }
}
export const choose = (g: Local, again: boolean): Local => ({ ...g, phase: 'play', dice: again ? rollDice() : g.opening, turnStarted: now() })

const finish = (g: Local, winner: Side, base: number, gaveUp: boolean): Local => {
  const points = base * g.cube
  return { ...g, phase: 'play', dice: null, winner, points, gaveUp, score: [g.score[0] + (winner === 1 ? points : 0), g.score[1] + (winner === -1 ? points : 0)] }
}
export function playSteps(g: Local, steps: Step[]): Local {
  let b = seenBy(g.board, g.turn)
  const done = steps.map(s => { const hit = isHit(b, s); b = applyStep(b, s); return { ...s, hit } })
  const next: Local = {
    ...g, board: seenBy(b, g.turn), dice: null, turnStarted: now(),
    history: [...g.history, { n: g.history.length + 1, side: g.turn, dice: g.dice!, steps: done }],
  }
  return offCount(b) === 15 ? finish(next, g.turn, winPoints(b), false) : { ...next, turn: -g.turn as Side }
}
export const canDouble = (g: Pick<Local, 'phase' | 'dice' | 'crawford' | 'cube' | 'cubeOwner' | 'turn' | 'winner'>, cubeOn: boolean) =>
  cubeOn && !g.winner && g.phase === 'play' && !g.dice && !g.crawford && g.cube < 64 && (g.cubeOwner === 0 || g.cubeOwner === g.turn)
export const offer = (g: Local): Local => ({ ...g, phase: 'double', turnStarted: now() })
export const answer = (g: Local, take: boolean): Local =>
  take ? { ...g, phase: 'play', cube: g.cube * 2, cubeOwner: g.options.cubeFree ? 0 : -g.turn as Side, turnStarted: now() } : finish(g, g.turn, 1, true)
export const giveUp = (g: Local, side: Side): Local => {
  const theirs = seenBy(g.board, -side as Side)
  return finish(g, -side as Side, offCount(theirs) > 0 ? winPoints(theirs) : 1, true)
}

/** The turn ran out: it is played automatically, and a double is declined. */
export function timeUp(g: Local): Local {
  if (g.phase === 'opening') return roll(g)
  if (g.phase === 'choice') return choose(g, false)
  if (g.phase === 'double') return answer(g, false)
  const r = g.dice ? g : roll(g)
  return playSteps(r, choosePlay(seenBy(r.board, r.turn), r.dice!, 'easy'))
}
