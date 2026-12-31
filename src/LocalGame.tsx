import { useEffect, useState, type FormEvent } from 'react'
import Confirm from './Confirm'
import Match from './Match'
import OptionFields, { BoardPicker } from './Options'
import { choosePlay, wouldDouble, wouldTake, type Level } from './computer'
import { flip, seenBy } from './engine'
import { answer, canDouble, choose, matchOver, newMatch, nextGame, offer, playSteps, roll, timeUp, type Local, type LocalOptions } from './flow'
import { useT } from './i18n'

const GAME = 'tablero-local-match'
const LAST = 'tablero-local-options'
const read = <T,>(key: string): T | null => { try { return JSON.parse(localStorage.getItem(key)!) } catch { return null } }
const write = (key: string, value: unknown) => { try { if (value) localStorage.setItem(key, JSON.stringify(value)); else localStorage.removeItem(key) } catch { /* private mode */ } }

function Setup({ onStart, home }: { onStart: (o: LocalOptions) => void; home: boolean }) {
  const t = useT()
  const [o, set] = useState<LocalOptions>(() => read(LAST) ?? { computer: 'normal', matchTo: 1, cube: false, seconds: null })
  const submit = (e: FormEvent) => { e.preventDefault(); write(LAST, o); onStart(o) }
  return (
    <form className="note setup-form" onSubmit={submit}>
      <h2>{t('local')}</h2>
      <fieldset>
        <legend>{t('opponent')}</legend>
        <div className="choices">
          {([null, 'easy', 'normal', 'hard'] as (Level | null)[]).map(c => (
            <label key={String(c)}><input type="radio" name="computer" checked={o.computer === c} onChange={() => set({ ...o, computer: c })} /><span>{t(c ? `computer_${c}` : 'twoPeople')}</span></label>
          ))}
        </div>
      </fieldset>
      <OptionFields value={o} onChange={v => set({ ...o, ...v })} />
      <BoardPicker />
      <div className="row"><button className="primary">{t('startGame')}</button>{home && <a className="button" href="#/">{t('back')}</a>}</div>
    </form>
  )
}

/** Two people sharing one screen, or one against the computer. Needs no account and no internet. */
export default function LocalGame({ home = true }: { home?: boolean }) {
  const t = useT()
  const [g, set] = useState<Local | null>(() => { const saved = read<Local>(GAME); return saved && { ...saved, turnStarted: Date.now() } })
  const save = (n: Local | null) => { set(n); write(GAME, n) }
  const level = g?.options.computer

  // The computer plays Dark. Each thing it does takes a moment, so it can be followed.
  useEffect(() => {
    if (!g || !level || g.winner) return
    const [mine, its] = g.opening
    const act =
      g.phase === 'opening' ? (mine > 0 && its === 0 ? () => roll(g) : null)
      : g.phase === 'double' ? (g.turn === 1 ? () => answer(g, wouldTake(flip(g.board))) : null)
      : g.turn === 1 ? null
      : g.phase === 'choice' ? () => choose(g, false)
      : g.dice ? () => playSteps(g, choosePlay(seenBy(g.board, -1), g.dice!, level))
      : canDouble(g, g.options.cube) && level !== 'easy' && wouldDouble(flip(g.board)) ? () => offer(g)
      : () => roll(g)
    if (!act) return
    const timer = setTimeout(() => save(act()), g.dice ? 1200 : 900)
    return () => clearTimeout(timer)
  }, [g, level])

  if (!g) return <Setup home={home} onStart={o => { save(newMatch(o)); scrollTo(0, 0) }} />
  const names = level ? { white: t('you'), red: t(`computer_${level}`) } : { white: t('light'), red: t('dark') }
  const { matchTo, seconds, cube } = g.options
  const over = matchOver(g)
  const winner = g.winner === 1 ? names.white : names.red
  return (
    <Match board={g.board} turn={g.turn} dice={g.dice} phase={g.phase} opening={g.opening} turnNo={g.history.length} over={g.winner !== 0} won={!level || g.winner === 1} viewer={1} controls={level ? [1] : [1, -1]}
      names={names} history={g.history} matchTo={matchTo} score={g.score} crawford={g.crawford && cube} cubeOn={cube} cube={g.cube} cubeOwner={g.cubeOwner} mayDouble={canDouble(g, cube)}
      seconds={seconds} deadline={seconds ? g.turnStarted + seconds * 1000 : null} onTimeUp={() => save(timeUp(g))}
      onRoll={() => save(roll(g))} onChoose={again => save(choose(g, again))} onPlay={steps => save(playSteps(g, steps))}
      onDouble={() => save(offer(g))} onAnswer={take => save(answer(g, take))}
      tools={<Confirm plain label={t('endMatch')} ask={t('endMatchAsk')} onYes={() => save(null)} />}
      result={
        <div className="result">
          <h2>{level && g.winner === 1 ? t('youWin') : t('wins', winner)}</h2>
          <Points points={g.points} cube={g.cube} gaveUp={g.gaveUp} />
          {matchTo > 1 && <p>{over ? t('winsMatch') : t('matchScore')} {g.score.join(' – ')}</p>}
          <button className="primary" onClick={() => save(nextGame(g))}>{t(over ? 'again' : 'nextGame')}</button>
          <button onClick={() => save(null)}>{t('finishHere')}</button>
        </div>
      } />
  )
}

export function Points({ points, cube, gaveUp }: { points: number; cube: number; gaveUp: boolean }) {
  const t = useT()
  const kind = points / cube
  return <p>{kind === 3 ? 'Backgammon, ' : kind === 2 ? 'Gammon, ' : ''}{points === 1 ? t('onePoint') : t('nPoints', points)}{gaveUp && `, ${t('resigned')}`}</p>
}
