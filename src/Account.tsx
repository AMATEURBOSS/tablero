import { useEffect, useState, type FormEvent } from 'react'
import { BoardPicker } from './Options'
import { sound, useT, voices } from './i18n'
import { needsHomeScreen, pushIsOn, pushWorks, turnPushOff, turnPushOn } from './push'
import { moments, say } from './sound'
import { supabase } from './supabase'

export function PushSwitch({ compact }: { compact?: boolean }) {
  const t = useT()
  const [on, setOn] = useState<boolean>()
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { pushIsOn().then(setOn) }, [])
  const change = async () => {
    setBusy(true)
    setNote('')
    try {
      if (on) { await turnPushOff(); setOn(false) }
      else if (await turnPushOn()) setOn(true)
      else setNote(t('pushBlocked'))
    } catch { setNote(t('error')) }
    setBusy(false)
  }
  if (on === undefined || (compact && (on || (!pushWorks && !needsHomeScreen)))) return null
  return (
    <div className={compact ? 'push-hint' : ''}>
      <p>{t(needsHomeScreen ? 'pushIos' : !pushWorks ? 'pushNo' : on ? 'pushOn' : 'pushOff')}</p>
      {pushWorks && <button type="button" disabled={busy} onClick={change}>{t(on ? 'pushStop' : 'pushStart')}</button>}
      {note && <p className="error" role="alert">{note}</p>}
    </div>
  )
}

function Sounds() {
  const t = useT()
  const on = sound.use()
  const funny = voices.use()
  return (
    <div>
      <p>{t('soundsText')}</p>
      <label className="check"><input type="checkbox" checked={on === 'on'} onChange={e => sound.set(e.target.checked ? 'on' : 'off')} /><span>{t('sound')}</span></label>
      {on === 'on' && <label className="check"><input type="checkbox" checked={funny === 'on'} onChange={e => voices.set(e.target.checked ? 'on' : 'off')} /><span>{t('voices')}</span></label>}
      {on === 'on' && funny === 'on' && <><p>{t('tryIt')}</p><div className="row">{moments.map(m => <button key={m} type="button" className="small" onClick={() => say(m)}>{t(`sound_${m}`)}</button>)}</div></>}
    </div>
  )
}

export function Password() {
  const t = useT()
  const [note, setNote] = useState<{ ok: boolean; text: string }>()
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget
    const { error } = await supabase.auth.updateUser({ password: String(new FormData(form).get('password')) })
    setNote(error ? { ok: false, text: error.message } : { ok: true, text: t('passwordSaved') })
    if (!error) form.reset()
  }
  return (
    <form onSubmit={submit}>
      <label>{t('newPassword')}<input name="password" type="password" required minLength={6} autoComplete="new-password" /><small>{t('passwordHint')}</small></label>
      <button>{t('save')}</button>
      {note && <p className={note.ok ? 'message' : 'error'} role="status">{note.text}</p>}
    </form>
  )
}

export default function Account({ me, name, reload }: { me: string; name: string; reload: () => Promise<unknown> }) {
  const t = useT()
  const [saved, setSaved] = useState('')
  const rename = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const value = String(new FormData(e.currentTarget).get('name')).trim()
    if (!value) return
    const { error } = await supabase.from('profiles').update({ name: value }).eq('id', me)
    setSaved(t(error ? 'error' : 'saved'))
    await reload()
  }
  return (
    <div className="group account">
      <div className="head"><h1>{t('account')}</h1><a className="button" href="#/">{t('back')}</a></div>
      <div className="group-parts">
        <section>
          <h2>{t('notifications')}</h2>
          <PushSwitch />
        </section>
        <section>
          <h2>{t('sounds')}</h2>
          <Sounds />
        </section>
        <section><BoardPicker /></section>
        <section>
          <form key={name} onSubmit={rename}><label>{t('name')}<input name="name" defaultValue={name} required maxLength={24} /></label><button>{t('save')}</button>{saved && <p className="message" role="status">{saved}</p>}</form>
        </section>
        <section><Password /></section>
      </div>
      <button className="plain" onClick={async () => { await turnPushOff().catch(() => {}); await supabase.auth.signOut(); location.hash = '/' }}>{t('signOut')}</button>
    </div>
  )
}
