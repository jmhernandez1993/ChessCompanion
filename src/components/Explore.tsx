// The free board inside a lesson: play either side from the position on screen, or let the computer answer.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { set, useStore, type Tryout } from '../store'
import { strong, warm, type Verdict } from '../engine/stockfish'
import { chance, mateIn, parts } from '../review/judge'

interface At { fen: string; last: string | null; san: string }
const side = (fen: string) => fen.split(' ')[1] as 'w' | 'b'
const name = (s: 'w' | 'b') => (s === 'w' ? 'White' : 'Black')
const other = (s: 'w' | 'b') => (s === 'w' ? 'b' : 'w')

/** False for the book's diagrams without Kings, and once a game is over. */
export function playable(fen: string) { try { return !new Chess(fen).isGameOver() } catch { return false } }
export const openTry = (lesson: string, fen: string, last: string | null) => { warm(); set({ tryout: { lesson, start: fen, last, moves: [], by: '', n: 0 } }) }
export const closeTry = () => set({ tryout: null })

/** What the position is worth, in words. */
function standing(v: Verdict, fen: string): string {
  const s = v.score >= 0 ? side(fen) : other(side(fen)), m = mateIn(v.score), cp = Math.abs(v.score), win = Math.max(v.wdl[0], v.wdl[2])
  if (m) return `${name(s)} mates in ${m}.`
  if (win >= 900) return `${name(s)} is winning.`
  if (v.wdl[1] >= 930 || cp < 30) return 'About equal.'
  return `${name(s)} is ${cp >= 120 ? 'clearly' : 'a little'} better.`
}

/** How good a move was, from the engine's view before and after it. */
function quality(before: Verdict, after: Verdict, uci: string, san: string): string {
  if (before.move === uci) return `${san} is the best move.`
  const same = (before.wdl[0] >= 900 && after.wdl[2] >= 900) || (before.wdl[1] >= 930 && after.wdl[1] >= 930) || before.wdl[2] >= 900
  const lost = same ? 0 : chance(before.score) - chance(-after.score)
  return `${san} is ${lost < 0.05 ? 'a good move' : lost < 0.1 ? 'not the best' : lost < 0.2 ? 'a mistake' : 'a blunder'}.`
}

