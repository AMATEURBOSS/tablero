import { useCallback, useEffect, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { GroupPage, JoinGroup, NewGroup } from './Groups'
import LocalGame from './LocalGame'
import Lobby from './Lobby'
import OnlineGame from './OnlineGame'
import SignIn from './SignIn'
import { chosenGroup, lang, useT } from './i18n'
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

  useEffect(() => { document.documentElement.lang = l }, [l])
  useEffect(() => {
    if (!ready) return
    const { data } = supabase.auth.onAuthStateChange((_, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  const me = session?.user.id
  const loadPeople = useCallback(async () => {
    const { data } = await supabase.from('profiles').select('id, name')
    if (data) setPeople(new Map((data as Profile[]).map(p => [p.id, p.name])))
  }, [])
  const loadGroups = useCallback(async () => {
    const { data } = await supabase.from('groups').select('id, name, owner, invite_code').order('created_at')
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
          {me && <span className="who">{names(me)}</span>}
          {me && <button className="plain" onClick={() => supabase.auth.signOut()}>{t('signOut')}</button>}
        </nav>
      </header>
      <main>
        {local ? <LocalGame />
          : session === undefined ? <p className="note">{t('loading')}</p>
          : !me ? <SignIn />
          : game ? <OnlineGame key={game} id={game} me={me} names={names} />
          : code ? <JoinGroup key={code} code={code} reload={loadGroups} />
          : !groups ? <p className="note">{t('loading')}</p>
          : !group || hash === '#/new-group' ? <NewGroup first={!group} reload={loadGroups} />
          : page ? <GroupPage key={page.id} group={page} me={me} reload={loadGroups} />
          : <Lobby me={me} names={names} group={group} groups={groups} />}
      </main>
    </>
  )
}
