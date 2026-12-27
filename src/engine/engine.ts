// A small chess engine: 0x88 board, alpha-beta with quiescence, tapered piece-square evaluation.
// Strong enough to punish mistakes, small enough to run on a phone.

const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6
const LET = ' pnbrqk'
const MG = [0, 82, 337, 365, 477, 1025, 0]
const EG = [0, 94, 281, 297, 512, 936, 0]
const PHASE = [0, 0, 1, 1, 2, 4, 0]

// Piece-square tables (PeSTO), a8 first.
const T: Record<number, [number[], number[]]> = {
  [P]: [
    [0,0,0,0,0,0,0,0,98,134,61,95,68,126,34,-11,-6,7,26,31,65,56,25,-20,-14,13,6,21,23,12,17,-23,-27,-2,-5,12,17,6,10,-25,-26,-4,-4,-10,3,3,33,-12,-35,-1,-20,-23,-15,24,38,-22,0,0,0,0,0,0,0,0],
    [0,0,0,0,0,0,0,0,178,173,158,134,147,132,165,187,94,100,85,67,56,53,82,84,32,24,13,5,-2,4,17,17,13,9,-3,-7,-7,-8,3,-1,4,7,-6,1,0,-5,-1,-8,13,8,8,10,13,0,2,-7,0,0,0,0,0,0,0,0]],
  [N]: [
    [-167,-89,-34,-49,61,-97,-15,-107,-73,-41,72,36,23,62,7,-17,-47,60,37,65,84,129,73,44,-9,17,19,53,37,69,18,22,-13,4,16,13,28,19,21,-8,-23,-9,12,10,19,17,25,-16,-29,-53,-12,-3,-1,18,-14,-19,-105,-21,-58,-33,-17,-28,-19,-23],
    [-58,-38,-13,-28,-31,-27,-63,-99,-25,-8,-25,-2,-9,-25,-24,-52,-24,-20,10,9,-1,-9,-19,-41,-17,3,22,22,22,11,8,-18,-18,-6,16,25,16,17,4,-18,-23,-3,-1,15,10,-3,-20,-22,-42,-20,-10,-5,-2,-20,-23,-44,-29,-51,-23,-15,-22,-18,-50,-64]],
  [B]: [
    [-29,4,-82,-37,-25,-42,7,-8,-26,16,-18,-13,30,59,18,-47,-16,37,43,40,35,50,37,-2,-4,5,19,50,37,37,7,-2,-6,13,13,26,34,12,10,4,0,15,15,15,14,27,18,10,4,15,16,0,7,21,33,1,-33,-3,-14,-21,-13,-12,-39,-21],
    [-14,-21,-11,-8,-7,-9,-17,-24,-8,-4,7,-12,-3,-13,-4,-14,2,-8,0,-1,-2,6,0,4,-3,9,12,9,14,10,3,2,-6,3,13,19,7,10,-3,-9,-12,-3,8,10,13,3,-7,-15,-14,-18,-7,-1,4,-9,-15,-27,-23,-9,-23,-5,-9,-16,-5,-17]],
  [R]: [
    [32,42,32,51,63,9,31,43,27,32,58,62,80,67,26,44,-5,19,26,36,17,45,61,16,-24,-11,7,26,24,35,-8,-20,-36,-26,-12,-1,9,-7,6,-23,-45,-25,-16,-17,3,0,-5,-33,-44,-16,-20,-9,-1,11,-6,-71,-19,-13,1,17,16,7,-37,-26],
    [13,10,18,15,12,12,8,5,11,13,13,11,-3,3,8,3,7,7,7,5,4,-3,-5,-3,4,3,13,1,2,1,-1,2,3,5,8,4,-5,-6,-8,-11,-4,0,-5,-1,-7,-12,-8,-16,-6,-6,0,2,-9,-9,-11,-3,-9,2,3,-1,-5,-13,4,-20]],
  [Q]: [
    [-28,0,29,12,59,44,43,45,-24,-39,-5,1,-16,57,28,54,-13,-17,7,8,29,56,47,57,-27,-27,-16,-16,-1,17,-2,1,-9,-26,-9,-10,-2,-4,3,-3,-14,2,-11,-2,-5,2,14,5,-35,-8,11,2,8,15,-3,1,-1,-18,-9,10,-15,-25,-31,-50],
    [-9,22,22,27,27,19,10,20,-17,20,32,41,58,25,30,0,-20,6,9,49,47,35,19,9,3,22,24,45,57,40,57,36,-18,28,19,47,31,34,39,23,-16,-27,15,6,9,17,10,5,-22,-23,-30,-16,-16,-23,-36,-32,-33,-28,-22,-43,-5,-32,-20,-41]],
  [K]: [
    [-65,23,16,-15,-56,-34,2,13,29,-1,-20,-7,-8,-4,-38,-29,-9,24,2,-16,-20,6,22,-22,-17,-20,-12,-27,-30,-25,-14,-36,-49,-1,-27,-39,-46,-44,-33,-51,-14,-14,-22,-46,-44,-30,-15,-27,1,7,-8,-64,-43,-16,9,8,-15,36,12,-54,8,-28,24,14],
    [-74,-35,-18,-18,-11,15,4,-17,-12,17,14,17,17,38,23,11,10,17,23,15,20,45,44,13,-8,22,24,27,26,33,26,3,-18,-4,21,24,27,23,9,-11,-19,-3,11,21,23,16,7,-9,-27,-11,4,13,14,4,-5,-17,-53,-34,-21,-11,-28,-14,-24,-43]],
}

