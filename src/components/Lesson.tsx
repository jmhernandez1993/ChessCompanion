import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import type { Lesson as L, Para, Run, Side } from '../types'
import { get, set, useStore } from '../store'
import { drill, invite, startPractice } from '../practice'
import { warm } from '../engine/stockfish'
import handovers from '../data/handovers.json'
import { Board } from './Board'
import { ExploreBar, ExploreFoot, openTry, playable, useExplore } from './Explore'

interface Pos { fen: string; last: string | null }

/** Where each main-line move sits in the text. */
function locate(l: L) {
  const at: Record<number, [number, number]> = {}
  l.body.forEach((p, i) => p.r?.forEach((r, j) => { if (typeof r !== 'string' && 'm' in r) at[r.m] = [i, j] }))
  return at
}
/** Places where the book tells the reader to work a position out, and which position that is. */
const handover = (id: string) => (handovers as Record<string, { at: number; ply?: number; fen?: string; last?: string; note?: string }>)[id]
const words = (r: Run) => (typeof r === 'string' ? r : 'v' in r ? r.v : 'q' in r ? r.q : '')

export function LessonView({ lesson, next }: { lesson: L; next: L | null }) {
  const store = useStore(), saved = store.lessons[lesson.id]
  const plies = lesson.line.length
  const long = plies > 40, follow = long && store.follow // whole games can be read along instead of guessed
  const [step, setStep] = useState(() => (saved?.done ? 0 : Math.min(saved?.step ?? 0, plies)))
  const [peek, setPeek] = useState<{ fen: string; last: string | null; name: string } | null>(null)
  const [say, setSay] = useState<{ text: string; tone: 'bad' | 'good' | ''; at: number } | null>(null)
  const [misses, setMisses] = useState(0)
  const [marks, setMarks] = useState<string[]>([])
  const [bad, setBad] = useState<string | null>(null)
  const here = useRef<HTMLSpanElement>(null)
  const scroller = useRef<HTMLDivElement>(null)

  const at = useMemo(() => locate(lesson), [lesson])
  const pos = useMemo<Pos[]>(() => {
    const out: Pos[] = [{ fen: lesson.start, last: null }]
    if (!plies) return out
    const g = new Chess(lesson.start)
    for (const san of lesson.line) { const m = g.move(san); out.push({ fen: g.fen(), last: m.from + m.to }) }
    return out
  }, [lesson, plies])

  // in a whole game the opening moves are shown until the first real comment
  const open = useMemo(() => {
    if (!long) return 0
    for (let n = 1; n < plies; n++) {
      const a = at[n], b = at[n + 1]
      if (!a || !b) continue
      let len = 0
      for (let i = a[0]; i <= b[0]; i++) (lesson.body[i].r ?? []).forEach((r, k) => { if ((i > a[0] || k > a[1]) && (i < b[0] || k < b[1])) len += words(r).length })
      if (len > 60) return Math.max(n, 6)
    }
    return 6
  }, [long, plies, at, lesson])

  const done = step >= plies, known = !!saved?.done
  const turn = pos[step].fen.split(' ')[1] as Side
  const mine = !done && turn === lesson.hero && !follow && step >= open
  const stop = done ? null : at[step + 1]

  // How much text stands between the last move and the next one: a long note waits for "Continue".
  const between = useMemo(() => {
    if (done) return 0
    const a = step ? at[step] : [-1, 0], b = at[step + 1]
    if (!a || !b) return 0
    let n = 0
    for (let i = Math.max(a[0], 0); i <= b[0]; i++) {
      const rs = lesson.body[i].r ?? ['x'.repeat(200)]
      rs.forEach((r, j) => { if ((i > a[0] || j > a[1]) && (i < b[0] || j < b[1])) n += words(r).trim().length })
    }
    return n
  }, [step, done, at, lesson])
  const silent = !done && !at[step + 1]
  const auto = !done && !mine && !follow && step > 0 && between < 60 && step >= open

  const x = useExplore(store.tryout?.lesson === lesson.id ? store.tryout : null), free = !!x
  const tall = useRef(0), moved = useRef<number | null>(null)
  useLayoutEffect(() => { // the end of the text stays in view when the free board's rows appear, and goes back afterwards
    const sc = scroller.current
    if (!sc) return
    if (free) { moved.current ??= tall.current ? tall.current - sc.clientHeight : 0; sc.scrollTop += moved.current } else { sc.scrollTop -= moved.current ?? 0; moved.current = null }
    tall.current = sc.clientHeight
  }, [free])
  const look = (p: Pos, title: string) => { if (free && playable(p.fen)) openTry(lesson.id, p.fen, p.last); else if (!free) setPeek({ ...p, name: title }) }

  const go = (to: number) => {
    setStep(to); setPeek(null); setMisses(0); setMarks([]); setBad(null)
    set((s) => ({ tryout: null, last: lesson.id, lessons: { ...s.lessons, [lesson.id]: { step: to, done: s.lessons[lesson.id]?.done || to >= plies } } }))
  }
  useEffect(() => { set({ last: lesson.id }) }, [lesson.id])
  useEffect(() => { if (done && drill(lesson.id)) warm() }, [done, lesson.id])
  useEffect(() => {
    if ((!auto && !silent) || free) return
    const t = setTimeout(() => go(step + 1), 650)
    return () => clearTimeout(t)
  })
  useEffect(() => {
    const el = here.current, sc = scroller.current
    if (!el || !sc || step === 0) return
    const y = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop
    sc.scrollTo({ top: y - sc.clientHeight * 0.55, behavior: 'smooth' })
  }, [step])

  const onMove = (m: { from: string; to: string; promotion?: string }) => {
    const g = new Chess(pos[step].fen), r = g.move(m)
    if (r.san === lesson.line[step]) { setSay({ text: `${r.san}. That's the book's move.`, tone: 'good', at: step + 1 }); go(step + 1); return }
    const fen4 = r.after.split(' ').slice(0, 2).join(' ')
    const known = lesson.body.some((p) => p.r?.some((x) => typeof x !== 'string' && 'v' in x && x.f.split(' ').slice(0, 2).join(' ') === fen4))
    const n = misses + 1
    setMisses(n); setBad(m.to); setTimeout(() => setBad(null), 700)
    if (n >= 2) setMarks([pos[step + 1].last!.slice(0, 2)])
    setSay({ at: step, tone: 'bad', text: g.isCheckmate() ? `${r.san} is mate too. The book gets there another way.` : known ? `${r.san} comes up in the text as a side line. Look for the main move.` : n >= 2 ? `Not ${r.san}. The piece to move is marked.` : `${r.san} is legal, but Capablanca plays something else.` })
  }

  const view: Pos = peek ?? pos[step], hand = handover(lesson.id)
  const dead = useMemo(() => !lesson.board || !playable(view.fen), [lesson, view.fen])
  const lit = x ? store.tryout!.start : view.fen // the move in the text that the board shows
  let em = false
  const text = (s: string, key: string) => s.split('_').map((x, i) => { if (i) em = !em; return x && (em ? <em key={key + i}>{x}</em> : <span key={key + i}>{x}</span>) })
  const para = (p: Para, i: number) => {
    if (p.fig) return <div key={i} className="fig"><Board fen={`${p.fig} w - - 0 1`} mini /></div>
    em = false
    const cut = stop && i === stop[0] ? stop[1] : Infinity
    return (
      <p key={i} className={p.t ? 'moves' : undefined}>
        {p.r!.slice(0, cut).map((r, j) => {
          const k = `${i}-${j}-`
          if (typeof r === 'string') return text(r, k)
          if ('q' in r) return <button key={k} className="sq" onClick={() => setMarks((m) => (m[0] === r.q ? [] : [r.q]))}>{r.q}</button>
          if ('m' in r) {
            const on = free ? lit === pos[r.m].fen : r.m === step && !peek
            return <button key={k} className={`mv${on ? ' on' : ''}`} onClick={() => (r.m === step && !free ? setPeek(null) : look(pos[r.m], 'Earlier position'))}>{r.n && <i>{r.n}</i>}{lesson.line[r.m - 1]}{r.k}</button>
          }
          return <button key={k} className={`mv side${(free || peek) && lit === r.f + ' 0 1' ? ' on' : ''}`} onClick={() => look({ fen: r.f + ' 0 1', last: r.a }, 'Side line')}>{r.n && <i>{r.n}</i>}{r.v}{r.k}</button>
        })}
        {hand?.at === i && cut === Infinity && (hand.ply ?? 0) <= step && <><span className="ours">{hand.note}</span><button className="btn quiet turn-in" onClick={() => { moved.current = 0; if (hand.fen) openTry(lesson.id, hand.fen, hand.last ?? null); else openTry(lesson.id, pos[hand.ply!].fen, pos[hand.ply!].last) }}>Work it out on the board</button></>}
        {cut !== Infinity && <span ref={here} className="gap">{mine ? 'your move' : '…'}</span>}
      </p>
    )
  }
  const shown = stop ? lesson.body.slice(0, stop[0] + 1) : lesson.body
  const who = turn === 'w' ? 'White' : 'Black'

  return (
    <section className={`lesson${free ? ' trying' : ''}`}>
      <header className="bar">
        <button className="back" aria-label="Back to the book" onClick={() => set({ lesson: null, tryout: null, tab: 'book' })}><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg></button>
        <div><h1>{lesson.title}</h1><p>{lesson.game ? `Game ${lesson.game.n}, ${lesson.game.where}` : lesson.ex ? `Example ${lesson.ex}${lesson.part ? `, part ${lesson.part}` : ''}` : `Section ${lesson.sec}`}</p></div>
        {long && !done && !free && <button className="mode" onClick={() => { setSay(null); setPeek(null); set({ follow: !follow }) }}>{follow ? 'Find the moves' : 'Just follow'}</button>}
        {plies > 0 && <progress max={plies} value={step} aria-label="Lesson progress" />}
      </header>
      {lesson.board && (
        <div className="stage">
          {x ? <Board fen={x.fen} last={x.last} side={lesson.hero} can={x.can} marks={marks} arrow={x.arrow} onMove={x.move} />
            : <Board fen={view.fen} last={view.last} side={lesson.hero} can={mine && !peek ? lesson.hero : null} marks={marks} bad={bad} onMove={onMove} />}
        </div>
      )}
      {x && <ExploreBar x={x} />}
      <div className="read" ref={scroller}>
        {lesson.game && <p className="meta">White: {lesson.game.white}. Black: {lesson.game.black}. {lesson.game.opening}. {lesson.game.result === '1-0' ? 'White' : 'Black'} wins, and you see it from the winner's side.</p>}
        {!done && step === 0 && known && drill(lesson.id) && <div className="again"><p>You have finished this lesson.</p><button className="btn quiet" onClick={() => startPractice(lesson)}>Play this position</button></div>}
        {shown.map(para)}
        {done && (
          <div className="end">
            <h2>{plies ? 'Lesson finished' : 'End of this section'}</h2>
            {(plies > 0 || drill(lesson.id)) && <p>{lesson.game ? 'Go through it again and try to find the winner\'s moves yourself.' : invite(drill(lesson.id))}</p>}
            <div className="row">
              {plies > 0 && <button className="btn quiet" onClick={() => { setSay(null); if (long) set({ follow: false }); go(0); scroller.current?.scrollTo({ top: 0 }) }}>Repeat it</button>}
              {drill(lesson.id) && <button className="btn quiet" onClick={() => startPractice(lesson)}>Play this position</button>}
            </div>
          </div>
        )}
      </div>
      <footer className="act">
        {!free && !dead && <button className="explore" disabled={auto || silent} onClick={() => { setMarks([]); openTry(lesson.id, view.fen, view.last) }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M3 12h18M12 3L9 6m3-3l3 3M12 21l-3-3m3 3l3-3M3 12l3-3m-3 3l3 3M21 12l-3-3m3 3l-3 3" /></svg>Explore</button>}
        {x ? <ExploreFoot x={x} /> : peek ? (
          <><p>{peek.name}. The lesson is waiting where you left it.</p><button className="btn" onClick={() => setPeek(null)}>Go back</button></>
        ) : done ? (
          <button className="btn wide" onClick={() => { go(plies); set({ lesson: next?.id ?? null, tab: 'book' }) }}>{next ? `Next: ${next.title}` : 'Back to the book'}</button>
        ) : follow ? (
          <>
            <button className="btn quiet narrow" aria-label="Previous move" disabled={!step} onClick={() => go(step - 1)}>‹</button>
            <button className="btn wide" onClick={() => go(step + 1)}>Next move</button>
          </>
        ) : mine ? (
          <>
            <p className={say?.at === step ? say.tone : undefined} aria-live="polite">{say && say.at === step ? say.text : step ? `${who === 'White' ? 'Black' : 'White'} played ${lesson.line[step - 1]}. What does the book play now?` : `${who} to move. Find the book's move.`}</p>
            <button className="btn quiet" onClick={() => { setSay({ text: `The book plays ${lesson.line[step]}.`, tone: '', at: step + 1 }); go(step + 1) }}>Show move</button>
          </>
        ) : (
          <>
            <p className={say?.tone} aria-live="polite">{say?.text ?? step < open ? 'The opening moves first.' : `${who} replies next.`}</p>
            <button className="btn" onClick={() => { setSay(null); go(step + 1) }} disabled={auto}>Continue</button>
          </>
        )}
      </footer>
    </section>
  )
}
export const startLesson = (id: string) => set({ lesson: id, tryout: null, tab: 'book', last: id })
export const lessonStep = (id: string) => get().lessons[id]
