// Stockfish, run as a separate worker and spoken to in UCI. Used where the computer must be at its best:
// lesson practice, level 6 and game reviews. If it cannot start, the app's own engine takes over at full strength.
import { ask } from './client'

const MATE = 30000
export interface Verdict {
  move: string | null
  /** centipawns for the side to move; a mate in n is just under 30000 */
  score: number
  /** chances of winning, drawing and losing with best play, out of 1000 */
  wdl: [number, number, number]
  line: string[]
  /** score of the second-best move, when asked for */
  second?: number
}
interface Ask { start: string; moves?: string[]; ms: number; two?: boolean }

export class Fish {
  private w: Worker | null = null
  private hear: (l: string) => void = () => {}
  private tail: Promise<unknown> = Promise.resolve()
  readonly ready: Promise<boolean>

  constructor() {
    this.ready = new Promise((ok) => {
      const fail = () => { this.w?.terminate(); this.w = null; ok(false) }
      const late = setTimeout(fail, 60000)
      try {
        if (!WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]))) throw 0
        new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])) // refuses at once where WebAssembly is not allowed
        const at = (f: string) => new URL(`./engine/${f}`, document.baseURI).href
        this.w = new Worker(`${at('stockfish.js')}#${encodeURIComponent(at('stockfish.wasm'))}`)
        this.w.onerror = () => { clearTimeout(late); fail() }
        this.w.onmessage = (e) => String(e.data).split('\n').forEach((l) => this.hear(l))
        this.hear = (l) => {
          if (l === 'uciok') { this.say('setoption name UCI_ShowWDL value true'); this.say('setoption name Hash value 16'); this.say('isready') }
          if (l === 'readyok') { clearTimeout(late); ok(true) }
        }
        this.say('uci')
      } catch { clearTimeout(late); fail() }
    })
  }
  private say(s: string) { this.w?.postMessage(s) }
  stop() { this.w?.terminate(); this.w = null }

  /** One question at a time; null when the engine is not available. */
  go(q: Ask): Promise<Verdict | null> {
    const run = async () => {
      if (!(await this.ready) || !this.w) return null
      return new Promise<Verdict>((ok) => {
        const v: Verdict = { move: null, score: 0, wdl: [0, 1000, 0], line: [] }
        this.hear = (l) => {
          if (l.startsWith('info') && !/bound/.test(l)) {
            const s = l.match(/ score (cp|mate) (-?\d+)/)
            if (!s) return
            const n = +s[2], score = s[1] === 'cp' ? n : n > 0 ? MATE - 2 * n + 1 : -MATE - 2 * n
            if (/ multipv 2 /.test(l)) { v.second = score; return }
            v.score = score
            const w = l.match(/ wdl (\d+) (\d+) (\d+)/), pv = l.match(/ pv (.+)$/)
            v.wdl = w ? [+w[1], +w[2], +w[3]] : s[1] === 'mate' ? (n > 0 ? [1000, 0, 0] : [0, 0, 1000]) : v.wdl
            if (pv) v.line = pv[1].trim().split(' ').slice(0, 8)
          } else if (l.startsWith('bestmove')) { const m = l.split(' ')[1]; v.move = m && m !== '(none)' ? m : null; this.hear = () => {}; ok(v) }
        }
        this.say(`setoption name MultiPV value ${q.two ? 2 : 1}`)
        this.say(`position fen ${q.start}${q.moves?.length ? ` moves ${q.moves.join(' ')}` : ''}`)
        this.say(`go movetime ${q.ms}`)
      })
    }
    const p = this.tail.then(run, run)
    this.tail = p
    return p
  }
}

let one: Fish | null = null
let own = false
/** Starts loading the engine early, so it is there when a practice game begins. Called again, it retries a failed start. */
export const warm = () => {
  if (one) return
  const f = (one = new Fish())
  void f.ready.then((ok) => { if (!ok) one = null })
}
/** True while the app's own engine is standing in for Stockfish. */
export const standIn = () => own

/** The strongest answer available for the position after `moves`. `fen` is that same position. */
export async function strong(fen: string, start: string, moves: string[], ms: number): Promise<Verdict> {
  if (!one && !own) warm()
  // nobody should wait long for a slow download: the own engine takes this move, and Stockfish joins when it is ready
  const f: Fish | null = one
  const ok = !!f && (await Promise.race([f.ready, new Promise<boolean>((r) => setTimeout(() => r(false), own ? 0 : 8000))]))
  const v = ok ? await f!.go({ start, moves, ms }) : null
  own = !v
  if (v) return v
  const r = await ask({ fen, depth: 30, ms: ms * 2, line: true }), p = 1 / (1 + Math.exp(-0.012 * r.score))
  const w = Math.max(0, Math.round((2 * p - 1) * 1000)), l = Math.max(0, Math.round((1 - 2 * p) * 1000))
  return { move: r.move, score: r.score, wdl: [w, 1000 - w - l, l], line: r.line ?? [] }
}

/** Goes through a whole game, two engines side by side. Null when Stockfish is not available. */
export function strongAll(fens: string[], ms: number, onOne: () => void): { done: Promise<Verdict[] | null>; stop: () => void } {
  const team = [new Fish(), new Fish()], out: Verdict[] = []
  let next = 0, off = false
  const stop = () => { off = true; team.forEach((f) => f.stop()) }
  const one = async (f: Fish) => {
    if (!(await f.ready)) return false
    while (next < fens.length && !off) { const i = next++; const v = await f.go({ start: fens[i], ms, two: true }); if (!v) return false; out[i] = v; onOne() }
    return true
  }
  const done = Promise.all(team.map(one)).then((r) => { stop(); return r.every(Boolean) ? out : null })
  return { done, stop }
}
