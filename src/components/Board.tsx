import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess, type Move, type Square } from 'chess.js'
import type { Side } from '../types'

const FILES = 'abcdefgh'
const NAMES: Record<string, string> = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' }
interface Man { id: number; piece: string; sq: string }

function placement(fen: string): Record<string, string> {
  const out: Record<string, string> = {}
  fen.split(' ')[0].split('/').forEach((row, r) => {
    let f = 0
    for (const c of row) if (c >= '1' && c <= '8') f += +c; else { out[FILES[f] + (8 - r)] = (c < 'a' ? 'w' : 'b') + c.toLowerCase(); f++ }
  })
  return out
}

let uid = 1
/** Carries piece identity from one position to the next, so a moved piece slides. */
function settle(prev: Man[], fen: string): Man[] {
  const now = placement(fen), used = new Set<number>(), out: Man[] = [], todo: [string, string][] = []
  for (const [sq, piece] of Object.entries(now)) {
    const same = prev.find((m) => m.sq === sq && m.piece === piece)
    if (same) { used.add(same.id); out.push(same) } else todo.push([sq, piece])
  }
  for (const [sq, piece] of todo) {
    const old = prev.find((m) => !used.has(m.id) && m.piece === piece)
    if (old) { used.add(old.id); out.push({ ...old, sq }) } else out.push({ id: uid++, piece, sq })
  }
  return out.sort((a, b) => a.id - b.id)
}

interface Props {
  fen: string
  side?: Side
  /** which side the person may move, if any */
  can?: Side | null
  last?: string | null
  marks?: string[]
  bad?: string | null
  mini?: boolean
  /** a move to point at, and a verdict to pin on a square */
  arrow?: string | null
  badge?: { sq: string; sign: string; tone: string } | null
  onMove?: (m: { from: string; to: string; promotion?: string }) => void
}