const KN = [-33, -31, -18, -14, 14, 18, 31, 33], KG = [-17, -16, -15, -1, 1, 15, 16, 17]
const DIAG = [-17, -15, 15, 17], ORTH = [-16, -1, 1, 16]

// board square: rank*16+file, rank 0 = rank 8 (same order as FEN). White > 0, black < 0.
const bd = new Int8Array(128)
let side = 1, castle = 0, ep = -1, half = 0
let kw = 0, kb = 0, nodes = 0, stopAt = 0, stopped = false
// kept up to date move by move: piece hashes, middlegame and endgame sums, game phase
let hA = 0, hB = 0, sMg = 0, sEg = 0, sPh = 0
const keys: number[] = [] // positions seen, for repetition

const rnd = (() => { let s = 1070372; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s | 0 } })()
const Z = Array.from({ length: 13 * 128 }, rnd), ZC = Array.from({ length: 16 }, rnd), ZE = Array.from({ length: 128 }, rnd), ZS = rnd()
const Z2 = Array.from({ length: 13 * 128 }, rnd)
const key = () => hA ^ (side > 0 ? ZS : 0) ^ ZC[castle] ^ (ep >= 0 ? ZE[ep] : 0)

// value of each piece on each square, White positive: index (piece + 6) * 128 + square
const VM = new Int16Array(13 * 128), VE = new Int16Array(13 * 128)
for (let p = 1; p <= 6; p++) for (let q = 0; q < 128; q++) {
  if (q & 0x88) continue
  const w = (q >> 4) * 8 + (q & 7), b = (7 - (q >> 4)) * 8 + (q & 7)
  VM[(p + 6) * 128 + q] = MG[p] + T[p][0][w]; VE[(p + 6) * 128 + q] = EG[p] + T[p][1][w]
  VM[(6 - p) * 128 + q] = -MG[p] - T[p][0][b]; VE[(6 - p) * 128 + q] = -EG[p] - T[p][1][b]
}
/** Adds (d = 1) or removes (d = -1) a piece from the running sums; the board itself is set by the caller. */
function tally(p: number, q: number, d: number) {
  const i = (p + 6) * 128 + q
  hA ^= Z[i]; hB ^= Z2[i]; sMg += d * VM[i]; sEg += d * VE[i]; sPh += d * PHASE[p < 0 ? -p : p]
}

