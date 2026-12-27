import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Chess } from 'chess.js'
import type { Lesson, Puzzle, Side } from '../types'
import { dayKey, set, streak, useStore } from '../store'
import { theme } from '../themes'
import { Board } from './Board'
import { startLesson } from './Lesson'

const SET = 5
/** Puzzles near the person's level that they have not seen, the same all day. */
function choose(pool: Puzzle[], rating: number, seen: string[], n: number, seed: string): string[] {
  let h = 2166136261
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  const rnd = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return (h >>> 0) / 4294967296 }
  const old = new Set(seen)
  let near = pool.filter((p) => !old.has(p[0]) && Math.abs(p[3] - rating) <= 150)
  if (near.length < n) near = pool.filter((p) => !old.has(p[0]))
  if (near.length < n) near = pool
  // three of the five lean on planning and endings, the rest on tactics
  const plan = near.filter((p) => /quiet|defensive|zugzwang|trapped|Endgame|advancedPawn/.test(p[4])), rest = near.filter((p) => !plan.includes(p))
  const out: Puzzle[] = []
  const take = (from: Puzzle[]) => { const c = from.filter((p) => !out.includes(p)); if (c.length) out.push(c[Math.floor(rnd() * c.length)]) }
  for (let i = 0; i < n; i++) take(i % 2 === 0 && plan.length ? plan : rest.length ? rest : near)
  return out.sort((a, b) => a[3] - b[3]).map((p) => p[0])
}

export function Solver({ puzzle, onDone, after }: { puzzle: Puzzle; onDone: (clean: boolean) => void; after: ReactNode }) {
  const [, start, mv, rating, themes] = puzzle
  const moves = useMemo(() => mv.split(' '), [mv])
  const [ply, setPly] = useState(0)
  const [miss, setMiss] = useState(false)
  const [show, setShow] = useState(false)
  const [say, setSay] = useState<{ t: string; tone: string } | null>(null)
  const [bad, setBad] = useState<string | null>(null)
  const [marks, setMarks] = useState<string[]>([])
  const [endFen, setEnd] = useState<{ fen: string; last: string } | null>(null)

  const pos = useMemo(() => {
    const g = new Chess(start), out = [{ fen: g.fen(), last: null as string | null }]
    for (const m of moves) { g.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] }); out.push({ fen: g.fen(), last: m.slice(0, 4) }) }
    return out
  }, [start, moves])
  const me: Side = start.split(' ')[1] === 'w' ? 'b' : 'w'
  const over = ply >= moves.length || !!endFen
  const mine = ply % 2 === 1 && !over

  // the opponent's moves, and the rest of the solution once it is given up
  useEffect(() => {
    if (over || (mine && !show)) return
    const t = setTimeout(() => setPly(ply + 1), ply === 0 ? 700 : 550)
    return () => clearTimeout(t)
  }, [ply, over, mine, show])
  useEffect(() => { if (over) onDone(!miss) }, [over]) // eslint-disable-line react-hooks/exhaustive-deps

  const onMove = (m: { from: string; to: string; promotion?: string }) => {
    const want = moves[ply], got = m.from + m.to + (m.promotion ?? '')
    const g = new Chess(pos[ply].fen), r = g.move(m)
    if (got === want) { setMarks([]); setSay({ t: ply + 1 >= moves.length ? '' : `${r.san}. Keep going.`, tone: 'good' }); setPly(ply + 1); return }
    if (g.isCheckmate()) { setMarks([]); setEnd({ fen: g.fen(), last: m.from + m.to }); return }
    setBad(m.to); setTimeout(() => setBad(null), 700)
    setSay({ t: miss ? `Not ${r.san}. The piece to move is marked.` : `${r.san} lets it slip. Look again.`, tone: 'bad' })
    if (miss) setMarks([want.slice(0, 2)])
    setMiss(true)
  }
  const at = endFen ?? pos[Math.min(ply, moves.length)]
  const [, name, tip] = theme(themes)
  return (
    <>
      <div className="stage"><Board fen={at.fen} last={at.last} side={me} can={mine && !show ? me : null} marks={marks} bad={bad} onMove={onMove} /></div>
      <div className="tell" aria-live="polite">
        {over ? (
          <><div className="head"><h2>{miss ? 'Worked through' : 'Solved'}</h2>{after}</div><p><b>{name}.</b> {tip}</p></>
        ) : (
          <><h2>{me === 'w' ? 'White' : 'Black'} to move</h2><p className={say?.tone}>{show ? 'Watch how it goes.' : say?.t || 'Find the best move.'}</p></>
        )}
        {mine && !show && <button className="btn quiet" onClick={() => { setMiss(true); setShow(true) }}>Show solution</button>}
        {over && <small>Puzzle rating {rating}</small>}
      </div>
    </>
  )
}

