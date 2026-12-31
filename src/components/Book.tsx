import type { Chapter, Lesson } from '../types'
import { useStore } from '../store'
import { startLesson } from './Lesson'
import { Version } from './Version'

export function Book({ lessons, chapters }: { lessons: Lesson[]; chapters: Chapter[] }) {
  const s = useStore()
  const n = lessons.filter((l) => s.lessons[l.id]?.done).length
  const cur = lessons.find((l) => l.id === s.last && !s.lessons[l.id]?.done) ?? lessons.find((l) => !s.lessons[l.id]?.done)
  return (
    <section className="page">
      <header className="top"><h1>Chess Fundamentals</h1><p>José Raúl Capablanca, 1921. {n ? `${n} of ${lessons.length} lessons finished.` : `${lessons.length} lessons, the whole book in order.`}</p></header>
      {cur && <button className="go" onClick={() => startLesson(cur.id)}><span>{s.lessons[cur.id]?.step ? 'Continue' : 'Start'}</span><b>{cur.title}</b></button>}
      {chapters.map((c) => {
        const mine = lessons.filter((l) => l.ch === c.n), d = mine.filter((l) => s.lessons[l.id]?.done).length
        return (
          <details key={c.n} open={cur?.ch === c.n}>
            <summary><span>{c.n === 'games' ? 'Part II' : `Chapter ${c.n}`}</span><b>{c.title}</b><small>{d}/{mine.length}</small></summary>
            {c.n === 'games' ? <div className="sec"><ul>{mine.map((l) => { const p = s.lessons[l.id]; return <li key={l.id}><button onClick={() => startLesson(l.id)}><i className={p?.done ? 'done' : p?.step ? 'part' : ''} aria-label={p?.done ? 'Finished' : p?.step ? 'Started' : 'New'} /><span>{l.title}<small>{l.game!.about}</small></span><small>{l.game!.where.match(/\d{4}/)?.[0]}</small></button></li> })}</ul></div> : c.sections.map((x) => (
              <div key={x.n} className="sec">
                <h3>{x.n}. {x.title}</h3>
                <ul>{mine.filter((l) => l.sec === x.n).map((l) => {
                  const p = s.lessons[l.id]
                  return <li key={l.id}><button onClick={() => startLesson(l.id)}><i className={p?.done ? 'done' : p?.step ? 'part' : ''} aria-label={p?.done ? 'Finished' : p?.step ? 'Started' : 'New'} /><span>{l.title}</span><small>{l.ex ? `${l.ex}${l.part ?? ''}` : ''}</small></button></li>
                })}</ul>
              </div>
            ))}
          </details>
        )
      })}
      <div className="about">
        <h3>About this edition</h3>
        <p>The words are Capablanca's from the 1921 edition, which is in the public domain. The old English move notation is rewritten as algebraic, so the wording may differ in places from a modern algebraic printing. A few misprints are corrected, and lesson titles are ours.</p>
        <p>Puzzles come from the Lichess open database (CC0). Chess pieces by Cburnett and Rfc1394, Wikimedia Commons, recoloured, <a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a>.</p>
        <p>Lesson practice, level 6 and game reviews use <a href="https://github.com/nmrugg/stockfish.js">Stockfish.js 19</a>, free software under the GPL 3.0. Levels 1 to 5 are the app's own engine.</p>
        <Version />
      </div>
    </section>
  )
}
