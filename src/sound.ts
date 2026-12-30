import { sound } from './i18n'

let ctx: AudioContext | undefined
function clack(at: number, pitch: number, volume: number) {
  const c = ctx!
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
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') { ctx.resume(); }
    if (kind === 'checker') clack(0, 900, 0.25)
    if (kind === 'dice') for (let i = 0; i < 6; i++) clack(i * 0.06 + Math.random() * 0.03, 1300 + Math.random() * 900, 0.14)
    if (kind === 'win') [523, 659, 784, 1047].forEach((f, i) => clack(i * 0.13, f * 1.5, 0.3))
  } catch { /* no audio here */ }
}