export function load(fen: string) {
  bd.fill(0); hA = hB = sMg = sEg = sPh = 0; top = 0
  const [b, s, c, e, hm] = fen.split(' ')
  let sq = 0
  for (const ch of b) {
    if (ch === '/') sq += 8
    else if (ch >= '1' && ch <= '8') sq += +ch
    else { const p = LET.indexOf(ch.toLowerCase()); bd[sq] = ch < 'a' ? p : -p; tally(bd[sq], sq, 1); if (p === K) { if (ch === 'K') kw = sq; else kb = sq } sq++ }
  }
  side = s === 'b' ? -1 : 1
  castle = (c?.includes('K') ? 1 : 0) | (c?.includes('Q') ? 2 : 0) | (c?.includes('k') ? 4 : 0) | (c?.includes('q') ? 8 : 0)
  ep = e && e !== '-' ? (8 - +e[1]) * 16 + 'abcdefgh'.indexOf(e[0]) : -1
  half = +(hm ?? 0) || 0
}

function attacked(sq: number, by: number): boolean {
  const pr = by > 0 ? 16 : -16
  for (const d of [pr - 1, pr + 1]) { const s = sq + d; if (!(s & 0x88) && bd[s] === by * P) return true }
  for (const d of KN) { const s = sq + d; if (!(s & 0x88) && bd[s] === by * N) return true }
  for (const d of KG) { const s = sq + d; if (!(s & 0x88) && bd[s] === by * K) return true }
  for (const d of DIAG) for (let s = sq + d; !(s & 0x88); s += d) { const p = bd[s]; if (p) { if (p === by * B || p === by * Q) return true; break } }
  for (const d of ORTH) for (let s = sq + d; !(s & 0x88); s += d) { const p = bd[s]; if (p) { if (p === by * R || p === by * Q) return true; break } }
  return false
}
const inCheck = () => attacked(side > 0 ? kw : kb, -side)

// move = from | to<<7 | promo<<14 | flag<<17 (1 = en passant, 2 = castle, 3 = double push)
function gen(caps: boolean): number[] {
  const out: number[] = []
  for (let s = 0; s < 128; s++) {
    if (s & 0x88) { s += 7; continue }
    const p = bd[s] * side
    if (p <= 0) continue
    if (p === P) {
      const up = -16 * side, last = side > 0 ? 0 : 7, home = side > 0 ? 6 : 1, t = s + up
      if (!(t & 0x88) && !bd[t]) {
        if (t >> 4 === last) { for (const q of caps ? [Q] : [Q, N, R, B]) out.push(s | (t << 7) | (q << 14)) }
        else if (!caps) { out.push(s | (t << 7)); if (s >> 4 === home && !bd[t + up]) out.push(s | ((t + up) << 7) | (3 << 17)) }
      }
      for (const d of [up - 1, up + 1]) {
        const c = s + d
        if (c & 0x88) continue
        if (bd[c] * side < 0) { if (c >> 4 === last) for (const q of caps ? [Q] : [Q, N, R, B]) out.push(s | (c << 7) | (q << 14)); else out.push(s | (c << 7)) }
        else if (c === ep) out.push(s | (c << 7) | (1 << 17))
      }
    } else if (p === N || p === K) {
      for (const d of p === N ? KN : KG) { const t = s + d; if (t & 0x88) continue; const x = bd[t] * side; if (x < 0 || (!x && !caps)) out.push(s | (t << 7)) }
      if (p === K && !caps && !attacked(s, -side)) {
        const ks = side > 0 ? 1 : 4, qs = side > 0 ? 2 : 8
        if (castle & ks && !bd[s + 1] && !bd[s + 2] && bd[s + 3] === side * R && !attacked(s + 1, -side)) out.push(s | ((s + 2) << 7) | (2 << 17))
        if (castle & qs && !bd[s - 1] && !bd[s - 2] && !bd[s - 3] && bd[s - 4] === side * R && !attacked(s - 1, -side)) out.push(s | ((s - 2) << 7) | (2 << 17))
      }
    } else {
      for (const d of p === B ? DIAG : p === R ? ORTH : KG) for (let t = s + d; !(t & 0x88); t += d) { const x = bd[t] * side; if (x > 0) break; if (x < 0 || !caps) out.push(s | (t << 7)); if (x) break }
    }
  }
  return out
}

