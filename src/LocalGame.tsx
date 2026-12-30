import { useState } from 'react'
import Match, { type Turn } from './Match'
import { START, applyStep, isHit, offCount, rollDice, seenBy, winPoints, type Side, type Step } from './engine'
import { useT } from './i18n'

const KEY = 'tablero-local'
type State = { board: number[]; turn: Side; dice: number[] | null; history: Turn[]; winner: Side | 0; points: number }
const fresh = (): State => {
  let d = rollDice()
  while (d[0] === d[1]) d = rollDice()
  return { board: START, turn: d[0] > d[1] ? 1 : -1, dice: d, history: [], winner: 0, points: 0 }
}
const load = (): State => { try { return JSON.parse(localStorage.getItem(KEY)!) || fresh() } catch { return fresh() } }

/** Two people sharing one screen. Needs no account and no internet. */
export default function LocalGame() {
  const t = useT()
  const [g, set] = useState(load)
  const save = (n: State) => { set(n); try { localStorage.setItem(KEY, JSON.stringify(n)) } catch { /* private mode */ } }
  const names = { white: t('light'), red: t('dark') }
  const onPlay = (steps: Step[]) => {
    let b = seenBy(g.board, g.turn)
    const done = steps.map(s => { const hit = isHit(b, s); b = applyStep(b, s); return { ...s, hit } })
    const won = offCount(b) === 15
    save({
      board: seenBy(b, g.turn), turn: won ? g.turn : (-g.turn as Side), dice: null,
      history: [...g.history, { n: g.history.length + 1, side: g.turn, dice: g.dice!, steps: done }],
      winner: won ? g.turn : 0, points: won ? winPoints(b) : 0,
    })
  }
  return (
    <Match board={g.board} turn={g.turn} dice={g.dice} turnNo={g.history.length} over={g.winner !== 0} viewer={1} controls={[1, -1]}
      names={names} history={g.history} onRoll={() => save({ ...g, dice: rollDice() })} onPlay={onPlay}
      result={
        <div className="result">
          <h2>{t('wins', g.winner === 1 ? names.white : names.red)}</h2>
          <p>{t(g.points === 3 ? 'backgammon' : g.points === 2 ? 'gammon' : 'single')}</p>
          <button className="primary" onClick={() => save(fresh())}>{t('again')}</button>
        </div>
      } />
  )
}
