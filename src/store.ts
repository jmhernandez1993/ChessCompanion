import { useSyncExternalStore } from 'react'
import type { Side } from './types'

export interface Day { ids: string[]; res: number[] }
export interface Game { start: string; moves: string[]; level: number; me: Side; from?: string; resigned?: boolean }
export interface State {
  v: 1
  tab: 'today' | 'book' | 'play'
  lesson: string | null
  last: string | null
  lessons: Record<string, { step: number; done?: boolean }>
  rating: number
  seen: string[]
  days: Record<string, Day>
  game: Game | null
  level: number
  coach: boolean
}

const KEY = 'chess-companion'
const fresh: State = { v: 1, tab: 'today', lesson: null, last: null, lessons: {}, rating: 900, seen: [], days: {}, game: null, level: 3, coach: true }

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
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* keep going without storage */ }
  subs.forEach((f) => f())
}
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
