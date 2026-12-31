/* "Your turn" notifications on this device. */
import { lang } from './i18n'
import { call } from './supabase'

export const pushWorks = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
/** iPhones and iPads only allow notifications once the game is on the Home Screen. */
export const needsHomeScreen = !pushWorks && /iPhone|iPad|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1

const current = async () => (pushWorks ? (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() ?? null : null)
const save = (s: PushSubscription) => {
  const { keys } = s.toJSON()
  return call('save_push', { address: s.endpoint, key: keys!.p256dh, secret: keys!.auth, language: lang.get() })
}

export const pushIsOn = async () => pushWorks && Notification.permission === 'granted' && Boolean(await current())

/** Call from a click: the browser asks for permission. Returns false if the person says no. */
export async function turnPushOn(): Promise<boolean> {
  if ((await Notification.requestPermission()) !== 'granted') return false
  await navigator.serviceWorker.register('./sw.js')
  const worker = await navigator.serviceWorker.ready
  const applicationServerKey = await call<string | null>('push_key')
  if (!applicationServerKey) throw new Error('push is not set up')
  await save(await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey }))
  return true
}
export async function turnPushOff() {
  const s = await current()
  if (!s) return
  await call('drop_push', { address: s.endpoint }).catch(() => {})
  await s.unsubscribe()
}
/** On start: this device now belongs to whoever is signed in, in their language. */
export async function refreshPush() {
  if (!pushWorks) return
  navigator.serviceWorker.addEventListener('message', e => { if (e.data?.open) location.hash = e.data.open })
  const s = await current()
  if (s) await save(s).catch(() => {})
}
