import { useEffect, useMemo, useState } from 'react'
import Board from './Board'
import type { Turn } from './Match'
import { START, applyStep, diceToPlay, notation, seenBy, type Side } from './engine'
import { useT } from './i18n'

/** Steps through a finished game. */
export default function Replay({ moves, names, viewer, onClose }: { moves: Turn[]; names: { white: string; red: string }; viewer: Side; onClose: () => void }) {
  const t = useT()
  const [at, setAt] = useState(0)
  const [playing, setPlaying] = useState(false)
  const boards = useMemo(() => {
    const all = [START]
    for (const m of moves) all.push(seenBy(m.steps.reduce(applyStep, seenBy(all[all.length - 1], m.side)), m.side))
    return all
  }, [moves])
  useEffect(() => {
    if (!playing) return
    if (at >= moves.length) return setPlaying(false)
    const timer = setTimeout(() => setAt(at + 1), 1100)
    return () => clearTimeout(timer)
  }, [playing, at, moves.length])
  const m = at ? moves[at - 1] : null
  const go = (n: number) => { setPlaying(false); setAt(Math.max(0, Math.min(moves.length, n))) }
  return (
    <div className="match">
      <div className="table">
        <div className="strip"><strong>{viewer === 1 ? names.red : names.white}</strong></div>
        <Board board={seenBy(boards[at], viewer)} viewer={viewer} dice={m ? diceToPlay(m.dice).map(n => ({ n, used: false })) : []} diceSide={m?.side ?? 1} diceKey={at} />
        <div className="strip"><strong>{viewer === 1 ? names.white : names.red}</strong></div>
        <p className="replay-line" role="status">{m ? <>{at}. {m.side === 1 ? names.white : names.red}: {m.dice.join('-')} &nbsp;{notation(m.steps) || t('noMoves')}</> : t('replayStart')}</p>
        <input type="range" min={0} max={moves.length} value={at} aria-label={t('moves')} onChange={e => go(+e.target.value)} />
        <div className="row replay-row">
          <button disabled={!at} onClick={() => go(at - 1)}>{t('previous')}</button>
          <button className="primary" onClick={() => { if (at >= moves.length) setAt(0); setPlaying(!playing) }}>{t(playing ? 'pause' : 'playAll')}</button>
          <button disabled={at >= moves.length} onClick={() => go(at + 1)}>{t('next')}</button>
          <button className="plain" onClick={onClose}>{t('close')}</button>
        </div>
      </div>
    </div>
  )
}
