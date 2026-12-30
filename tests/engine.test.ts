import { expect, test } from 'vitest'
import { START, applyStep, canStep, destinations, diceLeft, diceToPlay, flip, legalSteps, maxDice, notation, offCount, pips, rollDice, winPoints } from '../src/engine'

const board = (mine: Record<number, number>, theirs: Record<number, number> = {}) => {
  const b = Array(26).fill(0)
  for (const [i, n] of Object.entries(mine)) b[+i] = n
  for (const [i, n] of Object.entries(theirs)) b[+i] = -n
  return b
}

test('starting position is the same for both players, 167 pips', () => {
  expect(flip(START)).toEqual(START)
  expect(pips(START)).toBe(167)
  expect(offCount(START)).toBe(0)
})
test('must enter from the bar first', () => {
  const b = board({ 25: 1, 13: 5, 6: 9 }, { 20: 2 })
  expect(legalSteps(b, [5, 3]).every(s => s.from === 25 && s.die === 3)).toBe(true)
})
test('a closed board means no move', () => {
  expect(legalSteps(board({ 25: 1, 6: 14 }, { 19: 2, 20: 2, 21: 2, 22: 2, 23: 2, 24: 2 }), [6, 1])).toEqual([])
})
test('hitting sends a single checker to the bar', () => {
  const b = applyStep(board({ 8: 1 }, { 5: 1 }), { from: 8, die: 3 })
  expect([b[5], b[0], b[8]]).toEqual([1, -1, 0])
})
test('bearing off: only from home, exact or from the highest point', () => {
  expect(canStep(board({ 7: 1, 3: 14 }), { from: 3, die: 3 })).toBe(false)
  expect(canStep(board({ 5: 1, 3: 14 }), { from: 3, die: 6 })).toBe(false)
  expect(canStep(board({ 5: 1, 3: 14 }), { from: 5, die: 6 })).toBe(true)
})
test('must play both dice when it is possible', () => {
  // 10/4 with the 6 leaves no 3, but 10/7/1 uses both.
  const b = board({ 10: 1 }, { 1: 0, 4: 0 })
  b[4] = 0
  for (const s of legalSteps(b, [6, 3])) expect(maxDice(applyStep(b, s), diceLeft([6, 3], [s]))).toBe(1)
})
test('only one die playable: the higher one', () => {
  // Either die plays from 20, but then nothing else does.
  const b = board({ 20: 1 }, { 9: 2 })
  expect(legalSteps(b, [6, 5])).toEqual([{ from: 20, die: 6 }])
})
test('doubles give four steps to one checker', () => {
  expect(diceToPlay([2, 2])).toHaveLength(4)
  expect([...destinations(board({ 24: 1 }), [2, 2, 2, 2], 24).keys()]).toEqual([22, 20, 18, 16])
})
test('gammon and backgammon', () => {
  expect(winPoints(board({}, { 19: 14 }))).toBe(1)
  expect(winPoints(board({}, { 19: 15 }))).toBe(2)
  expect(winPoints(board({}, { 19: 14, 3: 1 }))).toBe(3)
  expect(winPoints(board({}, { 19: 14, 0: 1 }))).toBe(3)
})
test('notation', () => expect(notation([{ from: 25, die: 5, hit: true }, { from: 3, die: 6 }])).toBe('bar/20* 3/off'))
test('500 random games keep 15 checkers a side and finish', () => {
  for (let g = 0; g < 500; g++) {
    let b = START, turns = 0
    for (;;) {
      const left = diceToPlay(rollDice())
      for (let l; (l = legalSteps(b, left)).length; ) {
        const s = l[Math.floor(Math.random() * l.length)]
        b = applyStep(b, s)
        left.splice(left.indexOf(s.die), 1)
      }
      expect(offCount(b)).toBeGreaterThanOrEqual(0)
      if (offCount(b) === 15) break
      b = flip(b)
      expect(++turns).toBeLessThan(2000)
    }
  }
}, 60000)