const undo = new Int32Array(13 * 512)
let top = 0
const KEEP = new Int8Array(128).fill(15)
KEEP[0x70] = 15 & ~2; KEEP[0x77] = 15 & ~1; KEEP[0x74] = 15 & ~3; KEEP[0x00] = 15 & ~8; KEEP[0x07] = 15 & ~4; KEEP[0x04] = 15 & ~12
function make(m: number): boolean {
  const f = m & 127, t = (m >> 7) & 127, pr = (m >> 14) & 7, fl = m >> 17
  const p = bd[f], cs = fl === 1 ? t + 16 * side : t, c = bd[cs]
  undo[top] = m; undo[top + 1] = p; undo[top + 2] = c; undo[top + 3] = castle; undo[top + 4] = ep; undo[top + 5] = half; undo[top + 6] = kw; undo[top + 7] = kb
  undo[top + 8] = hA; undo[top + 9] = hB; undo[top + 10] = sMg; undo[top + 11] = sEg; undo[top + 12] = sPh
  top += 13
  tally(p, f, -1); if (c) tally(c, cs, -1)
  bd[f] = 0; if (fl === 1) bd[cs] = 0
  bd[t] = pr ? pr * side : p; tally(bd[t], t, 1)
  if (fl === 2) {
    const a = t > f ? t + 1 : t - 2, z = t > f ? t - 1 : t + 1, r = bd[a]
    tally(r, a, -1); tally(r, z, 1); bd[z] = r; bd[a] = 0
  }
  if (p === K) kw = t; else if (p === -K) kb = t
  castle &= KEEP[f] & KEEP[t]
  ep = fl === 3 ? (f + t) >> 1 : -1
  half = c || p === P || p === -P ? 0 : half + 1
  side = -side
  if (attacked(side > 0 ? kb : kw, side)) { unmake(); return false }
  return true
}
function unmake() {
  top -= 13
  const m = undo[top], c = undo[top + 2]
  side = -side; castle = undo[top + 3]; ep = undo[top + 4]; half = undo[top + 5]; kw = undo[top + 6]; kb = undo[top + 7]
  hA = undo[top + 8]; hB = undo[top + 9]; sMg = undo[top + 10]; sEg = undo[top + 11]; sPh = undo[top + 12]
  const f = m & 127, t = (m >> 7) & 127, fl = m >> 17
  bd[f] = undo[top + 1]
  if (fl === 1) { bd[t] = 0; bd[t + 16 * side] = c } else bd[t] = c
  if (fl === 2) { if (t > f) { bd[t + 1] = bd[t - 1]; bd[t - 1] = 0 } else { bd[t - 2] = bd[t + 1]; bd[t + 1] = 0 } }
}

const TEMPO = 14
function evaluate(): number {
  let eg = sEg
  // with a winning material edge and few pieces left, drive the bare king to the edge
  if (sPh < 10 && (eg > 250 || eg < -250)) {
    const g = eg > 0 ? 1 : -1, l = g > 0 ? kb : kw, win = g > 0 ? kw : kb
    const far = Math.max(3 - (l & 7), (l & 7) - 4) + Math.max(3 - (l >> 4), (l >> 4) - 4)
    const dist = Math.abs((l & 7) - (win & 7)) + Math.abs((l >> 4) - (win >> 4))
    eg += g * (far * 12 + (14 - dist) * 5)
  }
  const m = sPh > 24 ? 24 : sPh
  return (side * ((sMg * m + eg * (24 - m)) / 24) + TEMPO) | 0
}

