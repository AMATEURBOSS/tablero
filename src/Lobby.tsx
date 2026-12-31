import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { PushSwitch } from './Account'
import OptionFields, { useTimeLabel } from './Options'
import type { Options } from './flow'
import { chosenGroup, lang, useT } from './i18n'
import { call, supabase, type GameRow, type Champion, type Group, type HeadToHead, type Score } from './supabase'

export default function Lobby({ me, names, group, groups }: { me: string; names: (id: string | null) => string; group: Group; groups: Group[] }) {
  const t = useT()
  const [all, setAll] = useState<GameRow[]>()
  const [scores, setScores] = useState<Score[]>([])
  const [error, setError] = useState(false)
  const [finished, setFinished] = useState<GameRow[]>([])
  const [records, setRecords] = useState<HeadToHead[]>([])
  const [champions, setChampions] = useState<Champion[]>([])
  const [options, setOptions] = useState<Options | null>(null)
  const timeLabel = useTimeLabel()

  // A group that was never reset has no date here (it is stored as minus infinity).
  const since = Number.isNaN(Date.parse(group.score_from)) ? '1970-01-01' : group.score_from
  const load = useCallback(async () => {
    const [g, s, f, h, c] = await Promise.all([
      supabase.from('games').select('*').in('status', ['waiting', 'active']).order('updated_at', { ascending: false }).limit(200),
      supabase.from('leaderboard').select('*').eq('group_id', group.id).order('points', { ascending: false }).order('losses').limit(100),
      supabase.from('games').select('*').eq('group_id', group.id).eq('status', 'finished').gt('updated_at', since).order('updated_at', { ascending: false }).limit(8),
      supabase.from('head_to_head').select('them, wins, losses, points_for, points_against').eq('group_id', group.id).eq('me', me),
      supabase.from('champions').select('month, winner, points').eq('group_id', group.id).order('month', { ascending: false }).limit(12),
    ])
    setError(Boolean(g.error || s.error))
    if (f.data) setFinished(f.data as GameRow[])
    if (h.data) setRecords(h.data as HeadToHead[])
    if (c.data) setChampions(c.data as Champion[])
    if (g.data) setAll(g.data as GameRow[])
    if (s.data) setScores((s.data as Score[]).filter(r => r.wins + r.losses > 0))
  }, [group.id, since, me])

  useEffect(() => { setScores([]); setFinished([]); setRecords([]); setChampions([]) }, [group.id])
  useEffect(() => {
    call('close_idle_games').catch(() => {}).then(load)
    // Many moves can arrive together; one refresh is enough for all of them.
    let timer: ReturnType<typeof setTimeout> | undefined
    const soon = () => { timer ??= setTimeout(() => { timer = undefined; load() }, 800) }
    const channel = supabase.channel('lobby').on('postgres_changes', { event: '*', schema: 'public', table: 'games' }, soon).subscribe()
    const wake = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', wake)
    return () => {
      clearTimeout(timer)
      supabase.removeChannel(channel)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [load])

  const act = async (f: () => Promise<string>) => {
    try { location.hash = `/game/${await f()}` } catch { setError(true); load() }
  }
  const last = (): Options => { try { return { matchTo: 1, cube: false, seconds: null, ...JSON.parse(localStorage.getItem('tablero-options')!) } } catch { return { matchTo: 1, cube: false, seconds: null } } }
  const create = (e: FormEvent) => {
    e.preventDefault()
    if (!options) return
    try { localStorage.setItem('tablero-options', JSON.stringify(options)) } catch { /* private mode */ }
    act(() => call<string>('create_game', { grp: group.id, points_to: options.matchTo, with_cube: options.cube, seconds: options.seconds, ...(options.cube && options.cubeFree ? { either_doubles: true } : {}) }))
  }
  const about = (g: GameRow) => [g.match_to > 1 && t('toPoints', g.match_to), g.turn_limit && t('perTurn', timeLabel(g.turn_limit)), g.cube_on && t(g.cube_free ? 'cubeFree' : 'cube')].filter(Boolean).join(', ')
  const games = all?.filter(g => g.group_id === group.id)
  const isMine = (g: GameRow) => [g.white, g.black, g.created_by, g.invited].includes(me)
  const mine = games?.filter(isMine) ?? []
  const waiting = games?.filter(g => !isMine(g) && g.status === 'waiting' && !g.invited) ?? []
  const others = games?.filter(g => !isMine(g) && g.status === 'active') ?? []
  const myTurn = (g: GameRow) => g.status === 'active' && (g.phase === 'double'
    ? (g.turn === 1 ? g.black : g.white) === me
    : g.phase === 'opening'
    ? g.opening[0] === g.opening[1] || g.opening[g.white === me ? 0 : 1] === 0
    : (g.turn === 1 ? g.white : g.black) === me)
  const asksMe = (g: GameRow) => g.status === 'waiting' && g.invited === me
  const needsMe = (id: string) => all?.filter(g => g.group_id === id && isMine(g) && (myTurn(g) || asksMe(g))).length ?? 0

  return (
    <>
    <nav className="groups" aria-label="Tablero">
      {groups.map(g => {
        const n = g.id === group.id ? 0 : needsMe(g.id)
        return <button key={g.id} aria-pressed={g.id === group.id} onClick={() => chosenGroup.set(g.id)}>{g.name}{n > 0 && <b title={t('yourTurn')}>{n}</b>}</button>
      })}
      <a href="#/new-group">{t('newGroup')}</a>
    </nav>
    <div className="lobby">
      <section>
        <div className="head"><h2>{t('yourGames')}</h2><button className="primary" aria-expanded={options !== null} onClick={() => setOptions(options ? null : last())}>{t('newGame')}</button></div>
        {options && (
          <form className="new-game" onSubmit={create}>
            <OptionFields value={options} onChange={setOptions} />
            <div className="row"><button className="primary">{t('createGame')}</button><button type="button" onClick={() => setOptions(null)}>{t('cancel')}</button></div>
          </form>
        )}
        {error && <p className="error" role="alert">{t('error')}</p>}
        {games && !mine.length && <p className="quiet">{t('noGames')}</p>}
        <ul className="games">
          {[...mine].sort((a, b) => Number(myTurn(b) || asksMe(b)) - Number(myTurn(a) || asksMe(a))).map(g => {
            const opp = names(g.white === me ? g.black : g.white)
            return (
              <li key={g.id} className={myTurn(g) || asksMe(g) ? 'now' : ''}>
                <div>
                  <strong>{g.status === 'active' ? opp : asksMe(g) ? t('rematchFrom', names(g.created_by)) : g.invited ? t('waitingFor', names(g.invited)) : t('waitingAnyone')}</strong>
                  {g.status === 'active' && <span>{myTurn(g) ? t('yourTurn') : t('theirTurn', opp)}{g.match_to > 1 && ` (${g.score[g.white === me ? 0 : 1]} – ${g.score[g.white === me ? 1 : 0]})`}</span>}
                </div>
                {asksMe(g)
                  ? <button className="primary" onClick={() => act(() => call<string>('join_game', { gid: g.id, open_roll: true }))}>{t('join')}</button>
                  : <a className={`button${myTurn(g) ? ' primary' : ''}`} href={`#/game/${g.id}`}>{t('open')}</a>}
              </li>
            )
          })}
        </ul>
        {waiting.length > 0 && <>
          <h2>{t('openGames')}</h2>
          <ul className="games">{waiting.map(g => (
            <li key={g.id}><div><strong>{names(g.created_by)}</strong>{about(g) && <span>{about(g)}</span>}</div>
              <button className="primary" onClick={() => act(() => call<string>('join_game', { gid: g.id, open_roll: true }))}>{t('join')}</button></li>
          ))}</ul>
        </>}
        {others.length > 0 && <>
          <h2>{t('watch')}</h2>
          <ul className="games">{others.map(g => (
            <li key={g.id}><div><strong>{names(g.white)} – {names(g.black)}</strong></div><a className="button" href={`#/game/${g.id}`}>{t('watchGame')}</a></li>
          ))}</ul>
        </>}
        <PushSwitch compact />
        {finished.length > 0 && <>
          <h2>{t('finished')}</h2>
          <ul className="games small">{finished.map(g => (
            <li key={g.id}><div><strong>{names(g.winner)}</strong><span>{t('beat', names(g.winner === g.white ? g.black : g.white), g.points ?? 0)}</span></div><a className="button" href={`#/game/${g.id}`}>{t('open')}</a></li>
          ))}</ul>
        </>}
        <p className="local"><a href="#/local">{t('local')}</a> <span className="quiet">{t('localHint')}</span></p>
        <p className="local"><a href="#/learn">{t('learn')}</a></p>
      </section>
      <section className="side">
      <a className="button invite" href={`#/group/${group.id}`}>{t('invitePeople')}</a>
      <div className="scores">
        <h2>{t(group.seasons ? 'season' : 'scores')}</h2>
        {scores.length ? (
          <table>
            <thead><tr><th>{t('player')}</th><th>{t('points')}</th><th>{t('wl')}</th><th>{t('gammons')}</th></tr></thead>
            <tbody>{scores.map(r => <tr key={r.id} className={r.id === me ? 'me' : ''}><td>{r.name}</td><td><strong>{r.points}</strong></td><td>{r.wins}–{r.losses}</td><td>{r.gammons}</td></tr>)}</tbody>
          </table>
        ) : <p className="quiet">{t('noScores')}</p>}
      </div>
      {records.length > 0 && <div>
        <h2>{t('records')}</h2>
        <ul className="records">{records.map(r => <li key={r.them}><strong>{names(r.them)}</strong><span>{r.wins}–{r.losses}</span><span className="quiet">{t('pointsVs', r.points_for, r.points_against)}</span></li>)}</ul>
      </div>}
      {champions.length > 0 && <div>
        <h2>{t('champions')}</h2>
        <ul className="records">{champions.map(c => <li key={c.month}><strong>{names(c.winner)}</strong><span>{new Date(`${c.month}-15`).toLocaleDateString(lang.get(), { month: 'long', year: 'numeric' })}</span><span className="quiet">{t('nPoints', c.points)}</span></li>)}</ul>
      </div>}
      </section>
    </div>
    </>
  )
}
