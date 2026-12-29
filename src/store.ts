import { useSyncExternalStore } from 'react'
import type { Side } from './types'
import type { Review } from './review/judge'

export interface Day { ids: string[]; res: number[] }
export interface Game { start: string; moves: string[]; level: number; me: Side; from?: string; resigned?: boolean; agreed?: boolean; id?: number
  /** the lesson this position is from, when it is practice against the strongest play */
  practice?: string }
/** A finished game, with the engine's look at it once that has been done. */
export interface Past { id: number; day: string; game: Game; result: 'won' | 'lost' | 'drew'; how: string; review?: Review; acc?: number }
/** The free board opened from a lesson. `by` says who made each move: u for the person, c for the computer. */
export interface Tryout { lesson: string; start: string; last: string | null; moves: string[]; by: string; n: number }
export interface State {
  v: 1
  tab: 'today' | 'book' | 'play'
  lesson: string | null
  last: string | null
  lessons: Record<string, { step: number; done?: boolean }>
  /** in long games: follow along instead of finding each move */
  follow: boolean
  past: Past[]
  review: number | null
  rating: number
  seen: string[]
  days: Record<string, Day>
  game: Game | null
  level: number
  coach: boolean
  tryout: Tryout | null
  /** on the free board, the computer answers each move */
  replies: boolean
}

const KEY = 'chess-companion'
const fresh: State = { v: 1, tab: 'today', lesson: null, last: null, lessons: {}, follow: true, past: [], review: null, rating: 900, seen: [], days: {}, game: null, level: 3, coach: true, tryout: null, replies: false }

// The preview in chat hands its state to the next version of the page; elsewhere this is simply absent.
interface Hot { data?: { state?: State }; snapshot?: (f: () => { state: State }) => void }
const hot = (window as unknown as { claude?: { hot?: Hot } }).claude?.hot

function read(): State {
  try { const s = localStorage.getItem(KEY); if (s) return { ...fresh, ...JSON.parse(s) } } catch { /* storage can be blocked */ }
  return { ...fresh, ...hot?.data?.state }
}
let state = read()
const subs = new Set<() => void>()
hot?.snapshot?.(() => ({ state }))

export function set(patch: Partial<State> | ((s: State) => Partial<State>)) {
  state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) }
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch {
    try { localStorage.setItem(KEY, JSON.stringify({ ...state, past: state.past.slice(0, 5) })) } catch { /* keep going without storage */ }
  }
  subs.forEach((f) => f())
}
/** Keeps the finished game, replacing an earlier ending of the same one. */
export const keep = (p: Past) => set((s) => {
  const old = s.past.find((x) => x.id === p.id)
  if (old && old.how === p.how && old.game.moves.join() === p.game.moves.join()) return {} // already there, perhaps reviewed
  return { past: [p, ...s.past.filter((x) => x.id !== p.id)].slice(0, 30) }
})
export const get = () => state
export const useStore = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => state)

export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Days in a row with the whole daily set finished, today counted once it is done. */
export function streak(days: State['days']): number {
  const full = (k: string) => !!days[k] && days[k].res.length >= days[k].ids.length
  const d = new Date()
  let n = 0
  if (!full(dayKey(d))) d.setDate(d.getDate() - 1)
  while (full(dayKey(d))) { n++; d.setDate(d.getDate() - 1) }
  return n
}
