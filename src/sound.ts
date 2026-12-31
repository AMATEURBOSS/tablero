import { sound, voices } from './i18n'

/** The moments that can have their own sounds. Each one is a folder in src/sounds. */
export const moments = ['capture', 'captured', 'pair', 'double', 'win', 'lose'] as const
export type Moment = (typeof moments)[number]

// Every audio file in those folders, found when the site is built.
const files = import.meta.glob<string>('./sounds/*/*.{mp3,m4a,wav,ogg,MP3,M4A,WAV,OGG}', { eager: true, query: '?url', import: 'default' })
const urls = (m: Moment) => Object.entries(files).filter(([path]) => path.startsWith(`./sounds/${m}/`)).map(([, url]) => url)

let ctx: AudioContext | undefined
const ready = () => {
  ctx ??= new AudioContext()
  if (ctx.state === 'suspended') ctx.resume()
  return ctx
}
// Phones only allow sound after a tap, also for sounds that come later from the other player's move.
addEventListener('pointerdown', () => { if (sound.get() === 'on') try { ready() } catch { /* no audio here */ } })

const loaded = new Map<string, Promise<AudioBuffer>>()
const load = (url: string) => {
  let audio = loaded.get(url)
  if (!audio) {
    audio = fetch(url).then(r => r.arrayBuffer()).then(b => ready().decodeAudioData(b))
    audio.catch(() => loaded.delete(url))
    loaded.set(url, audio)
  }
  return audio
}
/** Fetches the sounds ahead of time, so the first one is not late. */
export const preload = () => { if (sound.get() === 'on' && voices.get() === 'on') try { moments.flatMap(urls).forEach(u => load(u).catch(() => {})) } catch { /* no audio here */ } }

function clack(at: number, pitch: number, volume: number) {
  const c = ready()
  const t = c.currentTime + at
  const o = c.createOscillator()
  const g = c.createGain()
  o.type = 'triangle'
  o.frequency.setValueAtTime(pitch, t)
  o.frequency.exponentialRampToValueAtTime(pitch / 3, t + 0.05)
  g.gain.setValueAtTime(volume, t)
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.07)
  o.connect(g).connect(c.destination)
  o.start(t)
  o.stop(t + 0.08)
}
export function play(kind: 'checker' | 'dice' | 'win') {
  if (sound.get() === 'off') return
  try {
    if (kind === 'checker') clack(0, 900, 0.25)
    if (kind === 'dice') for (let i = 0; i < 6; i++) clack(i * 0.06 + Math.random() * 0.03, 1300 + Math.random() * 900, 0.14)
    if (kind === 'win') [523, 659, 784, 1047].forEach((f, i) => clack(i * 0.13, f * 1.5, 0.3))
  } catch { /* no audio here */ }
}

let speaking: AudioBufferSourceNode | undefined
/** Plays one of the sounds for a moment. Returns false if there is none, or they are turned off. */
export function say(moment: Moment, delay = 0): boolean {
  const choices = urls(moment)
  if (sound.get() === 'off' || voices.get() === 'off' || !choices.length) return false
  load(choices[Math.floor(Math.random() * choices.length)]).then(buffer => {
    const c = ready()
    try { speaking?.stop() } catch { /* already over */ }
    speaking = c.createBufferSource()
    speaking.buffer = buffer
    speaking.connect(c.destination)
    speaking.start(c.currentTime + delay)
    speaking.stop(c.currentTime + delay + 6)
  }).catch(() => {})
  return true
}
