import { useEffect, useId, useMemo, useRef, useState, type PointerEvent } from 'react'
import { offCount, type Board as B, type Side } from './engine'
import { useT } from './i18n'

/*
 * The board, drawn from the viewer's side: their home is at the bottom right.
 * A place is a point 1..24, 25 = the viewer's bar, 0 = the viewer's tray,
 * -25 = the other player's bar, -1 = the other player's tray.
 */
type Shape = { W: number; H: number; F: number; C: number; BAR: number; top: number; bottom: number; R: number; die: number; tall: boolean }
const wide: Shape = { W: 1530, H: 1120, F: 40, C: 100, BAR: 104, top: 40, bottom: 1080, R: 46, die: 96, tall: false }
const tall: Shape = { W: 1316, H: 1900, F: 22, C: 100, BAR: 72, top: 132, bottom: 1768, R: 47, die: 150, tall: true }

const useNarrow = () => {
  const q = '(max-width: 640px) and (orientation: portrait)'
  const [n, set] = useState(() => matchMedia(q).matches)
  useEffect(() => {
    const m = matchMedia(q)
    const f = () => set(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [])
  return n
}

const column = (p: number) => (p <= 12 ? 12 - p : p - 13)
const colX = (s: Shape, c: number) => s.F + c * s.C + (c >= 6 ? s.BAR : 0)

function spot(s: Shape, place: number, i: number, count: number): { x: number; y: number; k: number } {
  const mid = (s.top + s.bottom) / 2
  if (place >= 1 && place <= 24) {
    const room = (s.bottom - s.top) / 2 - s.R * 2 - s.die * 0.62
    const gap = Math.min(s.R * 2, count > 1 ? room / (count - 1) : 0)
    const x = colX(s, column(place)) + s.C / 2
    return { x, y: place <= 12 ? s.bottom - s.R - 4 - i * gap : s.top + s.R + 4 + i * gap, k: 1 }
  }
  if (Math.abs(place) === 25) {
    const gap = Math.min(s.R * 1.7, count > 1 ? (s.bottom - s.top) / 2.8 / (count - 1) : 0)
    return { x: s.F + 6 * s.C + s.BAR / 2, y: mid + (place > 0 ? -1 : 1) * (s.R + 26 + i * gap), k: s.tall ? 0.74 : 0.96 }
  }
  const mine = place === 0
  if (s.tall) return { x: s.F + 62 + i * 82, y: mine ? s.H - 60 : 60, k: 0.8 }
  const y0 = mine ? s.bottom - 48 : s.top + 48
  return { x: s.W - 92, y: y0 + (mine ? -1 : 1) * i * 28, k: 0.82 }
}

function placeAt(s: Shape, x: number, y: number): number | null {
  if (s.tall && y > s.bottom) return 0
  if (s.tall && y < s.top) return -1
  if (!s.tall && x > s.F + 12 * s.C + s.BAR + 14) return y > s.H / 2 ? 0 : -1
  const bx = s.F + 6 * s.C
  if (x >= bx && x < bx + s.BAR) return y < s.H / 2 ? 25 : -25
  const c = Math.floor((x - s.F - (x > bx ? s.BAR : 0)) / s.C)
  if (c < 0 || c > 11) return null
  return y > s.H / 2 ? 12 - c : 13 + c
}

type Checker = { id: number; mine: boolean; place: number; i: number }
/** Keeps each checker's identity between boards, so a move slides instead of jumping. */
function follow(old: Checker[], b: B): Checker[] {
  const next: Checker[] = []
  for (const mine of [true, false]) {
    const want = new Map<number, number>()
    for (let p = 1; p <= 24; p++) {
      const n = mine ? b[p] : -b[p]
      if (n > 0) want.set(p, n)
    }
    const bar = mine ? b[25] : -b[0]
    if (bar) want.set(mine ? 25 : -25, bar)
    const off = offCount(mine ? b : b.map((_, i) => -b[25 - i]))
    if (off) want.set(mine ? 0 : -1, off)
    const have = old.filter(c => c.mine === mine).sort((x, y) => x.i - y.i)
    const used = new Map<number, number>()
    const spare: number[] = []
    for (const c of have) {
      const n = used.get(c.place) ?? 0
      if (n < (want.get(c.place) ?? 0)) {
        next.push({ ...c, i: n })
        used.set(c.place, n + 1)
      } else spare.push(c.id)
    }
    let fresh = mine ? 0 : 15
    for (const [place, n] of want)
      for (let i = used.get(place) ?? 0; i < n; i++) next.push({ id: spare.shift() ?? 100 + fresh++, mine, place, i })
  }
  next.sort((x, y) => x.id - y.id)
  // Trays overlap a lot, so stack them in the order they are drawn.
  for (const tray of [0, -1]) next.filter(c => c.place === tray).forEach((c, i) => (c.i = i))
  return next
}

const pipsOn: Record<number, [number, number][]> = {
  1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
}
export function Die({ n, size, side, used }: { n: number; size: number; side: Side; used?: boolean }) {
  const h = size / 2
  return (
    <g className={`die ${side === 1 ? 'die-white' : 'die-red'}${used ? ' die-used' : ''}`}>
      <rect className="die-shade" x={-h} y={-h + size * 0.07} width={size} height={size} rx={size * 0.2} />
      <rect className="die-face" x={-h} y={-h} width={size} height={size} rx={size * 0.2} />
      {pipsOn[n].map(([x, y], i) => <circle key={i} className="die-pip" cx={x * size * 0.26} cy={y * size * 0.26} r={size * 0.092} />)}
    </g>
  )
}

const petals = (n: number) => Array.from({ length: n }, (_, i) => (360 / n) * i)

export type BoardProps = {
  board: B
  /** Which colour the viewer plays: 1 White, -1 Red. */
  viewer: Side
  dice?: { n: number; used: boolean; side?: Side }[]
  diceSide?: Side
  /** The opening roll: one die in each player's half, 0 = not rolled. */
  opening?: { mine: number; theirs: number }
  diceKey?: string | number
  /** The doubling cube: in the middle until someone owns it, then on their side. */
  cube?: { value: number; owner: 'me' | 'them' | null }
  /** Whose checkers can be moved now: the viewer's, or (sharing one screen) the other player's. */
  mover?: 'me' | 'them' | null
  sources?: Set<number>
  selected?: number | null
  targets?: Set<number>
  onSelect?: (place: number | null) => void
  onMove?: (from: number, to: number) => void
}

export default function Board({ board, viewer, dice = [], diceSide = 1, opening, diceKey, cube, mover, sources, selected = null, targets, onSelect, onMove }: BoardProps) {
  const t = useT()
  const id = useId().replace(/:/g, '')
  const s = useNarrow() ? tall : wide
  const svg = useRef<SVGSVGElement>(null)
  const kept = useRef<Checker[]>([])
  const checkers = useMemo(() => (kept.current = follow(kept.current, board)), [board])
  const [drag, setDrag] = useState<{ x: number; y: number; from: number; moved: boolean; x0: number; y0: number } | null>(null)
  const justSelected = useRef(false)

  const count = new Map<number, number>()
  for (const c of checkers) count.set(c.place, (count.get(c.place) ?? 0) + 1)
  const mid = (s.top + s.bottom) / 2
  const half = (s.bottom - s.top) / 2
  const inner = { x: s.F, w: 12 * s.C + s.BAR }

  const at = (e: PointerEvent) => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse())
    return { x: p.x, y: p.y, place: placeAt(s, p.x, p.y) }
  }
  const down = (e: PointerEvent) => {
    if (!mover || e.button) return
    const { x, y, place } = at(e)
    if (place === null) return onSelect?.(null)
    if (selected !== null && targets?.has(place)) return
    if (sources?.has(place)) {
      justSelected.current = selected !== place
      onSelect?.(place)
      setDrag({ x, y, x0: x, y0: y, from: place, moved: false })
      try { svg.current!.setPointerCapture(e.pointerId) } catch { /* pointer already gone */ }
    } else onSelect?.(null)
  }
  const move = (e: PointerEvent) => {
    if (!drag) return
    const { x, y } = at(e)
    setDrag({ ...drag, x, y, moved: drag.moved || Math.hypot(x - drag.x0, y - drag.y0) > 24 })
  }
  const up = (e: PointerEvent) => {
    if (!mover) return
    const { place } = at(e)
    if (drag) {
      if (drag.moved && place !== null && targets?.has(place)) onMove?.(drag.from, place)
      else if (drag.moved || !justSelected.current) onSelect?.(null)
      setDrag(null)
    } else if (selected !== null && place !== null && targets?.has(place)) onMove?.(selected, place)
  }

  const label = (p: number) =>
    p === 0 || p === -1 ? t('bearOff') : Math.abs(p) === 25 ? t('bar') : t('point', mover === 'them' ? 25 - p : p)
  const zone = (p: number) => {
    if (p === 0 || p === -1) {
      if (s.tall) return { x: s.F, y: p === 0 ? s.bottom + 10 : 10, width: inner.w, height: s.top - 20 }
      return { x: s.W - 140, y: p === 0 ? mid + 10 : s.top, width: 96, height: half - 10 }
    }
    if (Math.abs(p) === 25) return { x: s.F + 6 * s.C, y: p > 0 ? s.top : mid, width: s.BAR, height: half }
    return { x: colX(s, column(p)), y: p <= 12 ? mid : s.top, width: s.C, height: half }
  }
  const showPlace = (p: number) => {
    const n = count.get(p) ?? 0
    const opposing = checkers.some(c => c.place === p && c.mine !== (mover === 'me'))
    return spot(s, p, opposing ? 0 : n, Math.max(1, opposing ? 1 : n + 1))
  }
  const active = [...new Set([...(sources ?? []), ...(targets ?? [])])].sort((a, b) => a - b)

  const triangle = (p: number) => {
    const x = colX(s, column(p))
    const len = half * (s.tall ? 0.78 : 0.82)
    const [y, d] = p <= 12 ? [s.bottom, -1] : [s.top, 1]
    const c = x + s.C / 2
    return (
      <g key={p} className={column(p) % 2 === (p <= 12 ? 0 : 1) ? 'pt-a' : 'pt-b'}>
        <path className="pt" d={`M${x + 3} ${y} L${c} ${y + d * len} L${x + s.C - 3} ${y}Z`} />
        <path className="pt-line" d={`M${x + 17} ${y} L${c} ${y + d * (len - 88)} L${x + s.C - 17} ${y}`} />
        <circle className="pt-dot" cx={c} cy={y + d * (len + 16)} r={7} />
      </g>
    )
  }
  const medallion = (cx: number) => (
    <g className="medallion" transform={`translate(${cx} ${mid})`}>
      {petals(8).map(a => <path key={a} transform={`rotate(${a})`} d="M0 -22 C26 -52 24 -96 0 -124 C-24 -96 -26 -52 0 -22Z" />)}
      {petals(8).map(a => <circle key={a} transform={`rotate(${a + 22.5})`} cy={-104} r={9} />)}
      <circle r={16} />
    </g>
  )
  const halves = [s.F + 3 * s.C, s.F + 9 * s.C + s.BAR]
  const mineColor = viewer === 1 ? 'white' : 'red'

  return (
    <svg ref={svg} className={`board${mover ? ' board-live' : ''}`} viewBox={`0 0 ${s.W} ${s.H}`} role="group" aria-label="Backgammon"
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)}>
      <defs>
        <linearGradient id={`${id}w`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" style={{ stopColor: 'var(--wood1)' }} /><stop offset=".5" style={{ stopColor: 'var(--wood2)' }} /><stop offset="1" style={{ stopColor: 'var(--wood3)' }} /></linearGradient>
        <pattern id={`${id}g`} width="260" height="22" patternUnits="userSpaceOnUse" patternTransform="rotate(1.2)">
          <path d="M0 5 C60 1 120 10 260 5 M0 14 C80 19 170 9 260 14" fill="none" stroke="#2b1207" strokeOpacity=".28" strokeWidth="2" />
        </pattern>
        <pattern id={`${id}f`} width="10" height="10" patternUnits="userSpaceOnUse"><path d="M0 2.5H10M2.5 0V10" stroke="#fff" strokeOpacity=".045" strokeWidth="2" /></pattern>
        <radialGradient id={`${id}lw`} cx=".35" cy=".28" r=".85"><stop offset="0" style={{ stopColor: 'var(--l1)' }} /><stop offset=".7" style={{ stopColor: 'var(--l2)' }} /><stop offset="1" style={{ stopColor: 'var(--l3)' }} /></radialGradient>
        <radialGradient id={`${id}lr`} cx=".35" cy=".28" r=".85"><stop offset="0" style={{ stopColor: 'var(--d1)' }} /><stop offset=".65" style={{ stopColor: 'var(--d2)' }} /><stop offset="1" style={{ stopColor: 'var(--d3)' }} /></radialGradient>
        {(['white', 'red'] as const).map(c => (
          <g key={c} id={`${id}${c}`} className={`ck ck-${c}`}>
            <ellipse cy={s.R * 0.13} rx={s.R} ry={s.R} className="ck-shade" />
            <circle r={s.R - 1} fill={`url(#${id}l${c[0]})`} />
            <circle r={s.R * 0.8} className="ck-ring" />
            {petals(c === 'white' ? 8 : 6).map(a => (
              <path key={a} transform={`rotate(${a}) scale(${s.R / 46})`} className="ck-petal"
                d={c === 'white' ? 'M0 -6 C8 -13 7 -22 0 -29 C-7 -22 -8 -13 0 -6Z' : 'M0 -5 C15 -13 10 -27 0 -29 C-10 -27 -15 -13 0 -5Z'} />
            ))}
            <circle r={s.R * 0.1} className="ck-eye" />
          </g>
        ))}
      </defs>

      <rect width={s.W} height={s.H} rx="34" fill={`url(#${id}w)`} />
      <rect width={s.W} height={s.H} rx="34" fill={`url(#${id}g)`} />
      <rect x="7" y="7" width={s.W - 14} height={s.H - 14} rx="28" className="frame-line" />
      {[s.F, s.F + 6 * s.C + s.BAR].map(x => (
        <g key={x}>
          <rect x={x} y={s.top} width={6 * s.C} height={s.bottom - s.top} className="field" />
          <rect x={x} y={s.top} width={6 * s.C} height={s.bottom - s.top} fill={`url(#${id}f)`} />
        </g>
      ))}
      {halves.map(x => <g key={x}>{medallion(x)}</g>)}
      {Array.from({ length: 24 }, (_, i) => triangle(i + 1))}
      {[s.F, s.F + 6 * s.C + s.BAR].map(x => <rect key={x} x={x} y={s.top} width={6 * s.C} height={s.bottom - s.top} className="field-edge" />)}
      {[0, -1].map(p => <rect key={p} {...zone(p)} rx="16" className="tray" />)}
      <g className="hinges">{[0.2, 0.8].map(f => <rect key={f} x={s.F + 6 * s.C + s.BAR / 2 - 13} y={s.top + (s.bottom - s.top) * f - 34} width="26" height="68" rx="6" />)}</g>

      {cube && (() => {
        const size = s.tall ? 62 : 74
        const y = cube.owner === null ? mid : cube.owner === 'me' ? s.bottom - size / 2 - 8 : s.top + size / 2 + 8
        return (
          <g className="board-cube" role="img" aria-label={`${t('cube')} ${cube.value}`} style={{ transform: `translate(${s.F + 6 * s.C + s.BAR / 2}px, ${y}px) scale(${cube.owner === null ? 0.68 : 1})` }}>
            <rect x={-size / 2} y={-size / 2} width={size} height={size} rx="12" />
            <text y={size * 0.17}>{cube.value}</text>
          </g>
        )
      })()}

      {selected !== null && targets && [...targets].map(p =>
        p >= 1 && p <= 24
          ? <rect key={p} {...zone(p)} className="lit" />
          : <rect key={p} {...zone(p)} rx="16" className="lit-tray" />)}

      {[...checkers].sort((a, b) => (selected !== null ? Number(isHeld(a)) - Number(isHeld(b)) : 0) || 0).map(c => {
        const p = spot(s, c.place, c.i, count.get(c.place)!)
        const held = isHeld(c) && drag?.moved
        return (
          <g key={c.id} className={`mover${held ? ' held' : ''}`}
            style={{ transform: held ? `translate(${drag!.x}px, ${drag!.y - 14}px) scale(1.12)` : `translate(${p.x}px, ${p.y}px) scale(${p.k})` }}>
            <use href={`#${id}${c.mine ? mineColor : mineColor === 'white' ? 'red' : 'white'}`} />
            {c.i === count.get(c.place)! - 1 && (canPick(c) || (!mover && c.mine && selected === c.place)) && <circle r={s.R + 3} className={selected === c.place ? 'pick pick-on' : 'pick'} />}
          </g>
        )
      })}
      {[...count].filter(([p, n]) => p >= 1 && p <= 24 && n > 5).map(([p, n]) => {
        const q = spot(s, p, n - 1, n)
        return <text key={p} x={q.x} y={q.y + 11} className="stack-count">{n}</text>
      })}

      {selected !== null && targets && [...targets].filter(p => p >= 1 && p <= 24).map(p => {
        const q = showPlace(p)
        return <g key={p} transform={`translate(${q.x} ${q.y})`}><circle r={s.R - 6} className="landing" /><circle r="13" className="landing-dot" /></g>
      })}

      <g key={diceKey} className="dice" transform={`translate(${diceSide === viewer ? halves[1] : halves[0]} ${mid})`}>
        {dice.map((d, i) => {
          const size = dice.length > 2 && s.tall ? 118 : s.die
          return (
            <g key={i} transform={`translate(${(i - (dice.length - 1) / 2) * (size * 1.2)} 0)`}>
              <g className="tumble" style={{ animationDelay: `${i * 60}ms` }}><Die n={d.n} size={size} side={d.side ?? diceSide} used={d.used} /></g>
            </g>
          )
        })}
      </g>

      {opening && ([[opening.mine, halves[1], viewer], [opening.theirs, halves[0], -viewer]] as [number, number, Side][]).map(([n, x, side]) => n > 0 && (
        <g key={`${side}${n}`} className="dice" transform={`translate(${x} ${mid})`}><g className="tumble"><Die n={n} size={s.die} side={side} /></g></g>
      ))}

      {mover && active.map(p => (
        <rect key={p} {...zone(p)} className="hit" tabIndex={0} role="button" aria-label={label(p)}
          onKeyDown={e => {
            if (e.key !== 'Enter' && e.key !== ' ') return
            e.preventDefault()
            if (selected !== null && targets?.has(p)) onMove?.(selected, p)
            else onSelect?.(selected === p ? null : p)
          }} />
      ))}
    </svg>
  )

  function canPick(c: Checker) {
    return !!mover && c.mine === (mover === 'me') && !!sources?.has(c.place)
  }
  function isHeld(c: Checker) {
    return selected === c.place && c.mine === (mover === 'me') && c.i === count.get(c.place)! - 1
  }
}