export function Today({ puzzles, lessons }: { puzzles: Puzzle[]; lessons: Lesson[] }) {
  const s = useStore()
  const key = dayKey()
  const day = s.days[key]
  const by = useMemo(() => new Map(puzzles.map((p) => [p[0], p])), [puzzles])
  const [extra, setExtra] = useState<string | null>(null)
  const [cur, setCur] = useState(() => day?.res.length ?? 0)
  const [ready, setReady] = useState(false)

  useEffect(() => { if (!day) set((x) => ({ days: { ...x.days, [key]: { ids: choose(puzzles, x.rating, x.seen, SET, key), res: [] } } })) }, [day, key, puzzles])
  if (!day) return null

  const finished = cur >= day.ids.length
  const id = extra ?? day.ids[cur]
  const p = id ? by.get(id) : undefined
  const settle = (clean: boolean) => {
    if (!p) return
    set((x) => {
      const want = 1 / (1 + 10 ** ((p[3] - x.rating) / 400)), k = x.seen.length < 20 ? 40 : 20
      const d = x.days[key]
      return {
        rating: Math.round(x.rating + k * ((clean ? 1 : 0) - want)), seen: [...x.seen.filter((i) => i !== p[0]), p[0]].slice(-900),
        ...(extra ? {} : { days: { ...x.days, [key]: { ...d, res: [...d.res, clean ? 1 : 0] } } }),
      }
    })
    setReady(true)
  }
  const more = () => { setReady(false); setExtra(choose(puzzles, s.rating, s.seen, 1, key + s.seen.length)[0]) }
  const n = streak(s.days), right = day.res.filter(Boolean).length
  const nextLesson = lessons.find((l) => l.id === s.last && !s.lessons[l.id]?.done) ?? lessons.find((l) => !s.lessons[l.id]?.done)

  const next = ready && (extra
    ? <div className="row"><button className="btn quiet" onClick={() => { setExtra(null); setReady(false) }}>Stop</button><button className="btn" onClick={more}>Another one</button></div>
    : <button className="btn" onClick={() => { setReady(false); setCur(cur + 1) }}>{cur + 1 < day.ids.length ? 'Next puzzle' : 'Finish'}</button>)

  return (
    <section className="page today">
      <header className="top">
        <h1>{extra ? 'More practice' : finished ? 'Done for today' : 'Daily puzzles'}</h1>
        <p>{n > 1 ? `${n} days in a row. ` : ''}Your puzzle level is {s.rating}.</p>
        <ol className="dots" aria-label="Today's five puzzles">{day.ids.map((i, k) => <li key={i} className={k < day.res.length ? (day.res[k] ? 'ok' : 'no') : !extra && k === cur ? 'now' : ''} aria-label={k < day.res.length ? (day.res[k] ? 'solved' : 'missed') : 'to do'} />)}</ol>
      </header>
      {p && (extra || !finished) ? (
        <>
          <Solver key={p[0]} puzzle={p} onDone={settle} after={next} />
        </>
      ) : (
        <div className="wrap">
          <p className="big">{right} of {day.ids.length} solved first time</p>
          <button className="btn" onClick={more}>Practise more</button>
        </div>
      )}
      {nextLesson && !extra && <button className="go" onClick={() => startLesson(nextLesson.id)}><span>{s.lessons[nextLesson.id]?.step ? 'Continue the book' : 'Next in the book'}</span><b>{nextLesson.title}</b></button>}
    </section>
  )
}
