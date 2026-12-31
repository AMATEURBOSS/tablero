import Confirm from './Confirm'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import Board from './Board'
import { applyStep, destinations, isHit, diceLeft, diceToPlay, flip, legalSteps, notation, offCount, pips, seenBy, type Board as B, type Opening, type Phase, type Side, type Step } from './engine'
import { sound, useT, voices } from './i18n'
import { play, preload, say } from './sound'

export type Turn = { n: number; side: Side; dice: number[]; steps: (Step & { hit?: boolean })[] }
type Props = {
  /** From White's side. */
  board: B
  turn: Side
  dice: number[] | null
  phase: Phase
  opening: Opening
  /** Counts turns, so a new roll is recognised as new. */
  turnNo: number
  over: boolean
  /** Whether the person at this screen won, once the game is over. */
  won?: boolean
  viewer: Side
  /** The sides this screen may play. */
  controls: Side[]
  names: { white: string; red: string }
  online?: { white: boolean; red: boolean }
  history: Turn[]
  onRoll: () => Promise<unknown> | void
  onPlay: (steps: Step[]) => Promise<unknown> | void
  /** The winner of the opening roll plays it, or rolls again. */
  onChoose: (again: boolean) => Promise<unknown> | void
  onResign?: () => void
  matchTo: number
  score: [number, number]
  crawford: boolean
  cubeOn: boolean
  cube: number
  cubeOwner: Side | 0
  mayDouble: boolean
  onDouble: () => Promise<unknown> | void
  onAnswer: (take: boolean) => Promise<unknown> | void
  /** Seconds per turn, and when this turn ends on this device's clock. */
  seconds: number | null
  deadline: number | null
  onTimeUp: () => unknown
  /** Something a player just said, shown beside their name. */
  says?: { white?: string; red?: string }
  chat?: ReactNode
  tools?: ReactNode
  result?: ReactNode
  notice?: string
}

/** Time left in a turn. */
function Clock({ deadline, seconds }: { deadline: number; seconds: number }) {
  const [, tick] = useState(0)
  useEffect(() => { const i = setInterval(() => tick(n => n + 1), 500); return () => clearInterval(i) }, [])
  const left = Math.max(0, Math.min(seconds, Math.ceil((deadline - Date.now()) / 1000)))
  const pad = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(left / 3600)
  return <span role="timer" className={`clock${left <= 10 ? ' clock-low' : ''}`}>{h ? `${h}:${pad(Math.floor(left / 60) % 60)}:${pad(left % 60)}` : `${Math.floor(left / 60)}:${pad(left % 60)}`}</span>
}

