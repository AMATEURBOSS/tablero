import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import Share from './Share'
import { chosenGroup, useT } from './i18n'
import { call, supabase, type Group } from './supabase'

const openLobby = (group: string) => { chosenGroup.set(group); location.hash = '/' }

/** A button that asks once more before it does something that can't be taken back. */
function Confirm({ label, ask, onYes }: { label: string; ask: string; onYes: () => Promise<unknown> }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  if (!open) return <button onClick={() => setOpen(true)}>{label}</button>
  return (
    <div className="ask" role="group" aria-label={label}>
      <p>{ask}</p>
      <div className="row">
        <button autoFocus onClick={() => setOpen(false)}>{t('cancel')}</button>
        <button className="danger" disabled={busy} onClick={async () => { setBusy(true); try { await onYes() } finally { setBusy(false); setOpen(false) } }}>{t('yes')}</button>
      </div>
    </div>
  )
}

export function NewGroup({ first, reload }: { first?: boolean; reload: () => Promise<unknown> }) {
  const t = useT()
  const [error, setError] = useState(false)
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const group_name = String(new FormData(e.currentTarget).get('group')).trim()
    if (!group_name) return
    try {
      const id = await call<string>('create_group', { group_name })
      await reload()
      chosenGroup.set(id)
      location.hash = `/group/${id}`
    } catch { setError(true) }
  }
  return (
    <form className="note" onSubmit={submit}>
      <h2>{t(first ? 'firstGroup' : 'newGroup')}</h2>
      {first && <p>{t('firstGroupText')}</p>}
      <label>{t('groupName')}<input name="group" required maxLength={40} autoComplete="off" placeholder={t('groupHint')} /></label>
      {error && <p className="error" role="alert">{t('error')}</p>}
      <div className="row">
        <button className="primary">{t('createGroup')}</button>
        {!first && <a className="button" href="#/">{t('cancel')}</a>}
      </div>
    </form>
  )
}

/** Where an invitation link leads. */
export function JoinGroup({ code, reload }: { code: string; reload: () => Promise<unknown> }) {
  const t = useT()
  const [invite, setInvite] = useState<{ id: string; name: string; owner: string | null; member: boolean } | null>()
  const [error, setError] = useState(false)
  useEffect(() => {
    call<typeof invite>('group_invite', { code }).then(i => (i?.member ? openLobby(i.id) : setInvite(i ?? null)), () => setError(true))
  }, [code])
  const join = async () => {
    try {
      const id = await call<string>('join_group', { code })
      await reload()
      openLobby(id)
    } catch { setError(true) }
  }
  if (error) return <div className="note"><p className="error" role="alert">{t('error')}</p><a className="button" href="#/">{t('lobby')}</a></div>
  if (invite === undefined) return <p className="note">{t('loading')}</p>
  if (!invite) return <div className="note"><p>{t('badLink')}</p><a className="button" href="#/">{t('lobby')}</a></div>
  return (
    <div className="note">
      <h2>{t('joinGroupTitle', invite.name)}</h2>
      {invite.owner && <p>{t('joinGroupText', invite.owner)}</p>}
      <div className="row"><button className="primary" onClick={join}>{t('joinGroup')}</button><a className="button" href="#/">{t('cancel')}</a></div>
    </div>
  )
}

export function GroupPage({ group, me, reload }: { group: Group; me: string; reload: () => Promise<unknown> }) {
  const t = useT()
  const mine = group.owner === me
  const [members, setMembers] = useState<{ id: string; name: string }[]>([])
  const [renaming, setRenaming] = useState(false)
  const [message, setMessage] = useState<ReactNode>()

  const load = useCallback(async () => {
    const { data } = await supabase.from('group_members').select('player_id, profiles(name)').eq('group_id', group.id).order('joined_at')
    if (data) setMembers(data.map(m => ({ id: m.player_id as string, name: (m.profiles as unknown as { name: string } | null)?.name ?? '…' })))
  }, [group.id])
  useEffect(() => { load() }, [load])

  const act = async (name: string, args: Record<string, unknown> = {}, done?: string) => {
    setMessage(undefined)
    try {
      await call(name, { grp: group.id, ...args })
      if (done) setMessage(done)
    } catch { setMessage(<span className="error">{t('error')}</span>) }
    await Promise.all([reload(), load()])
  }
  const rename = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const group_name = String(new FormData(e.currentTarget).get('group')).trim()
    if (group_name) await act('rename_group', { group_name })
    setRenaming(false)
  }

  return (
    <div className="group">
      <div className="head">
        {renaming
          ? <form className="rename" onSubmit={rename}><input name="group" defaultValue={group.name} required maxLength={40} aria-label={t('groupName')} autoFocus /><button className="primary">{t('save')}</button></form>
          : <h1>{group.name}</h1>}
        <div className="row">
          {mine && !renaming && <button className="plain" onClick={() => setRenaming(true)}>{t('rename')}</button>}
          <a className="button" href="#/">{t('back')}</a>
        </div>
      </div>
      {message && <p role="status" className="message">{message}</p>}
      <div className="group-parts">
        <section className="card">
          <h2>{t('inviteToGroup')}</h2>
          <p>{t('inviteToGroupText', group.name)}</p>
          <Share key={group.invite_code} url={`${location.origin}${location.pathname}#/join/${group.invite_code}`} text={t('groupShareText', group.name)} />
        </section>
        <section>
          <h2>{t('members')}</h2>
          <ul className="games">
            {members.map(m => (
              <li key={m.id}>
                <div><strong>{m.name}</strong>{m.id === group.owner && <span>{t('owner')}</span>}</div>
                {mine && m.id !== me && <Confirm label={t('remove')} ask={t('removeAsk', m.name)} onYes={() => act('remove_member', { player: m.id })} />}
              </li>
            ))}
          </ul>
        </section>
        <section className="tools">
          {mine && <div><p>{t('resetText', group.name)}</p><Confirm label={t('reset')} ask={t('resetAsk', group.name)} onYes={() => act('reset_scores', {}, t('resetDone'))} /></div>}
          {mine && <div><p>{t('newLinkText')}</p><Confirm label={t('newLink')} ask={t('newLinkAsk')} onYes={() => act('new_invite_link', {}, t('newLinkDone'))} /></div>}
          <div>
            <Confirm label={t('leave')} ask={t(members.length === 1 ? 'leaveLastAsk' : 'leaveAsk', group.name)}
              onYes={async () => { await call('leave_group', { grp: group.id }); location.hash = '/'; await reload() }} />
          </div>
        </section>
      </div>
    </div>
  )
}
