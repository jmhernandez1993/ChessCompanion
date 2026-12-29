import EngineWorker from './worker?worker&inline'
import type { Ask, Reply } from './engine'

let worker: Worker | null = null
let next = 1
const waiting = new Map<number, (r: Reply) => void>()

/** Asks the engine, off the main thread. */
export function ask(q: Ask): Promise<Reply> {
  if (!worker) {
    worker = new EngineWorker()
    worker.onmessage = (e: MessageEvent<Reply & { id: number }>) => { waiting.get(e.data.id)?.(e.data); waiting.delete(e.data.id) }
  }
  const id = next++
  return new Promise((ok) => { waiting.set(id, ok); worker!.postMessage({ id, ...q }) })
}

/** Runs many questions on a few workers at once; stop() ends it early. */
export function askAll(qs: Ask[], onOne: (i: number, r: Reply) => void): { done: Promise<void>; stop: () => void } {
  const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1, qs.length))
  const ws = Array.from({ length: n }, () => new EngineWorker())
  let next = 0, left = qs.length, over: () => void = () => {}
  const stop = () => { ws.forEach((w) => w.terminate()); over() }
  const done = new Promise<void>((ok) => {
    over = ok
    if (!left) return stop()
    for (const w of ws) {
      const give = () => { if (next < qs.length) { w.postMessage({ id: next, ...qs[next] }); next++ } }
      w.onmessage = (e: MessageEvent<Reply & { id: number }>) => { onOne(e.data.id, e.data); if (--left) give(); else stop() }
      give()
    }
  })
  return { done, stop }
}

export const LEVELS = [
  { n: 1, note: 'Often leaves pieces hanging', depth: 1, ms: 200, noise: 90, slip: 0.35 },
  { n: 2, note: 'Sees captures, misses plans', depth: 2, ms: 300, noise: 60, slip: 0.18 },
  { n: 3, note: 'Makes a mistake now and then', depth: 3, ms: 500, noise: 35, slip: 0.09 },
  { n: 4, note: 'Punishes loose pieces', depth: 4, ms: 800, noise: 18, slip: 0.03 },
  { n: 5, note: 'Solid, few gifts', depth: 6, ms: 1000, noise: 0, slip: 0 },
  { n: 6, note: 'Stockfish, stronger than any human', depth: 30, ms: 2200, noise: 0, slip: 0 },
]