export function Board({ fen, side = 'w', can = null, last, marks = [], bad, mini, arrow, badge, onMove }: Props) {
  const [men, setMen] = useState<Man[]>(() => settle([], fen))
  const shown = useRef(fen)
  if (shown.current !== fen) { shown.current = fen; setMen((m) => settle(m, fen)) }

  const [pick, setPick] = useState<string | null>(null)
  const [drag, setDrag] = useState<{ sq: string; x: number; y: number; moved: boolean } | null>(null)
  const [promo, setPromo] = useState<{ from: string; to: string } | null>(null)
  const [cursor, setCursor] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { setPick(null); setPromo(null); setDrag(null) }, [fen])

  const legal = useMemo<Move[]>(() => {
    if (!can || mini) return []
    try { const g = new Chess(fen); return g.turn() === can ? g.moves({ verbose: true }) : [] } catch { return [] }
  }, [fen, can, mini])
  const targets = pick ? legal.filter((m) => m.from === pick).map((m) => m.to as string) : []

  const xy = (sq: string) => {
    const f = FILES.indexOf(sq[0]), r = 8 - +sq[1]
    return side === 'w' ? [f, r] : [7 - f, 7 - r]
  }
  const at = (e: { clientX: number; clientY: number }) => {
    const b = box.current!.getBoundingClientRect()
    let c = Math.floor(((e.clientX - b.left) / b.width) * 8), r = Math.floor(((e.clientY - b.top) / b.height) * 8)
    if (c < 0 || c > 7 || r < 0 || r > 7) return null
    if (side === 'b') { c = 7 - c; r = 7 - r }
    return FILES[c] + (8 - r)
  }
  const tryMove = (from: string, to: string) => {
    const ms = legal.filter((m) => m.from === from && m.to === to)
    if (!ms.length) return false
    if (ms.length > 1) setPromo({ from, to }); else onMove?.({ from, to, promotion: ms[0].promotion })
    setPick(null)
    return true
  }
  const choose = (sq: string) => {
    if (pick && pick !== sq && tryMove(pick, sq)) return
    setPick(legal.some((m) => m.from === sq) && pick !== sq ? sq : null)
  }

  const down = (e: React.PointerEvent) => {
    if (!legal.length || promo) return
    const sq = at(e)
    if (!sq) return
    if (pick && targets.includes(sq)) { tryMove(pick, sq); return }
    if (!legal.some((m) => m.from === sq)) { setPick(null); return }
    e.currentTarget.setPointerCapture(e.pointerId)
    const b = box.current!.getBoundingClientRect()
    setDrag({ sq, x: e.clientX - b.left, y: e.clientY - b.top, moved: false })
    setPick((p) => (p === sq ? p : sq))
  }
  const move = (e: React.PointerEvent) => {
    if (!drag) return
    const b = box.current!.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top
    setDrag({ ...drag, x, y, moved: drag.moved || Math.hypot(x - drag.x, y - drag.y) > 6 })
  }
  const up = (e: React.PointerEvent) => {
    if (!drag) return
    const to = at(e)
    if (drag.moved && to && to !== drag.sq) tryMove(drag.sq, to)
    setDrag(null)
  }
  const key = (e: React.KeyboardEvent) => {
    const step: Record<string, [number, number]> = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }
    const d = step[e.key], c = cursor ?? (side === 'w' ? 'e2' : 'e7'), s = side === 'w' ? 1 : -1
    if (d) {
      e.preventDefault()
      const f = Math.min(7, Math.max(0, FILES.indexOf(c[0]) + d[0] * s)), r = Math.min(8, Math.max(1, +c[1] + d[1] * s))
      setCursor(FILES[f] + r)
    } else if ((e.key === 'Enter' || e.key === ' ') && cursor) { e.preventDefault(); choose(cursor) } else if (e.key === 'Escape') setPick(null)
  }

  const place = (sq: string) => { const [c, r] = xy(sq); return { transform: `translate(${c * 100}%, ${r * 100}%)` } }
  const spot = (sq: string, cls: string) => <i key={cls + sq} className={cls} style={place(sq)} />
  const now = placement(fen)
  const label = `Chess board. ${Object.entries(now).map(([sq, p]) => `${p[0] === 'w' ? 'White' : 'Black'} ${NAMES[p[1]]} ${sq}`).join(', ')}`

  return (
    <div
      ref={box} className={`board${mini ? ' mini' : ''}${can ? ' live' : ''}`} role={mini ? 'img' : 'application'} aria-label={label}
      tabIndex={can ? 0 : undefined} onKeyDown={can ? key : undefined} onBlur={() => setCursor(null)}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)}
    >
      <div className="squares" aria-hidden="true" />
      {last && [last.slice(0, 2), last.slice(2, 4)].map((s) => spot(s, 'last'))}
      {marks.map((s) => spot(s, 'mark'))}
      {bad && spot(bad, 'bad')}
      {pick && spot(pick, 'pick')}
      {cursor && spot(cursor, 'cursor')}
      {!mini && [...Array(8).keys()].map((i) => (
        <span key={i} className="co" aria-hidden="true">
          <b style={{ left: `${i * 12.5}%` }}>{side === 'w' ? FILES[i] : FILES[7 - i]}</b>
          <em style={{ top: `${i * 12.5}%` }}>{side === 'w' ? 8 - i : i + 1}</em>
        </span>
      ))}
      {men.map((m) => {
        const held = drag?.moved && drag.sq === m.sq
        const w = box.current?.clientWidth ?? 0
        return (
          <svg key={m.id} className={`man${held ? ' held' : ''}`} viewBox="0 0 40 40" aria-hidden="true"
            style={held ? { transform: `translate(${drag.x - w / 16}px, ${drag.y - w / 16}px) scale(1.25)` } : place(m.sq)}>
            <use href={`#${m.piece}`} />
          </svg>
        )
      })}
      {targets.map((s) => spot(s, now[s] ? 'take' : 'dot'))}
      {arrow && (() => {
        const [a, b] = xy(arrow.slice(0, 2)), [c, d] = xy(arrow.slice(2, 4)), x1 = a + .5, y1 = b + .5, x2 = c + .5, y2 = d + .5
        const l = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / l, uy = (y2 - y1) / l, hx = x2 - ux * .42, hy = y2 - uy * .42
        return (
          <svg className="arrow" viewBox="0 0 8 8" aria-hidden="true">
            <line x1={x1 + ux * .25} y1={y1 + uy * .25} x2={hx} y2={hy} />
            <polygon points={`${x2 - ux * .05},${y2 - uy * .05} ${hx - uy * .26},${hy + ux * .26} ${hx + uy * .26},${hy - ux * .26}`} />
          </svg>
        )
      })()}
      {badge && <i className="pin" style={place(badge.sq)}><b className={badge.tone}>{badge.sign}</b></i>}
      {promo && (
        <div className="promo" onPointerDown={(e) => e.stopPropagation()}>
          <p>Promote to</p>
          {['q', 'r', 'b', 'n'].map((p) => (
            <button key={p} aria-label={NAMES[p]} onClick={() => { onMove?.({ ...promo, promotion: p }); setPromo(null) }}>
              <svg viewBox="0 0 40 40"><use href={`#${can}${p}`} /></svg>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
export type { Square }
