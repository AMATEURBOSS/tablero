import { useState, type FormEvent } from 'react'
import Board from './Board'
import { EMAIL_RESET } from './config'
import { START } from './engine'
import { useT } from './i18n'
import { ready, supabase } from './supabase'

export default function SignIn() {
  const t = useT()
  const invited = /^#\/(join|game)\//.test(location.hash)
  const [isNew, setNew] = useState(invited)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const email = String(f.get('email')).trim()
    const password = String(f.get('password'))
    setBusy(true)
    setMessage('')
    const { data, error } = isNew
      ? await supabase.auth.signUp({ email, password, options: { data: { name: String(f.get('name')).trim() } } })
      : await supabase.auth.signInWithPassword({ email, password })
    setBusy(false)
    if (error) setMessage(error.code === 'invalid_credentials' ? t('badLogin') : error.message || t('error'))
    else if (!data.session) setMessage(t('confirmEmail'))
  }
  const forgot = async (form: HTMLFormElement) => {
    const email = String(new FormData(form).get('email')).trim()
    if (!email) return setMessage(t('forgotEmail'))
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname })
    setMessage(error ? error.message : t('forgotSent'))
  }
  return (
    <div className="welcome">
      <div className="welcome-board" aria-hidden><Board board={START} viewer={1} dice={[{ n: 6, used: false }, { n: 5, used: false }]} /></div>
      <div className="welcome-form">
        <h1>Tablero</h1>
        <p className="tagline">{t('tagline')}</p>
        {invited && <p className="setup">{t('invited')}</p>}
        {ready ? (
          <form onSubmit={submit}>
            {isNew && <label>{t('name')}<input name="name" required maxLength={24} autoComplete="nickname" /></label>}
            <label>{t('email')}<input name="email" type="email" required autoComplete="email" /></label>
            <label>{t('password')}<input name="password" type="password" required minLength={6} autoComplete={isNew ? 'new-password' : 'current-password'} />
              {isNew && <small>{t('passwordHint')}</small>}</label>
            {message && <p className="error" role="alert">{message}</p>}
            <button className="primary" disabled={busy}>{t(isNew ? 'signUp' : 'signIn')}</button>
            <button type="button" className="plain" onClick={() => { setNew(!isNew); setMessage('') }}>{t(isNew ? 'haveAccount' : 'needAccount')}</button>
            {!isNew && (EMAIL_RESET ? <button type="button" className="plain" onClick={e => forgot(e.currentTarget.form!)}>{t('forgotButton')}</button> : <small>{t('forgot')}</small>)}
          </form>
        ) : <p className="setup">{t('notSetUp')}</p>}
        <p className="local"><a href="#/local">{t('local')}</a> <span>{t('localHint')}</span></p>
        <p className="local"><a href="#/learn">{t('learn')}</a></p>
      </div>
    </div>
  )
}
