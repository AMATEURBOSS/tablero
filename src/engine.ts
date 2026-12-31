/*
 * Backgammon rules. No UI and no network in here.
 *
 * A board is 26 numbers, always seen from one player's side:
 *   board[1..24]  the points. Positive = my checkers, negative = theirs.
 *   board[25]     my checkers on the bar   (0 or more)
 *   board[0]      their checkers on the bar (0 or less)
 * I always move from high points to low points, and bear off to 0.
 * flip() shows the same board from the other side.
 * Games are stored from White's side. White is 1 and Black is -1.
 *
 * supabase/schema.sql has the same rules, so the server can check every move.
 */
export type Board = number[]
export type Side = 1 | -1
export type Step = { from: number; die: number }

/** One die each, then the higher one decides, then normal turns. 'double' waits for an answer to a double. */
export type Phase = 'opening' | 'choice' | 'play' | 'double'
/** White's opening die and Black's. 0 = not rolled yet. */
export type Opening = [number, number]

export const START: Board = [0, -2, 0, 0, 0, 0, 5, 0, 3, 0, 0, 0, -5, 5, 0, 0, 0, -3, 0, -5, 0, 0, 0, 0, 2, 0]

export const flip = (b: Board): Board => b.map((_, i) => -b[25 - i] || 0)
/** The board as `side` sees it, given the board from White's side (and back again). */
export const seenBy = (b: Board, side: Side): Board => (side === 1 ? b : flip(b))

/** How many of my checkers are already off. */
export const offCount = (b: Board) => 15 - b.reduce((n, v) => n + Math.max(v, 0), 0)

export const pips = (b: Board) => b.reduce((n, v, i) => n + Math.max(v, 0) * i, 0)

export const diceToPlay = (dice: number[]) => (dice[0] === dice[1] ? [dice[0], dice[0], dice[0], dice[0]] : [...dice])

export const target = (s: Step) => Math.max(0, s.from - s.die)

export function canStep(b: Board, { from, die }: Step): boolean {
  if (from < 1 || from > 25 || b[from] <= 0) return false
  if (b[25] > 0 && from !== 25) return false
  const to = from - die
  if (to >= 1) return b[to] >= -1
  for (let i = 7; i <= 25; i++) if (b[i] > 0) return false
  if (to === 0) return true
  for (let i = from + 1; i <= 6; i++) if (b[i] > 0) return false
  return true
}

export const isHit = (b: Board, s: Step) => s.from > s.die && b[s.from - s.die] === -1

export function applyStep(b: Board, s: Step): Board {
  const n = [...b]
  const to = s.from - s.die
  n[s.from]--
  if (to >= 1) {
    if (n[to] === -1) {
      n[to] = 0
      n[0]--
    }
    n[to]++
  }
  return n
}

const without = (dice: number[], die: number) => {
  const i = dice.indexOf(die)
  return [...dice.slice(0, i), ...dice.slice(i + 1)]
}

/** The most dice that can be played from here. */
export function maxDice(b: Board, dice: number[], memo = new Map<string, number>()): number {
  if (!dice.length) return 0
  const key = b.join() + '|' + dice.join()
  const known = memo.get(key)
  if (known !== undefined) return known
  let best = 0
  outer: for (const die of new Set(dice))
    for (let from = 25; from >= 1; from--) {
      if (!canStep(b, { from, die })) continue
      best = Math.max(best, 1 + maxDice(applyStep(b, { from, die }), without(dice, die), memo))
      if (best === dice.length) break outer
    }
  memo.set(key, best)
  return best
}

/**
 * Every step that may be played next. You must use as many dice as you can,
 * and if only one of two dice can be played, it must be the higher one.
 */
export function legalSteps(b: Board, dice: number[]): Step[] {
  const memo = new Map<string, number>()
  const most = maxDice(b, dice, memo)
  if (!most) return []
  const steps: Step[] = []
  for (const die of new Set(dice))
    for (let from = 25; from >= 1; from--) {
      const s = { from, die }
      if (canStep(b, s) && 1 + maxDice(applyStep(b, s), without(dice, die), memo) === most) steps.push(s)
    }
  if (most === 1 && dice.length === 2 && dice[0] !== dice[1]) {
    const high = steps.filter(s => s.die === Math.max(...dice))
    if (high.length) return high
  }
  return steps
}

export const diceLeft = (dice: number[], played: Step[]) => played.reduce((d, s) => without(d, s.die), diceToPlay(dice))

/** Where one checker can go, possibly using several dice, and the steps that take it there. */
export function destinations(b: Board, dice: number[], from: number): Map<number, Step[]> {
  const found = new Map<number, Step[]>()
  let edge: { b: Board; dice: number[]; at: number; path: Step[] }[] = [{ b, dice, at: from, path: [] }]
  while (edge.length) {
    const next: typeof edge = []
    for (const e of edge)
      for (const s of legalSteps(e.b, e.dice).filter(s => s.from === e.at).sort((x, y) => x.die - y.die)) {
        const to = target(s)
        const path = [...e.path, s]
        if (!found.has(to)) found.set(to, path)
        if (to > 0) next.push({ b: applyStep(e.b, s), dice: without(e.dice, s.die), at: to, path })
      }
    edge = next
  }
  return found
}

/** Points won, from the winner's side: 1 normal, 2 gammon, 3 backgammon. */
export function winPoints(b: Board): 1 | 2 | 3 {
  if (offCount(flip(b)) > 0) return 1
  return b.slice(0, 7).some(v => v < 0) ? 3 : 2
}

const die = () => {
  const x = new Uint8Array(1)
  do crypto.getRandomValues(x)
  while (x[0] >= 252)
  return (x[0] % 6) + 1
}
export const rollDie = die
export const rollDice = () => [die(), die()]

/** Usual notation, such as 13/8 or bar/20*. */
export const notation = (steps: (Step & { hit?: boolean })[]) =>
  steps.map(s => `${s.from === 25 ? 'bar' : s.from}/${target(s) || 'off'}${s.hit ? '*' : ''}`).join(' ')
