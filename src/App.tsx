import { useCallback, useEffect, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import Account, { Password } from './Account'
import { GroupPage, JoinGroup, NewGroup } from './Groups'
import Learn from './Learn'
import LocalGame from './LocalGame'
import Lobby from './Lobby'
import OnlineGame from './OnlineGame'
import SignIn from './SignIn'
import { board, chosenGroup, lang, useT } from './i18n'
import { refreshPush } from './push'
import { ready, supabase, type Group, type Profile } from './supabase'

const preview = import.meta.env.MODE === 'demo'
const useHash = () => {
  const [h, set] = useState(location.hash)
  useEffect(() => {
    const f = () => set(location.hash)
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, [])
  return h
}

export default function App() {
  const t = useT()
  const l = lang.use()
  const hash = useHash()
  const [session, setSession] = useState<Session | null | undefined>(ready ? undefined : null)
  const [people, setPeople] = useState<Map<string, string>>(new Map())
  const [groups, setGroups] = useState<Group[]>()
  const chosen = chosenGroup.use()
  const asked = useRef(new Set<string>())

  const style = board.use()
  useEffect(() => { scrollTo(0, 0) }, [hash])
  useEffect(() => { document.documentElement.lang = l }, [l])
  useEffect(() => {
    document.documentElement.dataset.board = style
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--wall').trim())
  }, [style])
  useEffect(() => {
    if (!ready) return
    // The link in a password email comes back with a session in the address.
    const back = new URLSearchParams(location.hash.slice(1))
    if (back.get('access_token') && back.get('refresh_token')) {
      supabase.auth.setSession({ access_token: back.get('access_token')!, refresh_token: back.get('refresh_token')! })
      history.replaceState(null, '', location.pathname)
      location.hash = back.get('type') === 'recovery' ? '/new-password' : '/'
    }
    const { data } = supabase.auth.onAuthStateChange((_, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  const me = session?.user.id
  const loadPeople = useCallback(async () => {
    const { data } = await supabase.from('profiles').select('id, name')
    if (data) setPeople(new Map((data as Profile[]).map(p => [p.id, p.name])))
  }, [])
  const loadGroups = useCallback(async () => {
    const { data } = await supabase.from('groups').select('id, name, owner, invite_code, score_from, seasons').order('created_at')
    if (data) setGroups(data as Group[])
    await loadPeople()
  }, [loadPeople])
  // Joining a game can add a group, so look again whenever the page changes.
  useEffect(() => { if (me) loadGroups(); else setGroups(undefined) }, [me, hash, loadGroups])
  const names = (id: string | null) => {
    if (!id) return t('player')
    const n = people.get(id)
    // Someone new joined since the list was read.
    if (!n && people.size && !asked.current.has(id)) { asked.current.add(id); setTimeout(loadPeople) }
    return n ?? '…'
  }

  const game = hash.match(/^#\/game\/([0-9a-f-]{36})$/)?.[1]
  useEffect(() => { if (me) refreshPush() }, [me])

  const code = hash.match(/^#\/join\/([0-9a-z]+)$/)?.[1]
  const page = groups?.find(g => hash === `#/group/${g.id}`)
  const group = groups?.find(g => g.id === chosen) ?? groups?.[0]
  const local = hash === '#/local' || preview
  return (
    <>
      <header>
        <a className="logo" href={preview ? '#' : '#/'}>Tablero</a>
        <nav>
          <button className="plain" lang={l === 'es' ? 'en' : 'es'} onClick={() => lang.set(l === 'es' ? 'en' : 'es')}>{l === 'es' ? 'English' : 'Español'}</button>
          {me && <a className="button plain who" href="#/account">{names(me)}</a>}
        </nav>
      </header>
      <main>
        {hash === '#/learn' ? <Learn />
          : local ? <LocalGame home={!preview} />
          : session === undefined ? <p className="note">{t('loading')}</p>
          : !me ? <SignIn />
          : game ? <OnlineGame key={game} id={game} me={me} names={names} />
          : hash === '#/account' ? <Account me={me} name={people.get(me) ?? ''} reload={loadPeople} />
          : hash === '#/new-password' ? <div className="note"><Password /><a className="button" href="#/">{t('lobby')}</a></div>
          : code ? <JoinGroup key={code} code={code} reload={loadGroups} />
          : !groups ? <p className="note">{t('loading')}</p>
          : !group || hash === '#/new-group' ? <NewGroup first={!group} reload={loadGroups} />
          : page ? <GroupPage key={page.id} group={page} me={me} reload={loadGroups} />
          : <Lobby me={me} names={names} group={group} groups={groups} />}
      </main>
    </>
  )
}
