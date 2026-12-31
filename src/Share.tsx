import { useState } from 'react'
import { useT } from './i18n'

/** A link to send: straight into WhatsApp, or copied. */
export default function Share({ url, text }: { url: string; text: string }) {
  const t = useT()
  const [copied, setCopied] = useState(false)
  return (
    <div className="share">
      <input readOnly value={url} aria-label={t('link')} onFocus={e => e.target.select()} />
      <div className="row">
        <a className="button primary" href={`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`} target="_blank" rel="noopener noreferrer">{t('whatsapp')}</a>
        <button onClick={() => navigator.clipboard.writeText(url).then(() => setCopied(true), () => {})}>{t(copied ? 'copied' : 'copy')}</button>
      </div>
    </div>
  )
}
