/* The computer opponent. It looks at every legal way to play a roll and picks the best board. */
import { applyStep, diceToPlay, flip, legalSteps, offCount, pips, type Board, type Step } from './engine'

export type Level = 'easy' | 'normal' | 'hard'

/** Every different board a roll can lead to, with the steps that get there. */
export function allPlays(b: Board, dice: number[]): { board: Board; steps: Step[] }[] {
  const ends = new Map<string, { board: Board; steps: Step[] }>()
  const seen = new Set<string>()
  const walk = (board: Board, left: number[], steps: Step[]) => {
    const key = board.join() + '|' + left.join()
    if (seen.has(key)) return
    seen.add(key)
    const next = legalSteps(board, left)
    if (!next.length) {
      if (!ends.has(board.join())) ends.set(board.join(), { board, steps })
      return
    }
    for (const s of next) {
      const i = left.indexOf(s.die)
      walk(applyStep(board, s), [...left.slice(0, i), ...left.slice(i + 1)], [...steps, s])
    }
  }
  walk(b, diceToPlay(dice), [])
  return [...ends.values()]
}

/** Out of 36 rolls, about how many hit a single checker from this far away. */
const shots = [0, 11, 12, 14, 15, 15, 17, 6, 6, 5, 3, 2, 3]

const worth = [0, 1, 2.5, 5, 8, 9, 7, 6, 3.5, 2.5, 2, 1.5, 1, 1, 0.5, 0.5, 1, 1, 2.5, 2.5, 6, 5.5, 3, 1.5, 0.5]
/** What my made points are worth, more when they stand side by side. */
function points(b: Board): number {
  let score = 0
  let run = 0
  for (let i = 1; i <= 24; i++) {
    if (b[i] < 2) { run = 0; continue }
    score += worth[i]
    if (++run >= 3) score += (run - 2) * 2.4
    if (b[i] > 4) score -= (b[i] - 4) * 1.4
  }
  return score
}
const contact = (b: Board) => {
  let back = 25
  while (back > 0 && b[back] <= 0) back--
  return b.findIndex(v => v < 0) < back && b.some(v => v < 0)
}

/** How good a board is for me, just after my move. Higher is better. */
export function rate(b: Board): number {
  const off = offCount(b)
  if (off === 15) return 1000
  const theirs = flip(b)
  let score = (pips(theirs) - pips(b)) * 0.55 + off * 3
  if (!contact(b)) {
    // A race. Avoid wasting pips on the low points.
    for (let i = 1; i <= 3; i++) score -= Math.max(0, b[i] - 2) * 0.6
    return score
  }
  const homeMade = [1, 2, 3, 4, 5, 6].filter(i => b[i] >= 2).length
  const theirHome = [1, 2, 3, 4, 5, 6].filter(i => theirs[i] >= 2).length
  score += -b[0] * (7 + homeMade * 2.6)
  score -= b[25] * (7 + theirHome * 2.6)
  score += points(b)
  for (let i = 1; i <= 24; i++) {
    if (b[i] !== 1) continue
    // Everyone of theirs that still has to pass this checker can hit it.
    let risk = 0
    for (let from = 0; from < i; from++) if (b[from] < 0) risk += i - from <= 12 ? shots[i - from] : 1
    score -= (Math.min(risk, 27) / 36) * (6 + (25 - i) * 0.5 + theirHome * 2)
  }
  return score - b[24] * 0.8 * Number(b[24] > 0)
}

const rolls: { dice: number[]; weight: number }[] = []
for (let a = 1; a <= 6; a++) for (let c = a; c <= 6; c++) rolls.push({ dice: [a, c], weight: a === c ? 1 : 2 })

/** The steps the computer plays, from its own side of the board. */
export function choosePlay(b: Board, dice: number[], level: Level): Step[] {
  const spread = level === 'easy' ? 14 : 0
  const plays = allPlays(b, dice)
    .map(p => ({ ...p, score: rate(p.board) + (Math.random() - 0.5) * 2 * spread }))
    .sort((x, y) => y.score - x.score)
  if (level !== 'hard' || plays.length < 2 || offCount(plays[0].board) === 15) return plays[0].steps
  // Hard: for the best few, also weigh the other player's best answer to every roll.
  let best = plays[0]
  let bestScore = -Infinity
  for (const p of plays.slice(0, 4)) {
    const facing = flip(p.board)
    let sum = 0
    for (const r of rolls) {
      // They play what looks best to them; what is left of my position still counts for me.
      let answer = -Infinity
      let left = p.board
      for (const q of allPlays(facing, r.dice)) {
        const theirs = rate(q.board)
        if (theirs > answer) { answer = theirs; left = q.board }
      }
      const mine = flip(left)
      sum += (-answer + (contact(mine) ? points(mine) : 0)) * r.weight
    }
    const score = sum / 36 + p.score * 0.5
    if (score > bestScore) { bestScore = score; best = p }
  }
  return best.steps
}

/** Doubling: a rough feeling for how far ahead the player to move is, from their side. */
const lead = (b: Board) => (pips(flip(b)) - pips(b)) / Math.max(pips(b), 20) + (rate(b) - rate(flip(b))) / 130
export const wouldDouble = (b: Board) => lead(b) > 0.24 && lead(b) < 0.6
/** `b` is from the side of the computer, which has just been doubled. */
export const wouldTake = (b: Board) => lead(flip(b)) < 0.5
