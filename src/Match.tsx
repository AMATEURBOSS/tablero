import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import Board from './Board'
import { applyStep, destinations, diceLeft, diceToPlay, flip, legalSteps, notation, offCount, pips, seenBy, type Board as B, type Side, type Step } from './engine'
import { sound, useT } from './i18n'
import { play } from './sound'

export type Turn = { n: number; side: Side; dice: number[]; steps: (Step & { hit?: boolean })[] }
type Props = {
  /** From White's side. */
  board: B
  turn: Side
  dice: number[] | null
  /** Counts turns, so a new roll is recognised as new. */
  turnNo: number
  over: boolean
  viewer: Side
  /** The sides this screen may play. */
  controls: Side[]
  names: { white: string; red: string }
  online?: { white: boolean; red: boolean }
  history: Turn[]
  onRoll: () => Promise<unknown> | void
  onPlay: (steps: Step[]) => Promise<unknown> | void
  onResign?: () => void
  result?: ReactNode
  notice?: string
}

/** A match on screen, whether the moves come from this device or from the internet. */
export default function Match(p: Props) {
  const t = useT()
  const soundOn = sound.use()
  const [steps, setSteps] = useState<Step[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  const mine = p.controls.includes(p.turn) && !p.over
  const me = p.turn === p.viewer
  const name = (side: Side) => (side === 1 ? p.names.white : p.names.red)

  // A new board from outside replaces whatever was half-played here.
  const stamp = `${p.turnNo}:${p.dice}:${p.over}`
  const seen = useRef(stamp)
  if (seen.current !== stamp) {
    seen.current = stamp
    if (steps.length) setSteps([])
    if (selected !== null) setSelected(null)
  }

  const start = useMemo(() => seenBy(p.board, p.turn), [p.board, p.turn])
  const now = useMemo(() => steps.reduce(applyStep, start), [start, steps])
  const left = useMemo(() => (p.dice ? diceLeft(p.dice, steps) : []), [p.dice, steps])
  const legal = useMemo(() => (mine && p.dice ? legalSteps(now, left) : []), [mine, p.dice, now, left])
  const shown = useMemo(() => (me ? now : flip(now)), [me, now])

  // Board places are from the viewer's side; the rules are from the mover's side.
  const toPlace = (i: number) => (me ? i : i === 25 ? -25 : i === 0 ? -1 : 25 - i)
  const toRule = (q: number) => (me ? q : q === -25 ? 25 : q === -1 ? 0 : 25 - q)
  const sources = useMemo(() => new Set(legal.map(s => toPlace(s.from))), [legal, me])
  const ways = useMemo(() => (selected === null ? new Map<number, Step[]>() : destinations(now, left, toRule(selected))), [selected, now, left, me])
  const targets = useMemo(() => new Set([...ways.keys()].map(toPlace)), [ways, me])

  const stuck = mine && !!p.dice && !legal.length && !steps.length
  const done = mine && !!p.dice && !legal.length && steps.length > 0

  const run = async (f: () => Promise<unknown> | void) => {
    if (busy) return
    setBusy(true)
    try { await f() } finally { setBusy(false) }
  }
  const latest = useRef(p)
  latest.current = p
  useEffect(() => {
    if (!stuck) return
    const timer = setTimeout(() => run(() => latest.current.onPlay([])), 1900)
    return () => clearTimeout(timer)
  }, [stuck, stamp])

  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    if (p.dice) play('dice')
    else play(p.over ? 'win' : 'checker')
  }, [stamp])

  const step = (from: number, to: number) => {
    const path = ways.get(toRule(to))
    if (!path || from !== selected) return
    setSteps([...steps, ...path])
    setSelected(null)
    play('checker')
  }

  const dice = p.dice
    ? (() => {
        const spare = [...left]
        return diceToPlay(p.dice).map(n => {
          const i = spare.indexOf(n)
          if (i >= 0) spare.splice(i, 1)
          return { n, used: i < 0 }
        })
      })()
    : []

  const opening = p.turnNo === 0 && p.dice && !steps.length ? t('first', name(p.turn)) + '. ' : ''
  const status = p.notice
    || (stuck ? t('noMoves')
      : mine ? (p.dice ? opening + (done || (opening && p.controls.length > 1) ? '' : p.controls.length > 1 ? t('theirTurn', name(p.turn)) : t('play')) : p.controls.length > 1 ? t('rolls', name(p.turn)) : t('rolling'))
      : opening || t(p.dice ? 'plays' : 'rolls', name(p.turn)))

  const other = -p.viewer as Side
  const strip = (side: Side) => {
    const b = side === p.turn ? now : flip(now)
    const here = p.online?.[side === 1 ? 'white' : 'red']
    return (
      <div className={`strip${side === p.turn && !p.over ? ' strip-on' : ''}`}>
        <i className={`chip chip-${side === 1 ? 'white' : 'red'}`} aria-hidden />
        <strong>{name(side)}</strong>
        {here !== undefined && <span className={here ? 'here' : 'away'}>{t(here ? 'online' : 'offline')}</span>}
        <span className="pips">{t('pips', pips(b))}{offCount(b) > 0 && `, ${offCount(b)} ${t('off')}`}</span>
      </div>
    )
  }

  return (
    <div className="match">
      <div className="table">
        {strip(other)}
        <Board board={shown} viewer={p.viewer} dice={dice} diceSide={p.turn} diceKey={`${p.turnNo}:${p.dice}`}
          mover={mine && p.dice && !busy ? (me ? 'me' : 'them') : null}
          sources={sources} selected={selected} targets={targets} onSelect={setSelected} onMove={step} />
        {strip(p.viewer)}
        {p.over ? p.result : (
          <div className="actions">
            <p role="status">{status}</p>
            {mine && !p.dice && <button className="primary" disabled={busy} onClick={() => run(p.onRoll)}>{t('roll')}</button>}
            {steps.length > 0 && <button disabled={busy} onClick={() => { setSteps([]); setSelected(null) }}>{t('undo')}</button>}
            {done && <button className="primary" disabled={busy} onClick={() => run(() => p.onPlay(steps))}>{t('done')}</button>}
          </div>
        )}
      </div>
      <aside>
        <h2>{t('moves')}</h2>
        {p.history.length ? (
          <ol className="log">
            {[...p.history].reverse().map(m => (
              <li key={m.n}>
                <i className={`chip chip-${m.side === 1 ? 'white' : 'red'}`} aria-hidden />
                <span className="log-dice">{m.dice.join('-')}</span>
                <span>{notation(m.steps) || t('noMoves')}</span>
                <span className="sr">{name(m.side)}</span>
              </li>
            ))}
          </ol>
        ) : <p className="quiet">{t('noMovesYet')}</p>}
        <div className="row">
          <button className="plain" aria-pressed={soundOn === 'on'} onClick={() => sound.set(soundOn === 'on' ? 'off' : 'on')}>{t('sound')}: {soundOn === 'on' ? 'on' : 'off'}</button>
          {p.onResign && !p.over && !asking && <button className="plain" onClick={() => setAsking(true)}>{t('resign')}</button>}
        </div>
        {asking && !p.over && (
          <div className="ask">
            <p>{t('resignAsk')}</p>
            <div className="row">
              <button onClick={() => setAsking(false)}>{t('keepPlaying')}</button>
              <button className="primary" onClick={() => { setAsking(false); p.onResign!() }}>{t('resign')}</button>
            </div>
          </div>
        )}
      </aside>
    </div>
  )
}
