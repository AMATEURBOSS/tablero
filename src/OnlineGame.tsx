import { useCallback, useEffect, useRef, useState } from 'react'
import Match from './Match'
import Share from './Share'
import type { Side, Step } from './engine'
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

  const accept = useCallback((row: GameRow) => {
    // Updates can arrive out of order: never step back to an older one.
    if (row.updated_at < newest.current) return
    newest.current = row.updated_at
    setG(row)
  }, [])
  const load = useCallback(async () => {
    const [game, log] = await Promise.all([
      supabase.from('games').select('*').eq('id', id).maybeSingle(),
      supabase.from('moves').select('n, side, dice, steps').eq('game_id', id).order('n'),
    ])
    if (game.error || log.error) return setLive(false)
    setMoves(old => (log.data.length >= old.length ? (log.data as MoveRow[]) : old))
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
    const channel = supabase
      .channel(`game-${id}`, { config: { presence: { key: me } } })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'games', filter: `id=eq.${id}` }, load)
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
  return (
    <Match key={id} board={g.board} turn={g.turn} dice={g.dice} phase={g.phase} opening={g.opening} turnNo={g.move_count} over={g.status === 'finished'}
      viewer={side || 1} controls={side ? [side] : []}
      names={{ white: names(g.white), red: names(g.black) }}
      online={{ white: here.has(g.white!), red: here.has(g.black!) }}
      history={moves} notice={error || (live ? '' : t('reconnect'))}
      onRoll={() => act(() => call('roll_dice', { gid: id }))}
      onChoose={again => act(() => call('choose_opening', { gid: id, again }))}
      onPlay={(steps: Step[]) => act(() => call('play_move', { gid: id, steps }))}
      onResign={side ? () => act(() => call('resign_game', { gid: id })) : undefined}
      result={
        <div className="result">
          <h2>{g.winner === me ? t('youWin') : t('wins', turnPlayer)}</h2>
          <p>{t(g.points === 3 ? 'backgammon' : g.points === 2 ? 'gammon' : 'single')}{g.resigned && `, ${t('resigned')}`}</p>
          {side !== 0 && <button className="primary" onClick={() => act(async () => go(await call<string>('rematch', { gid: id, open_roll: true })))}>{t(g.rematch_id ? 'joinRematch' : 'rematch')}</button>}
          <a className="button" href="#/">{t('lobby')}</a>
          {error && <p className="error" role="alert">{error}</p>}
        </div>
      } />
  )
}
