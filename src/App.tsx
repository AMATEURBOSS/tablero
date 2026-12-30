import { useCallback, useEffect, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import LocalGame from './LocalGame'
import Lobby from './Lobby'
import OnlineGame from './OnlineGame'
import SignIn from './SignIn'
import { lang, useT } from './i18n'
import { ready, supabase, type Profile } from './supabase'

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
  useEffect(() => { if (me) loadPeople() }, [me, loadPeople])
  const names = (id: string | null) => {
    if (!id) return t('player')
    const n = people.get(id)
    // Someone new joined since the list was read.
    if (!n && people.size && !asked.current.has(id)) { asked.current.add(id); setTimeout(loadPeople) }
    return n ?? '…'
  }

  const game = hash.match(/^#\/game\/([0-9a-f-]{36})$/)?.[1]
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
          : <Lobby me={me} names={names} />}
      </main>
    </>
  )
}