export function useExplore(t: Tryout | null) {
  const { replies } = useStore()
  const [seen, setSeen] = useState<Record<string, Verdict>>({})
  const [tip, setTip] = useState<string | null>(null)
  const asked = useRef(new Set<string>())

  const line = useMemo<At[]>(() => {
    if (!t) return []
    const g = new Chess(t.start), out: At[] = [{ fen: t.start, last: t.last, san: '' }]
    for (const u of t.moves) { const m = g.move(parts(u)); out.push({ fen: g.fen(), last: u.slice(0, 4), san: m.san }) }
    return out
  }, [t])
  const n = t?.n ?? 0, now = line[n]
  const end = useMemo(() => {
    if (!now) return null
    const g = new Chess(now.fen)
    return g.isCheckmate() ? `Checkmate. ${name(other(g.turn()))} wins.` : g.isStalemate() ? 'Stalemate: a draw.' : g.isInsufficientMaterial() ? 'A draw: neither side can mate.' : null
  }, [now])

  const v = now ? seen[now.fen] : undefined
  const due = !!t && replies && !end && n > 0 && n === t.moves.length && t.by[n - 1] === 'u' // the computer answers the move just made
  const mine = !t || !n ? -1 : t.by[n - 1] === 'u' ? n - 1 : t.by[n - 2] === 'u' ? n - 2 : -1 // the last move the person made

  // The position on the board, and the one before the person's move, so the move can be judged.
  const want = !t ? [] : [mine >= 0 ? mine : n, n].filter((i, k, a) => a.indexOf(i) === k && !(i === n && end) && !seen[line[i].fen])
  useEffect(() => {
    if (!t || !want.length) return
    const h = setTimeout(() => want.forEach((i) => {
      const fen = line[i].fen
      if (asked.current.has(fen)) return
      asked.current.add(fen)
      strong(fen, t.start, t.moves.slice(0, i), 600).then((r) => setSeen((s) => ({ ...s, [fen]: r })))
    }), due ? 0 : 250)
    return () => clearTimeout(h)
  })
  const reply = due ? v?.move : null
  useEffect(() => {
    if (!reply || !t) return
    const h = setTimeout(() => set((s) => (s.tryout === t ? { tryout: { ...t, moves: [...t.moves, reply], by: t.by + 'c', n: t.n + 1 } } : {})), 450)
    return () => clearTimeout(h)
  }, [reply, t])

  if (!t || !now) return null
  const best = (() => {
    if (tip !== now.fen || !v?.move) return null
    const g = new Chess(now.fen), out: string[] = []
    try { for (const u of v.line.slice(0, 4)) out.push(g.move(parts(u)).san) } catch { /* a cut-off line is fine */ }
    return { uci: v.move, text: out.length > 1 ? `Best is ${out[0]}, then ${out.slice(1).join(' ')}.` : `Best is ${new Chess(now.fen).move(parts(v.move)).san}.` }
  })()
  const a = mine >= 0 ? seen[line[mine].fen] : undefined, b = mine >= 0 ? seen[line[mine + 1].fen] : undefined
  const judged = mine >= 0 && a && b ? quality(a, b, t.moves[mine], line[mine + 1].san) : ''
  const say = end ?? best?.text ?? (due ? 'The computer is thinking…' : !v ? 'Looking at the position…' : [judged, standing(v, now.fen)].filter(Boolean).join(' '))

  const at = (i: number) => { setTip(null); set({ tryout: { ...t, n: i } }) }
  return {
    fen: now.fen, last: now.last, can: end || due ? null : side(now.fen), arrow: best?.uci ?? null, say, line, n, by: t.by, replies, due, end, tipped: !!best,
    move: (m: { from: string; to: string; promotion?: string }) => {
      setTip(null)
      set({ tryout: { ...t, moves: [...t.moves.slice(0, n), m.from + m.to + (m.promotion ?? '')], by: t.by.slice(0, n) + 'u', n: n + 1 } })
    },
    at,
    // with the computer answering, one step back undoes its answer and the move before it
    back: () => at(Math.max(0, n - (replies && n > 1 && t.by[n - 1] === 'c' ? 2 : 1))),
    on: () => at(Math.min(t.moves.length, n + (replies && t.by[n + 1] === 'c' ? 2 : 1))),
    tip: () => setTip(tip === now.fen ? null : now.fen),
  }
}
type Ex = NonNullable<ReturnType<typeof useExplore>>

export function ExploreBar({ x }: { x: Ex }) {
  const on = useRef<HTMLButtonElement>(null)
  useEffect(() => { on.current?.scrollIntoView({ block: 'nearest', inline: 'center' }) }, [x.n, x.line.length])
  return (
    <div className="try">
      <div className="line">
        {x.line.length < 2 ? <p>{side(x.fen) === 'w' ? 'White' : 'Black'} to move. {x.replies ? 'The computer answers each move you make.' : 'Move for both sides, as you like.'}</p>
          : x.line.map((p, i) => <button key={i} ref={i === x.n ? on : undefined} className={`mv${i === x.n ? ' on' : ''}${x.by[i - 1] === 'c' ? ' side' : ''}`} onClick={() => x.at(i)}>{i ? p.san : 'Start'}</button>)}
      </div>
      <div className="how">
        <p aria-live="polite">{x.say}</p>
        <label className="check"><input type="checkbox" checked={x.replies} onChange={(e) => set({ replies: e.target.checked })} />Computer replies</label>
      </div>
    </div>
  )
}

export function ExploreFoot({ x }: { x: Ex }) {
  return (
    <>
      <button className="btn quiet narrow" aria-label="Take back" disabled={!x.n || x.due} onClick={x.back}>‹</button>
      <button className="btn quiet narrow" aria-label="Forward" disabled={x.n >= x.line.length - 1} onClick={x.on}>›</button>
      <button className="btn quiet wide" disabled={!!x.end || x.due} aria-pressed={x.tipped} onClick={x.tip}>Best move</button>
      <button className="btn wide" aria-label="Done, back to the lesson" onClick={closeTry}>Done</button>
    </>
  )
}