/** A match on screen, whether the moves come from this device or from the internet. */
export default function Match(p: Props) {
  const t = useT()
  const soundOn = sound.use()
  const voicesOn = voices.use()
  useEffect(preload, [soundOn, voicesOn])
  const [steps, setSteps] = useState<Step[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const phase = p.over ? 'play' : p.phase
  const mine = p.controls.includes(p.turn) && !p.over && phase === 'play'
  const chooses = phase === 'choice' && p.controls.includes(p.turn)
  const doubling = phase === 'double'
  const answers = doubling && p.controls.includes(-p.turn as Side)
  /** Who has to act now, 0 during the opening roll. */
  const acting = p.over || phase === 'opening' ? 0 : doubling ? -p.turn : p.turn
  /** The one side this person plays, or 0 when two people share the screen or someone is watching. */
  const playing = p.controls.length === 1 ? p.controls[0] : 0
  // The turn in which a double was just taken, to say so until the dice are rolled.
  const [taken, setTaken] = useState(-1)
  const stakes = useRef(p.cube)
  useEffect(() => {
    if (p.cube > stakes.current) setTaken(p.turnNo)
    stakes.current = p.cube
  }, [p.cube, p.turnNo])
  const justTaken = taken === p.turnNo && phase === 'play' && !p.dice && !p.over
  const [whiteDie, redDie] = p.opening
  const tie = whiteDie > 0 && whiteDie === redDie
  const unrolled = (side: Side) => phase === 'opening' && (tie || p.opening[side === 1 ? 0 : 1] === 0)
  const opens = p.controls.find(unrolled)
  const me = p.turn === p.viewer
  const name = (side: Side) => (side === 1 ? p.names.white : p.names.red)

  // A new board from outside replaces whatever was half-played here.
  const stamp = `${p.turnNo}:${p.dice}:${p.over}:${p.phase}:${p.opening}:${p.cube}`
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

  // When the time is up, a finished turn is sent as it stands. Otherwise the turn is played automatically.
  const finished = useRef<Step[] | null>(null)
  finished.current = done ? steps : null
  useEffect(() => {
    if (!p.deadline || p.over) return
    let timer: ReturnType<typeof setTimeout>
    const check = () => {
      if (finished.current) run(() => latest.current.onPlay(finished.current!))
      else latest.current.onTimeUp()
      timer = setTimeout(check, 4000)
    }
    timer = setTimeout(check, Math.max(0, p.deadline - Date.now()))
    return () => clearTimeout(timer)
  }, [p.deadline, p.over])

  const first = useRef(true)
  const heardTurn = useRef(p.turnNo)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    const newTurn = heardTurn.current !== p.turnNo
    heardTurn.current = p.turnNo
    if (p.over) {
      if (!say(p.won ? 'win' : 'lose')) play(p.won ? 'win' : 'checker')
    } else if (doubling) {
      if (!say('double')) play('checker')
    } else if (p.dice || (phase === 'opening' && whiteDie + redDie) || phase === 'choice') {
      play('dice')
      if (p.dice && p.dice[0] === p.dice[1]) say('pair', 0.4)
    } else {
      play('checker')
      // Someone else's move just arrived. My own captures were heard as I made them.
      const last = p.history[p.history.length - 1]
      if (newTurn && last?.steps.some(s => s.hit) && !p.controls.includes(last.side)) say(p.controls.length ? 'captured' : 'capture')
    }
  }, [stamp])

  const step = (from: number, to: number) => {
    const path = ways.get(toRule(to))
    if (!path || from !== selected) return
    let b = now
    const captures = path.some(s => { const hit = isHit(b, s); b = applyStep(b, s); return hit })
    setSteps([...steps, ...path])
    setSelected(null)
    play('checker')
    if (captures) say('capture')
  }

  const dice = p.dice
    ? (() => {
        const spare = [...left]
        return diceToPlay(p.dice).map(n => {
          const i = spare.indexOf(n)
          if (i >= 0) spare.splice(i, 1)
          // The opening roll keeps one die of each colour when it is played.
          const side: Side | undefined = p.turnNo === 0 && String(p.dice) === String(p.opening) ? (n === whiteDie ? 1 : -1) : undefined
          return { n, used: i < 0, side }
        })
      })()
    : []

  const openingStatus = () => {
    if (doubling) return answers ? t('doubleAsk', name(p.turn), p.cube * 2, p.cube) : t('doubleWait', name(-p.turn as Side))
    if (phase === 'choice') return chooses ? (p.controls.length > 1 ? t('starts', name(p.turn)) : t('youStart')) : t('choosing', name(p.turn))
    if (tie) return t('tie', whiteDie)
    if (opens) return p.controls.length > 1 ? t('rollOneFor', name(opens)) : t('rollOne')
    return t('waitRoll', name(unrolled(1) ? 1 : -1))
  }
  const status = p.notice
    || (justTaken ? t('doubleTaken') + ' ' + (mine && playing ? t('rolling') : t('rolls', name(p.turn))) : '')
    || (phase !== 'play' ? openingStatus() : stuck ? t('noMoves')
      : mine ? (p.dice ? (done ? '' : p.controls.length > 1 ? t('theirTurn', name(p.turn)) : t('play')) : p.controls.length > 1 ? t('rolls', name(p.turn)) : t('rolling'))
      : t(p.dice ? 'plays' : 'rolls', name(p.turn)))

  const cubeNote = () => {
    if (!p.cubeOn || p.over || p.crawford) return ''
    if (doubling) return answers && playing ? t('cubeIfTaken', name(p.turn)) : t('cubeWaits')
    if (p.cube >= 64) return t('cubeTop')
    if (p.cubeOwner === 0) return t('cubeOpen', p.cube)
    return p.cubeOwner === playing ? t('cubeYours', p.cube) : t('cubeTheirs', name(p.cubeOwner), p.cube)
  }
  const other = -p.viewer as Side
  const goal = p.matchTo > 1
  const strip = (side: Side) => {
    const b = side === p.turn ? now : flip(now)
    const here = p.online?.[side === 1 ? 'white' : 'red']
    return (
      <div className={`strip${(phase === 'opening' ? unrolled(side) : side === acting) ? ' strip-on' : ''}`}>
        <i className={`chip chip-${side === 1 ? 'white' : 'red'}`} aria-hidden />
        <strong>{name(side)}</strong>
        {goal && <span className="score">{p.score[side === 1 ? 0 : 1]}<small>/{p.matchTo}</small></span>}
        {p.cube > 1 && (p.cubeOwner === side || p.cubeOwner === 0) && <span className="cube" title={t('cube')}>{p.cube}</span>}
        {here !== undefined && <span className={here ? 'here' : 'away'}>{t(here ? 'online' : 'offline')}</span>}
        {p.says?.[side === 1 ? 'white' : 'red'] && <span className="says">{p.says[side === 1 ? 'white' : 'red']}</span>}
        {p.deadline && p.seconds && (acting === side || unrolled(side)) && <Clock deadline={p.deadline} seconds={p.seconds} />}
        <span className="pips">{t('pips', pips(b))}{offCount(b) > 0 && `, ${offCount(b)} ${t('off')}`}</span>
      </div>
    )
  }

  return (
    <div className="match">
      <div className="table">
        {strip(other)}
        <Board board={shown} viewer={p.viewer} dice={dice}
          opening={phase === 'play' || doubling ? undefined : p.viewer === 1 ? { mine: whiteDie, theirs: redDie } : { mine: redDie, theirs: whiteDie }} diceSide={p.turn} diceKey={`${p.turnNo}:${p.dice}`}
          cube={p.cubeOn && !p.crawford ? { value: p.cube, owner: p.cubeOwner === 0 ? null : p.cubeOwner === p.viewer ? 'me' : 'them' } : undefined}
          mover={mine && p.dice && !busy ? (me ? 'me' : 'them') : null}
          sources={sources} selected={selected} targets={targets} onSelect={setSelected} onMove={step} />
        {strip(p.viewer)}
        {p.over ? p.result : (
          <div className="actions">
            <p role="status">{status}</p>
            {opens && <button className="primary" disabled={busy} onClick={() => run(p.onRoll)}>{t('roll')}</button>}
            {chooses && <button disabled={busy} onClick={() => run(() => p.onChoose(true))}>{t('rollAgain')}</button>}
            {chooses && <button className="primary" disabled={busy} onClick={() => run(() => p.onChoose(false))}>{t('keepRoll', [...p.opening].sort((a, b) => b - a).join('-'))}</button>}
            {answers && <button disabled={busy} onClick={() => run(() => p.onAnswer(false))}>{t('dropDouble')}</button>}
            {answers && <button className="primary" disabled={busy} onClick={() => run(() => p.onAnswer(true))}>{t('takeDouble', p.cube * 2)}</button>}
            {mine && !p.dice && p.mayDouble && <button disabled={busy} onClick={() => run(p.onDouble)}>{t('double', p.cube * 2)}</button>}
            {mine && !p.dice && <button className="primary" disabled={busy} onClick={() => run(p.onRoll)}>{t('roll')}</button>}
            {steps.length > 0 && <button disabled={busy} onClick={() => { setSteps([]); setSelected(null) }}>{t('undo')}</button>}
            {done && <button className="primary" disabled={busy} onClick={() => run(() => p.onPlay(steps))}>{t('done')}</button>}
          </div>
        )}
        {cubeNote() && <p className="cube-note">{cubeNote()}</p>}
      </div>
      <aside>
        {p.crawford && !p.over && <p className="quiet">{t('crawford')}</p>}
        {p.chat}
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
          <button className="plain" aria-pressed={soundOn === 'on'} onClick={() => sound.set(soundOn === 'on' ? 'off' : 'on')}>{t('sound')}: {t(soundOn === 'on' ? 'on' : 'offWord')}</button>
          {soundOn === 'on' && <button className="plain" aria-pressed={voicesOn === 'on'} onClick={() => voices.set(voicesOn === 'on' ? 'off' : 'on')}>{t('voices')}: {t(voicesOn === 'on' ? 'on' : 'offWord')}</button>}
          {p.onResign && !p.over && <Confirm plain label={t('resign')} ask={t('resignAsk')} onYes={p.onResign} />}
          {!p.over && p.tools}
        </div>
      </aside>
    </div>
  )
}
