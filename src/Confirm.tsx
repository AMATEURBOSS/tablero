import { useState } from 'react'
import { useT } from './i18n'

/** A button that asks once more before it does something that can't be taken back. */
export default function Confirm({ label, ask, onYes, plain }: { label: string; ask: string; onYes: () => unknown; plain?: boolean }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  if (!open) return <button type="button" className={plain ? 'plain' : ''} onClick={() => setOpen(true)}>{label}</button>
  return (
    <div className="ask" role="group" aria-label={label}>
      <p>{ask}</p>
      <div className="row">
        <button type="button" autoFocus onClick={() => setOpen(false)}>{t('cancel')}</button>
        <button type="button" className="danger" disabled={busy} onClick={async () => { setBusy(true); try { await onYes() } finally { setBusy(false); setOpen(false) } }}>{t('yes')}</button>
      </div>
    </div>
  )
}
