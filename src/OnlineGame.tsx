import { useCallback, useEffect, useRef, useState } from 'react'
import Chat, { type Message } from './Chat'
import { Points } from './LocalGame'
import Match from './Match'
import { useTimeLabel } from './Options'
import Replay from './Replay'
import Share from './Share'
import type { Side, Step } from './engine'
import { canDouble } from './flow'
import { chosenGroup, useT } from './i18n'
import { call, supabase, type GameRow, type MoveRow } from './supabase'

export default function OnlineGame({ id, me, names }: { id: string; me: string; names: (id: string | null) => string }) {
  const t = useT()
  const [g, setG] = useState<GameRow | null | undefined>()
  const [moves, setMoves] = useState<MoveRow[]>([])
  const [here, setHere] = useState<Set<string>>(new Set())
  const [live, setLive] = useState(true)
  const [error, setError] = useState('')
  const [invite, setInvite] = useState<{ host: string; group: string } | null>(null)
  const newest = useRef('')
  const [messages, setMessages] = useState<Message[]>([])
  const [said, setSaid] = useState<Message | null>(null)
  const [replaying, setReplaying] = useState(false)
  // How far this device's clock is ahead of the server's.
  const [ahead, setAhead] = useState(0)
  const timeLabel = useTimeLabel()

  const accept = useCallback((row: GameRow) => {
    // Updates can arrive out of order: never step back to an older one.
    if (row.updated_at < newest.current) return
    newest.current = row.updated_at
    setG(row)
  }, [])
  const load = useCallback(async () => {
    const [game, log, chat] = await Promise.all([
      supabase.from('games').select('*').eq('id', id).maybeSingle(),
      supabase.from('moves').select('n, side, dice, steps').eq('game_id', id).order('n'),
      supabase.from('messages').select('id, player_id, body').eq('game_id', id).order('id'),
    ])
    if (game.error || log.error) return setLive(false)
    setMoves(old => (log.data.length >= old.length ? (log.data as MoveRow[]) : old))
    if (chat.data) setMessages(chat.data)
    if (game.data) accept(game.data as GameRow)
    else {
      // Not visible: perhaps an invitation into a group this player isn't in yet.
      setInvite(await call<typeof invite>('game_invite', { gid: id }).catch(() => null))
      setG(null)
    }
  }, [id, accept])

  useEffect(() => {
    newest.current = ''
    setG(undefined)
    setMoves([])
    load()
    const asked = Date.now()
    call<string>('server_now').then(now => setAhead((asked + Date.now()) / 2 - Date.parse(now)), () => {})
    const channel = supabase
      .channel(`game-${id}`, { config: { presence: { key: me } } })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'games', filter: `id=eq.${id}` }, load)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `game_id=eq.${id}` }, load)
      .on('presence', { event: 'sync' }, () => setHere(new Set(Object.keys(channel.presenceState()))))
      .subscribe(status => {
        setLive(status === 'SUBSCRIBED')
        if (status === 'SUBSCRIBED') { channel.track({}); load() }
      })
    // Phones pause pages in the background, so catch up when this one comes back, and every so often.
    const wake = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('online', wake)
    const timer = setInterval(wake, 20000)
    return () => {
      supabase.removeChannel(channel)
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('online', wake)
      clearInterval(timer)
    }
  }, [id, me, load])

  // Going back leads to the lobby of the group this game belongs to.
  useEffect(() => { if (g?.group_id) chosenGroup.set(g.group_id) }, [g?.group_id])

  // The latest message shows beside the player's name for a few seconds.
  const last = messages[messages.length - 1]
  const heard = useRef<number | null>(null)
  useEffect(() => {
    if (g === undefined) return
    const fresh = heard.current !== null && last && last.id > heard.current
    heard.current = last?.id ?? 0
    if (!fresh) return
    setSaid(last)
    const timer = setTimeout(() => setSaid(null), 6000)
    return () => clearTimeout(timer)
  }, [last?.id, g === undefined])

  const act = async (f: () => Promise<unknown>) => {
    setError('')
    try { await f() } catch (e) { setError(/cannot_join/.test((e as Error).message) ? t('cannotJoin') : t('error')) }
    await load()
  }
  const go = (gid: string) => { location.hash = `/game/${gid}` }

  if (g === undefined) return <p className="note">{live ? t('loading') : t('reconnect')}</p>
  const join = () => act(() => call('join_game', { gid: id, open_roll: true }))
  if (g === null && invite)
    return (
      <div className="note">
        <h2>{t('invitesYou', invite.host)}</h2>
        <p>{t('alsoJoins', invite.group)}</p>
        <button className="primary" onClick={join}>{t('join')}</button>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    )
  if (g === null || g.status === 'expired')
    return <div className="note"><p>{t(g ? 'expired' : 'notFound')}</p><a className="button primary" href="#/">{t('lobby')}</a></div>

  if (g.status === 'waiting') {
    const host = g.created_by === me
    const canJoin = !host && (!g.invited || g.invited === me)
    return (
      <div className="note">
        {host ? (
          <>
            <h2>{g.invited ? t('waitingFor', names(g.invited)) : t('inviteTitle')}</h2>
            {!g.invited && <p>{t('inviteText')}</p>}
            <p className="quiet">{g.match_to > 1 ? t('toPoints', g.match_to) : t('oneGame')}{g.turn_limit && `, ${t('perTurn', timeLabel(g.turn_limit))}`}{g.cube_on && `, ${t('cube').toLowerCase()}`}{g.cube_free && `, ${t('cubeFree').toLowerCase()}`}</p>
            {!g.invited && <Share url={location.href} text={t('shareText')} />}
            <div className="row">
              <button onClick={() => act(() => call('cancel_game', { gid: id })).then(() => { location.hash = '/' })}>{t('cancel')}</button>
            </div>
          </>
        ) : (
          <>
            <h2>{t('waitingFor', canJoin ? t('player') : names(g.invited))}</h2>
            <p>{names(g.created_by)}</p>
            {canJoin && <button className="primary" onClick={join}>{t('join')}</button>}
          </>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    )
  }

  const side: Side | 0 = g.white === me ? 1 : g.black === me ? -1 : 0
  const turnPlayer = names(g.winner)
  const white = names(g.white)
  const red = names(g.black)
  const matchOver = Math.max(...g.score) >= g.match_to
  if (replaying) return <Replay moves={moves} names={{ white, red }} viewer={side || 1} onClose={() => setReplaying(false)} />
  return (
    <Match key={id} board={g.board} turn={g.turn} dice={g.dice} phase={g.phase} opening={g.opening} turnNo={g.move_count} over={g.status === 'finished'} won={!side || g.winner === me}
      viewer={side || 1} controls={side ? [side] : []}
      names={{ white, red }}
      matchTo={g.match_to} score={g.score} crawford={g.crawford && g.cube_on} cubeOn={g.cube_on} cube={g.cube} cubeOwner={g.cube_owner}
      mayDouble={canDouble({ ...g, cubeOwner: g.cube_owner, winner: g.winner ? 1 : 0 }, g.cube_on)}
      onDouble={() => act(() => call('offer_double', { gid: id }))} onAnswer={take => act(() => call('answer_double', { gid: id, take }))}
      seconds={g.turn_limit} deadline={g.turn_limit && Date.parse(g.turn_started) + ahead + g.turn_limit * 1000}
      onTimeUp={() => { if (side) act(() => call('time_up', { gid: id })) }}
      says={said ? { [said.player_id === g.white ? 'white' : 'red']: said.body } : undefined}
      chat={<Chat messages={messages} me={me} names={names} onSend={side ? text => act(() => call('send_message', { gid: id, message: text })) : undefined} />}
      online={{ white: here.has(g.white!), red: here.has(g.black!) }}
      history={moves} notice={error || (live ? '' : t('reconnect'))}
      onRoll={() => act(() => call('roll_dice', { gid: id }))}
      onChoose={again => act(() => call('choose_opening', { gid: id, again }))}
      onPlay={(steps: Step[]) => act(() => call('play_move', { gid: id, steps }))}
      onResign={side ? () => act(() => call('resign_game', { gid: id })) : undefined}
      result={
        <div className="result">
          <h2>{g.winner === me ? t('youWin') : t('wins', turnPlayer)}</h2>
          <Points points={g.points ?? 0} cube={g.cube} gaveUp={g.resigned} />
          {g.match_to > 1 && <p>{matchOver ? t('winsMatch') : t('matchScore')} {white} {g.score[0]} – {g.score[1]} {red}</p>}
          {side !== 0 && (matchOver
            ? <button className="primary" onClick={() => act(async () => go(await call<string>('rematch', { gid: id, open_roll: true })))}>{t(g.rematch_id ? 'joinRematch' : 'rematch')}</button>
            : <button className="primary" onClick={() => act(async () => go(await call<string>('next_game', { gid: id })))}>{t('nextGame')}</button>)}
          {moves.length > 0 && <button onClick={() => setReplaying(true)}>{t('replay')}</button>}
          <a className="button" href="#/">{t('lobby')}</a>
          {error && <p className="error" role="alert">{error}</p>}
        </div>
      } />
  )
}
