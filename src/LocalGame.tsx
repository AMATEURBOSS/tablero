import { useState } from 'react'
import Match, { type Turn } from './Match'
import { START, applyStep, isHit, offCount, rollDice, rollDie, seenBy, winPoints, type Opening, type Phase, type Side, type Step } from './engine'
import { useT } from './i18n'

const KEY = 'tablero-local'
type State = { board: number[]; turn: Side; dice: number[] | null; phase: Phase; opening: Opening; history: Turn[]; winner: Side | 0; points: number }
const fresh = (): State => ({ board: START, turn: 1, dice: null, phase: 'opening', opening: [0, 0], history: [], winner: 0, points: 0 })
const load = (): State => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)!)
    return saved ? { phase: 'play', opening: [0, 0], ...saved } : fresh()
  } catch { return fresh() }
}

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
      ...g,
      board: seenBy(b, g.turn), turn: won ? g.turn : (-g.turn as Side), dice: null,
      history: [...g.history, { n: g.history.length + 1, side: g.turn, dice: g.dice!, steps: done }],
      winner: won ? g.turn : 0, points: won ? winPoints(b) : 0,
    })
  }
  const onRoll = () => {
    if (g.phase === 'play') return save({ ...g, dice: rollDice() })
    // One die each, White first. A tie is rolled again.
    let [w, r] = g.opening
    if (w === r) w = r = 0
    if (!w) w = rollDie()
    else r = rollDie()
    save({ ...g, opening: [w, r], ...(r && w !== r ? { phase: 'choice', turn: w > r ? 1 : -1 } : {}) })
  }
  return (
    <Match board={g.board} turn={g.turn} dice={g.dice} phase={g.phase} opening={g.opening} turnNo={g.history.length} over={g.winner !== 0} viewer={1} controls={[1, -1]}
      names={names} history={g.history} onRoll={onRoll} onChoose={again => save({ ...g, phase: 'play', dice: again ? rollDice() : g.opening })} onPlay={onPlay}
      result={
        <div className="result">
          <h2>{t('wins', g.winner === 1 ? names.white : names.red)}</h2>
          <p>{t(g.points === 3 ? 'backgammon' : g.points === 2 ? 'gammon' : 'single')}</p>
          <button className="primary" onClick={() => save(fresh())}>{t('again')}</button>
        </div>
      } />
  )
}
