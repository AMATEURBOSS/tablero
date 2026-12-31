import { useState } from 'react'
import Board from './Board'
import { START } from './engine'
import { useT, type Key } from './i18n'

const make = (mine: Record<number, number>, theirs: Record<number, number>) => {
  const b = Array(26).fill(0)
  for (const [i, n] of Object.entries(mine)) b[+i] = n
  for (const [i, n] of Object.entries(theirs)) b[+i] = -n
  return b
}
const steps: { board: number[]; dice?: number[]; selected?: number; targets?: number[] }[] = [
  { board: START },
  { board: START, dice: [6, 4], selected: 24, targets: [18, 20, 14] },
  { board: START, dice: [5, 5], selected: 13, targets: [8, 3] },
  { board: make({ 24: 1, 13: 4, 8: 4, 6: 6 }, { 4: 1, 12: 5, 17: 3, 19: 6 }), dice: [4, 2], selected: 8, targets: [4, 6, 2] },
  { board: make({ 25: 1, 13: 4, 8: 4, 6: 6 }, { 24: 2, 22: 2, 21: 2, 19: 4, 12: 5 }), dice: [2, 5], selected: 25, targets: [23, 20] },
  { board: make({ 6: 3, 5: 3, 4: 3, 3: 2, 2: 2 }, { 19: 5, 20: 4, 21: 3, 22: 3 }), dice: [6, 3], selected: 6, targets: [0, 3] },
  { board: make({ 1: 1 }, { 19: 6, 18: 4, 12: 3, 5: 2 }) },
]

export default function Learn() {
  const t = useT()
  const [n, setN] = useState(0)
  const s = steps[n]
  return (
    <div className="learn">
      <div className="learn-board" aria-hidden>
        <Board board={s.board} viewer={1} dice={s.dice?.map(n => ({ n, used: false }))} diceKey={n} selected={s.selected ?? null} targets={new Set(s.targets)} />
      </div>
      <div>
        <h1>{t(`learn${n + 1}` as Key)}</h1>
        <p>{t(`learn${n + 1}t` as Key)}</p>
        <p className="quiet">{n + 1} / {steps.length}</p>
        <div className="row">
          <button disabled={!n} onClick={() => setN(n - 1)}>{t('previous')}</button>
          {n < steps.length - 1
            ? <button className="primary" onClick={() => setN(n + 1)}>{t('next')}</button>
            : <a className="button primary" href="#/local">{t('practice')}</a>}
          <a className="button plain" href="#/">{t('close')}</a>
        </div>
      </div>
    </div>
  )
}