// transposition table: check, depth and kind, score, move
const SIZE = 1 << 18, tK = new Int32Array(SIZE), tK2 = new Int32Array(SIZE), tD = new Int16Array(SIZE), tS = new Int32Array(SIZE), tM = new Int32Array(SIZE)
const stored = (k: number, k2: number) => { const i = k & (SIZE - 1); return tK[i] === k && tK2[i] === k2 && tD[i] ? i : -1 }
const save = (k: number, k2: number, d: number, kind: number, sc: number, m: number) => { const i = k & (SIZE - 1); tK[i] = k; tK2[i] = k2; tD[i] = (d + 1) * 4 + kind; tS[i] = sc; tM[i] = m }
const forget = () => { tD.fill(0) }
const killers: number[][] = Array.from({ length: 64 }, () => [0, 0])
let hist = new Int32Array(1 << 14)
const val = (x: number) => MG[x < 0 ? -x : x]
function order(ms: number[], tt: number, ply: number) {
  const n = ms.length, sc = new Array<number>(n), k = killers[ply]
  for (let i = 0; i < n; i++) {
    const m = ms[i], c = m >> 17 === 1 ? P : bd[(m >> 7) & 127], pr = (m >> 14) & 7
    sc[i] = m === tt ? 1e9 : c || pr ? 1e6 + val(c) * 10 - val(bd[m & 127]) / 10 + MG[pr] : k && m === k[0] ? 9e5 : k && m === k[1] ? 8e5 : hist[m & 16383]
  }
  // insertion sort: lists are short and mostly in order
  for (let i = 1; i < n; i++) {
    const x = sc[i], m = ms[i]
    let j = i - 1
    while (j >= 0 && sc[j] < x) { sc[j + 1] = sc[j]; ms[j + 1] = ms[j]; j-- }
    sc[j + 1] = x; ms[j + 1] = m
  }
  return ms
}
function quiesce(a: number, b: number, d: number): number {
  if ((++nodes & 1023) === 0 && Date.now() > stopAt) stopped = true
  const st = evaluate()
  if (st >= b || d === 0) return st
  if (st > a) a = st
  for (const m of order(gen(true), 0, 63)) {
    if (st + val(bd[(m >> 7) & 127] || P) + 200 < a && !(m >> 14 & 7)) continue
    if (!make(m)) continue
    const s = -quiesce(-b, -a, d - 1)
    unmake()
    if (stopped) return a
    if (s >= b) return s
    if (s > a) a = s
  }
  return a
}
export const MATE = 30000
function search(d: number, a: number, b: number, ply: number, nul: boolean): number {
  if ((++nodes & 1023) === 0 && Date.now() > stopAt) stopped = true
  if (stopped) return 0
  const k = key(), k2 = hB
  if (ply > 0 && (half >= 100 || keys.lastIndexOf(k) >= 0)) return 0
  const chk = inCheck()
  if (chk) d++
  if (d <= 0) return quiesce(a, b, 8)
  const e = stored(k, k2)
  if (e >= 0 && ply > 0 && (tD[e] >> 2) - 1 >= d) {
    const s = tS[e], kind = tD[e] & 3
    if (kind === 0 || (kind === 1 && s >= b) || (kind === 2 && s <= a)) return s
  }
  if (nul && d >= 3 && !chk && ply > 0 && evaluate() >= b) {
    let big = false
    for (let s = 0; s < 128; s++) { if (s & 0x88) { s += 7; continue } if (bd[s] * side > P && bd[s] * side < K) { big = true; break } }
    if (big) { const o = ep; side = -side; ep = -1; const s = -search(d - 3, -b, -b + 1, ply + 1, false); side = -side; ep = o; if (stopped) return 0; if (s >= b) return s > MATE - 200 ? b : s }
  }
  let bestS = -1e9, bestM = 0, n = 0
  const a0 = a
  keys.push(k)
  for (const m of order(gen(false), e >= 0 ? tM[e] : 0, ply)) {
    const quiet = !bd[(m >> 7) & 127] && !(m >> 14 & 7) && m >> 17 !== 1
    if (!make(m)) continue
    n++
    let s: number
    if (n === 1) s = -search(d - 1, -b, -a, ply + 1, true)
    else {
      const r = quiet && d >= 3 && n > 4 && !chk ? 1 : 0
      s = -search(d - 1 - r, -a - 1, -a, ply + 1, true)
      if (s > a && (r || s < b) && !stopped) s = -search(d - 1, -b, -a, ply + 1, true)
    }
    unmake()
    if (stopped) { keys.pop(); return 0 }
    if (s > bestS) { bestS = s; bestM = m }
    if (s > a) a = s
    if (a >= b) { if (quiet) { const kl = killers[ply]; if (kl && kl[0] !== m) { kl[1] = kl[0]; kl[0] = m } hist[m & 16383] += d * d } break }
  }
  keys.pop()
  if (!n) return chk ? -MATE + ply : 0
  if (Math.abs(bestS) < MATE - 200) save(k, k2, d, bestS >= b ? 1 : bestS > a0 ? 0 : 2, bestS, bestM)
  return bestS
}

