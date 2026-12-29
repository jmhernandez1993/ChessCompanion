import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import type { Lesson } from '../types'
import { set, type Past } from '../store'
import { askAll } from '../engine/client'
import { strong, strongAll } from '../engine/stockfish'
import type { Reply } from '../engine/engine'
import { accuracy, bookPositions, chance, isBad, judge, MARKS, parts, plans, type Judged, type Mark, type Review } from '../review/judge'
import { Board } from './Board'
import { startLesson } from './Lesson'

const tone = (m: Mark) => (m === 'book' ? 'bk' : m === 'slip' ? 'sl' : isBad(m) ? 'bd' : 'gd')
const close = () => set({ review: null, tab: 'play' })
const Close = () => <button className="back" aria-label="Close the review" onClick={close}><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg></button>
const headline = (p: Past) => (p.result === 'won' ? 'You won' : p.result === 'lost' ? 'You lost' : 'A draw')

/** Looks at every position, then checks how forced the best moves were. */
function Analyse({ past, book }: { past: Past; book: Set<string> }) {
  const [n, setN] = useState(0)
  const total = past.game.moves.length
  useEffect(() => {
    let live = true
    const { game } = past, g = new Chess(game.start), fens = [g.fen()]
    for (const m of game.moves) { g.move(parts(m)); fens.push(g.fen()) }
    const white = (i: number) => (fens[i].split(' ')[1] === 'w' ? 1 : -1)
    const finish = (rv: Review) => {
      if (!live) return
      const acc = accuracy(judge(game.start, game.moves, rv, game.me, book), game.me) ?? undefined
      set((x) => ({ past: x.past.map((p) => (p.id === past.id ? { ...p, review: rv, acc } : p)) }))
    }
    let stop = () => {}
    const own = () => { // without Stockfish: the app's own engine
      const got: Reply[] = [], ms = fens.length > 120 ? 180 : 260
      setN(0)
      const first = askAll(fens.map((fen) => ({ fen, depth: 30, ms, line: true })), (i, r) => { got[i] = r; if (live) setN((x) => x + 1) })
      stop = first.stop
      first.done.then(async () => {
        if (!live) return
        const rv: Review = { score: fens.map((_, i) => got[i].score * white(i)), line: got.map((r) => (r.line ?? []).join(' ')), second: {} }
        const mine = judge(game.start, game.moves, rv, game.me, book).filter((j) => j.side === game.me && j.mark === 'best')
        const s = askAll(mine.map((j) => ({ fen: j.before, depth: 8, ms: 90, skip: j.uci })), (k, r) => { if (r.move) rv.second[mine[k].ply - 1] = r.score * white(mine[k].ply - 1) })
        stop = s.stop
        await s.done
        finish(rv)
      })
    }
    const all = strongAll(fens, fens.length > 120 ? 120 : 180, () => { if (live) setN((x) => x + 1) })
    stop = all.stop
    all.done.then((v) => {
      if (!live) return
      if (!v) return own()
      const second: Review['second'] = {}
      v.forEach((x, i) => { if (x.second != null) second[i] = x.second * white(i) })
      finish({ score: v.map((x, i) => x.score * white(i)), line: v.map((x) => x.line.join(' ')), second })
    })
    return () => { live = false; stop() }
  }, [past.id]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="page">
      <header className="bar plain"><Close /><div><h1>Reviewing your game</h1><p>{headline(past)}, {past.how}</p></div></header>
      <div className="wrap wait-in"><p className="big">Looking at move {Math.min(total, Math.max(1, n))} of {total}</p><progress max={total + 1} value={n} /><p>Each position gets its own search. This takes a few seconds.</p></div>
    </section>
  )
}

function Graph({ js, start, me, at, onPick }: { js: Judged[]; start: number; me: 'w' | 'b'; at: number | null; onPick: (ply: number) => void }) {
  const s = me === 'w' ? 1 : -1, n = js.length, box = useRef<SVGSVGElement>(null)
  const y = (cp: number) => 100 - chance(cp * s) * 100
  const pts = [y(start), ...js.map((j) => y(j.score))].map((v, i) => `${(i / n) * 300},${v.toFixed(1)}`)
  const pick = (e: React.PointerEvent) => { if (e.type === 'pointermove' && !e.buttons) return; const b = box.current!.getBoundingClientRect(); onPick(Math.max(1, Math.min(n, Math.round(((e.clientX - b.left) / b.width) * n)))) }
  return (
    <div className="graph">
      <svg ref={box} viewBox="0 0 300 100" preserveAspectRatio="none" role="img" aria-label="Your winning chances through the game. Tap to jump to a move." onPointerDown={pick} onPointerMove={pick}>
        <polygon points={`0,100 ${pts.join(' ')} 300,100`} />
        <line x1="0" x2="300" y1="50" y2="50" />
        {at != null && <line className="here" x1={(at / n) * 300} x2={(at / n) * 300} y1="0" y2="100" />}
      </svg>
      {js.filter((j) => j.side === me && (isBad(j.mark) && j.mark !== 'slip' || j.mark === 'great')).map((j) => <i key={j.ply} className={tone(j.mark)} style={{ left: `${(j.ply / n) * 100}%`, top: `${y(j.score)}%` }} />)}
    </div>
  )
}

