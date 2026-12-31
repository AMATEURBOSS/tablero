import { useEffect, useRef, type FormEvent } from 'react'
import { useT } from './i18n'

export type Message = { id: number; player_id: string; body: string }
const quick = ['👏', '😂', '😮', '🔥', '🍀', '👍']

export default function Chat({ messages, me, names, onSend }: { messages: Message[]; me: string; names: (id: string) => string; onSend?: (text: string) => void }) {
  const t = useT()
  const list = useRef<HTMLOListElement>(null)
  useEffect(() => { list.current?.scrollTo(0, list.current.scrollHeight) }, [messages.length])
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const text = String(new FormData(e.currentTarget).get('text')).trim()
    if (text) onSend?.(text)
    e.currentTarget.reset()
  }
  if (!onSend && !messages.length) return null
  return (
    <section className="chat">
      <h2>{t('chat')}</h2>
      {messages.length > 0 && <ol ref={list}>{messages.map(m => <li key={m.id} className={m.player_id === me ? 'mine' : ''}><b>{names(m.player_id)}</b> {m.body}</li>)}</ol>}
      {onSend && <>
        <div className="quick">{quick.map(q => <button key={q} type="button" onClick={() => onSend(q)}>{q}</button>)}</div>
        <form onSubmit={submit}><input name="text" maxLength={200} autoComplete="off" aria-label={t('message')} placeholder={t('message')} /><button>{t('sendMessage')}</button></form>
      </>}
    </section>
  )
}