const name = (s: number) => 'abcdefgh'[s & 7] + (8 - (s >> 4))
export const uci = (m: number) => name(m & 127) + name((m >> 7) & 127) + (m >> 14 & 7 ? LET[m >> 14 & 7] : '')

export interface Ask {
  fen: string; depth: number; ms: number; noise?: number; slip?: number; past?: string[]
  /** leave this move out, to learn how much better it is than the rest */
  skip?: string
  /** also return the line the engine expects */
  line?: boolean
}
export interface Reply { move: string | null; score: number; depth: number; nodes: number; line?: string[] }

/** The expected continuation, read back from the transposition table. */
function readLine(first: number, max: number): string[] {
  const out: string[] = []
  let m = first, n = 0
  while (m && n < max) {
    if (!gen(false).includes(m) || !make(m)) break
    out.push(uci(m)); n++
    const e = stored(key(), hB)
    m = e >= 0 ? tM[e] : 0
  }
  while (n--) unmake()
  return out
}

/** Best move for the side to move; score in centipawns from that side's view. */
export function think({ fen, depth, ms, noise = 0, slip = 0, past = [], skip, line }: Ask): Reply {
  keys.length = 0; top = 0; forget(); hist = new Int32Array(1 << 14); for (const k of killers) k[0] = k[1] = 0
  for (const f of past) { load(f); keys.push(key()) }
  load(fen); nodes = 0; stopped = false; stopAt = Date.now() + ms
  let roots = gen(false).filter((m) => { const ok = make(m); if (ok) unmake(); return ok && uci(m) !== skip }).map((m) => ({ m, s: 0 }))
  if (!roots.length) return { move: null, score: inCheck() ? -MATE : 0, depth: 0, nodes }
  let done = 0
  for (let d = 1; d <= depth && !stopped; d++) {
    const next: typeof roots = []
    let a = -1e9
    for (const r of roots) {
      make(r.m)
      // with noise every root move needs a true score, so search each with an open window
      const s = -search(d - 1, -1e9, noise || slip ? 1e9 : -a, 1, true)
      unmake()
      if (stopped) break
      next.push({ m: r.m, s }); if (s > a) a = s
    }
    if (stopped && next.length < roots.length) break
    roots = next.sort((x, y) => y.s - x.s); done = d
    if (roots[0].s > MATE - 200) break
  }
  let pick = roots[0]
  if (slip && Math.random() < slip && pick.s < MATE - 200) {
    // an occasional human slip: a move that gives something up, but not the whole game at once
    const loose = roots.filter((r) => r.s < pick.s - 60 && r.s > pick.s - 420)
    if (loose.length) pick = loose[Math.floor(Math.random() * loose.length)]
  } else if (noise && pick.s < MATE - 200) {
    const n = roots.map((r) => ({ ...r, v: r.s + (Math.random() - .5) * 2 * noise })).sort((x, y) => y.v - x.v)
    pick = n[0]
  }
  return { move: uci(pick.m), score: pick.s, depth: done, nodes, ...(line ? { line: readLine(pick.m, 8) } : {}) }
}

/** Counts leaf positions; used to check move generation. */
export function perft(fen: string, d: number): number {
  load(fen)
  const go = (n: number): number => { if (!n) return 1; let c = 0; for (const m of gen(false)) if (make(m)) { c += go(n - 1); unmake() } return c }
  return go(d)
}
