import { useEffect, useState } from 'react'
import chapters from './data/chapters.json'
import type { Chapter, Lesson, Puzzle } from './types'
import { set, useStore } from './store'
import { drill, practiceGame } from './practice'
import { Book } from './components/Book'
import { LessonView } from './components/Lesson'
import { Play } from './components/Play'
import { ReviewView } from './components/Review'
import { Today } from './components/Today'

const load = async <T,>(f: string): Promise<T> => { const r = await fetch(`./data/${f}.json`); if (!r.ok) throw new Error(f); return r.json() }
const TABS = [
  ['today', 'Puzzles', 'M8 4h4a2 2 0 114 0h4v5a2 2 0 100 4v5H8v-5a2 2 0 110-4z'],
  ['book', 'Book', 'M4 5c3-1.500 6-1 8 1 2-2 5-2.500 8-1v13c-3-1.500-6-1-8 1-2-2-5-2.500-8-1zM12 6v13'],
  ['play', 'Play', 'M12 4a3 3 0 012 5.200c0 3 1 5 3 7.300H7c2-2.300 3-4.300 3-7.300A3 3 0 0112 4zM6 20h12'],
] as const

export function App() {
  const s = useStore()
  const [lessons, setLessons] = useState<Lesson[] | null>(null)
  const [puzzles, setPuzzles] = useState<Puzzle[] | null>(null)
  const [fail, setFail] = useState(false)
  const get = () => { setFail(false); Promise.all([load<Lesson[]>('lessons').then(setLessons), load<Puzzle[]>('puzzles').then(setPuzzles)]).catch(() => setFail(true)) }
  useEffect(get, [])

  // lesson positions started before practice had its own strong opponent
  const old = s.game?.from && !s.game.practice ? lessons?.find((l) => l.title === s.game!.from) : undefined
  useEffect(() => {
    const d = drill(old?.id)
    if (old && d) set((x) => (!x.game ? {} : !x.game.moves.length || d.skip || d.me ? { game: practiceGame(old, d) } : { game: { ...x.game, practice: old.id, level: 6 } }))
  }, [old])

  if (fail) return <main className="wait"><p>The lessons did not load. Check your connection.</p><button className="btn" onClick={get}>Try again</button></main>
  if (!lessons || !puzzles) return <main className="wait"><p>Setting up the board…</p></main>
  const i = lessons.findIndex((l) => l.id === s.lesson)
  if (s.tab === 'book' && i >= 0) return <main className="full"><LessonView key={lessons[i].id} lesson={lessons[i]} next={lessons[i + 1] ?? null} /></main>
  const past = s.tab === 'play' && s.review != null ? s.past.find((p) => p.id === s.review) : undefined
  if (past) return <ReviewView key={past.id} past={past} lessons={lessons} />
  return (
    <>
      <main>{s.tab === 'book' ? <Book lessons={lessons} chapters={chapters as Chapter[]} /> : s.tab === 'play' ? <Play /> : <Today puzzles={puzzles} lessons={lessons} />}</main>
      <nav aria-label="Main">{TABS.map(([k, t, d]) => <button key={k} aria-current={s.tab === k ? 'page' : undefined} onClick={() => set({ tab: k, lesson: null })}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>{t}</button>)}</nav>
    </>
  )
}