function Retry({ list, onDone }: { list: Judged[]; onDone: () => void }) {
  const [k, setK] = useState(0)
  const [say, setSay] = useState<{ t: string; tone: string } | null>(null)
  const [ok, setOk] = useState<{ fen: string; last: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [show, setShow] = useState(false)
  const [bad, setBad] = useState<string | null>(null)
  const j = list[k], s = j.side === 'w' ? 1 : -1
  const next = () => { if (k + 1 < list.length) { setK(k + 1); setSay(null); setOk(null); setShow(false) } else onDone() }
  const onMove = async (m: { from: string; to: string; promotion?: string }) => {
    const u = m.from + m.to + (m.promotion ?? ''), g = new Chess(j.before), r = g.move(m), fen = g.fen()
    if (u === j.best || g.isCheckmate()) { setOk({ fen, last: u.slice(0, 4) }); setSay({ t: `${r.san}. That is the strongest move.`, tone: 'good' }); return }
    if (u === j.uci) { setSay({ t: `${r.san} is what you played. Look for something else.`, tone: 'bad' }); return }
    setBusy(true)
    const [a, b] = await Promise.all([strong(fen, fen, [], 400), strong(j.before, j.before, [], 400)])
    setBusy(false)
    const lost = chance(b.score) - chance(-a.score)
    if (lost <= 0.05) { setOk({ fen, last: u.slice(0, 4) }); setSay({ t: `${r.san} works too. ${j.bestSan} was the computer's first choice.`, tone: 'good' }) }
    else { setBad(m.to); setTimeout(() => setBad(null), 700); setSay({ t: a.move ? `${r.san} runs into ${new Chess(fen).move(parts(a.move)).san}. Try again.` : 'That does not work. Try again.', tone: 'bad' }) }
  }
  return (
    <section className="lesson">
      <header className="bar"><button className="back" aria-label="Back to the review" onClick={onDone}><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg></button><div><h1>Try again</h1><p>Mistake {k + 1} of {list.length}</p></div></header>
      <div className="stage"><Board fen={ok?.fen ?? j.before} last={ok?.last} side={j.side} can={ok || busy || show ? null : j.side} arrow={show ? j.best : null} bad={bad} onMove={onMove} /></div>
      <div className="read talk"><p>You played <b>{j.no} {j.san}</b>. {s > 0 ? 'White' : 'Black'} to move: find something better.</p>{show && <p><b>{j.bestSan}</b> was the move. {j.why}</p>}</div>
      <footer className="act">
        <p className={say?.tone} aria-live="polite">{busy ? 'Checking…' : say?.t ?? ''}</p>
        {ok || show ? <button className="btn" onClick={next}>{k + 1 < list.length ? 'Next mistake' : 'Done'}</button> : <button className="btn quiet" onClick={() => { setShow(true); setSay(null) }}>Show answer</button>}
      </footer>
    </section>
  )
}

function Walk({ past, js, lessons }: { past: Past & { review: Review }; js: Judged[]; lessons: Lesson[] }) {
  const { game } = past, me = game.me, n = js.length
  const [at, setAt] = useState<number | null>(null)
  const [better, setBetter] = useState(false)
  const [retry, setRetry] = useState<Judged[] | null>(null)
  const go = (p: number | null) => { setAt(p); setBetter(false) }
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (at == null || retry) return; if (e.key === 'ArrowRight') go(Math.min(n, at + 1)); if (e.key === 'ArrowLeft') go(at > 1 ? at - 1 : null) }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [at, n, retry])

  const mine = js.filter((j) => j.side === me), errs = mine.filter((j) => isBad(j.mark) && j.mark !== 'slip'), redo = errs.length ? errs : mine.filter((j) => j.mark === 'slip')
  const turning = [...mine].filter((j) => isBad(j.mark)).sort((a, b) => b.lost - a.lost).slice(0, 3).sort((a, b) => a.ply - b.ply)
  const greats = mine.filter((j) => j.mark === 'great').slice(0, turning.length ? 1 : 2)
  const study = plans(game.start, js, me, past.result === 'won')
  const you = accuracy(js, me), it = accuracy(js, me === 'w' ? 'b' : 'w')
  const count = (side: string, ms: Mark[]) => js.filter((j) => j.side === side && ms.includes(j.mark)).length
  if (retry) return <main className="full"><Retry list={retry} onDone={() => setRetry(null)} /></main>

  const graph = <Graph js={js} start={past.review.score[0]} me={me} at={at} onPick={go} />
  if (at == null) {
    const opp = me === 'w' ? 'b' : 'w'
    const ROWS: [string, Mark[], string][] = [["In Capablanca's book", ['book'], 'bk'], ['Great finds', ['great'], 'gd'], ['Best or excellent', ['best', 'fine'], 'gd'], ['Good', ['good'], 'gd'], ['Inaccuracies', ['slip'], 'sl'], ['Mistakes', ['mistake', 'missed'], 'bd'], ['Blunders', ['blunder'], 'bd']]
    return (
      <main>
        <section className="page review">
          <header className="bar plain"><Close /><div><h1>{headline(past)}</h1><p>{past.how}, {game.practice ? game.from : `level ${game.level}`}</p></div></header>
          <div className="acc"><div><b>{you ?? '–'}</b><span>Your accuracy</span></div><div><b>{it ?? '–'}</b><span>Computer</span></div></div>
          {graph}
          <div className="row pad"><button className="btn" onClick={() => go(1)}>Walk through it</button>{redo.length > 0 && <button className="btn quiet" onClick={() => setRetry(redo)}>Retry {redo.length === 1 ? 'your mistake' : `${redo.length} mistakes`}</button>}</div>
          {(turning.length > 0 || greats.length > 0) && <h2>Turning points</h2>}
          <ul className="turn">{[...turning, ...greats].map((j) => <li key={j.ply}><button onClick={() => go(j.ply)}><b className={`chip ${tone(j.mark)}`}>{j.no} {j.san}{MARKS[j.mark].sign}</b><span>{j.why}</span></button></li>)}</ul>
          {study.length > 0 && <><h2>For your planning</h2><ul className="turn">{study.map((p) => { const l = lessons.find((x) => x.id === p.lesson); return <li key={p.text}><button onClick={() => { set({ review: null }); startLesson(p.lesson) }}><span>{p.text}</span><em>{l?.game ? `Game ${l.game.n}: ${l.game.about}` : `Lesson: ${l?.title}`}</em></button></li> })}</ul></>}
          <h2>Every move</h2>
          <table className="count"><thead><tr><th /><th>You</th><th>Computer</th></tr></thead><tbody>{ROWS.map(([t, ms, c]) => <tr key={t}><th><i className={c} />{t}</th><td>{count(me, ms)}</td><td>{count(opp, ms)}</td></tr>)}</tbody></table>
          <p className="fine">The computer is a sure judge of captures, threats and mates. On quiet plans, take its word more lightly.</p>
        </section>
      </main>
    )
  }
  const j = js[at - 1], m = MARKS[j.mark], key = js.find((x) => x.ply > at && x.side === me && (isBad(x.mark) || x.mark === 'great'))
  return (
    <main className="full">
      <section className="lesson walk">
        <header className="bar"><button className="back" aria-label="Back to the summary" onClick={() => go(null)}><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg></button><div><h1>Game review</h1><p>Move {at} of {n}</p></div></header>
        {graph}
        <div className="stage"><Board fen={better ? j.before : j.after} last={better ? null : j.uci.slice(0, 4)} side={me} arrow={better ? j.best : null} badge={!better && m.sign ? { sq: j.uci.slice(2, 4), sign: m.sign, tone: tone(j.mark) } : null} /></div>
        <div className="read talk" aria-live="polite">
          <p className="verdict"><b className={`chip ${tone(j.mark)}`}>{j.no} {j.san}{m.sign}</b> <span>{m.name}{j.side !== me ? ', by the computer' : ''}</span></p>
          <p>{j.why}</p>
          {j.best !== j.uci && !['book', 'fine'].includes(j.mark) && <div className="row"><button className="btn quiet" onClick={() => setBetter(!better)}>{better ? `Back to ${j.san}` : `Show ${j.bestSan}`}</button>{j.side === me && isBad(j.mark) && <button className="btn quiet" onClick={() => setRetry([j])}>Try it myself</button>}</div>}
        </div>
        <footer className="act step">
          <button className="btn quiet" aria-label="Previous move" onClick={() => go(at > 1 ? at - 1 : null)}>‹</button>
          <button className="btn quiet" aria-label="Next move" disabled={at >= n} onClick={() => go(at + 1)}>›</button>
          <button className="btn" onClick={() => go(key ? key.ply : null)}>{key ? 'Next key moment' : 'Summary'}</button>
        </footer>
      </section>
    </main>
  )
}

export function ReviewView({ past, lessons }: { past: Past; lessons: Lesson[] }) {
  const book = useMemo(() => bookPositions(lessons), [lessons])
  const js = useMemo(() => (past.review ? judge(past.game.start, past.game.moves, past.review, past.game.me, book) : null), [past, book])
  return js && past.review ? <Walk past={past as Past & { review: Review }} js={js} lessons={lessons} /> : <main><Analyse past={past} book={book} /></main>
}
