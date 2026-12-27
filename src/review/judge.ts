// Judges each move of a finished game and says why, in plain words.
import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js'
import type { Lesson, Side } from '../types'

export const MATE = 30000
export type Mark = 'book' | 'great' | 'best' | 'fine' | 'good' | 'slip' | 'mistake' | 'blunder' | 'missed'
export const MARKS: Record<Mark, { name: string; sign: string }> = {
  book: { name: "In Capablanca's book", sign: '' }, great: { name: 'Great find', sign: '!' }, best: { name: 'Best', sign: '' }, fine: { name: 'Excellent', sign: '' },
  good: { name: 'Good', sign: '' }, slip: { name: 'Inaccuracy', sign: '?!' }, mistake: { name: 'Mistake', sign: '?' }, missed: { name: 'Missed chance', sign: '?' }, blunder: { name: 'Blunder', sign: '??' },
}
export const isBad = (m: Mark) => m === 'slip' || m === 'mistake' || m === 'blunder' || m === 'missed'

/** Engine results, one per position (one more than there are moves). Scores are from White's side. */
export interface Review { score: number[]; line: string[]; second: Record<number, number> }

export interface Judged {
  ply: number; san: string; side: Side; no: string; mark: Mark; acc: number
  before: string; after: string; uci: string
  best: string; bestSan: string; score: number; why: string; lost: number
}

/** Chance of winning, 0 to 1, for the side the score belongs to (the curve Lichess fitted to real games). */
export const chance = (cp: number) => (Math.abs(cp) > MATE - 200 ? (cp > 0 ? 1 : 0) : 1 / (1 + Math.exp(-0.00368208 * cp)))
export const mateIn = (cp: number) => (Math.abs(cp) > MATE - 200 ? Math.ceil((MATE - Math.abs(cp)) / 2) : 0)

export const parts = (u: string) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] })
const VAL: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 20 }
const NAME: Record<PieceSymbol, string> = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' }

const balance = (g: Chess, side: Side) => g.board().flat().reduce((n, p) => n + (p ? (p.type === 'k' ? 0 : (p.color === side ? 1 : -1) * VAL[p.type]) : 0), 0)

interface Swap { net: number; took: PieceSymbol[]; gave: PieceSymbol[] }
/** Plays a line out and returns what each side has captured, seen at the last calm moment (no exchange half finished). */
function outcome(fen: string, line: string[], side: Side): Swap {
  const g = new Chess(fen), start = balance(g, side), took: PieceSymbol[] = [], gave: PieceSymbol[] = []
  let calm: Swap = { net: 0, took: [], gave: [] }
  line.forEach((u, i) => {
    if (i > 0 && g.isGameOver()) return
    let m: Move
    try { m = g.move(parts(u)) } catch { return }
    if (m.captured) (m.color === side ? took : gave).push(m.captured)
    // a capture counts once nobody can take back, or a cheaper piece took a dearer one
    const open = m.captured && g.moves({ verbose: true }).some((x) => x.to === m.to) && VAL[m.piece] > VAL[m.captured] - 0.5
    if (!open && !(g.isCheck() && i === line.length - 1)) calm = { net: balance(g, side) - start, took: [...took], gave: [...gave] }
  })
  return calm
}
/** Names what changed hands: "a Knight", "two Pawns", "the exchange". `got` is the side that comes out ahead. */
function haul(got: PieceSymbol[], lost: PieceSymbol[]): string {
  const a = [...got], b = [...lost]
  for (const p of lost) { const i = a.indexOf(p); if (i >= 0) { a.splice(i, 1); b.splice(b.indexOf(p), 1) } }
  const minor = (p?: PieceSymbol) => p === 'n' || p === 'b'
  if (minor(a[0]) && minor(b[0]) && a.length === 1 && b.length === 1) return 'the better minor piece'
  const big = a.filter((p) => p !== 'p'), small = b.filter((p) => p !== 'p')
  if (!small.length && big.length === 1) return big[0] === 'q' ? 'the Queen' : `a ${NAME[big[0]]}`
  if (!small.length && !big.length) { const n = a.length - b.length; return n <= 1 ? 'a Pawn' : n === 2 ? 'two Pawns' : `${n} Pawns` }
  if (big.length === 1 && small.length === 1 && big[0] === 'r' && minor(small[0])) return `the exchange, a Rook for a ${NAME[small[0]]}`
  if (big.length === 1 && small.length === 1 && big[0] === 'q') return `the Queen for a ${NAME[small[0]]}`
  return 'material'
}

/** Two or more targets hit by the piece that just moved: worth more than it, or undefended. */
function fork(fen: string, m: Move): string {
  const g = new Chess(fen), them = g.turn()
  const hit = g.board().flat().filter((p) => p && p.color === them && p.type !== 'p' && g.attackers(p.square, m.color).includes(m.to as Square))
    .filter((p) => p!.type === 'k' || VAL[p!.type] > VAL[m.piece] || !g.attackers(p!.square, them).length).sort((x, y) => (x!.type === 'k' ? -1 : y!.type === 'k' ? 1 : VAL[y!.type] - VAL[x!.type]))
  const name = (p: (typeof hit)[number]) => `the ${NAME[p!.type]} on ${p!.square}`
  if (hit.length < 2) return ''
  return hit[0]!.type === 'k' ? `checks the King and hits ${name(hit[1])}` : `hits ${name(hit[0])} and ${name(hit[1])} together`
}

/** What a quiet move is good for, if that is plain to see. */
function purpose(fen: string, m: Move): string {
  const g = new Chess(fen), no = +fen.split(' ')[5], home = m.color === 'w' ? '1' : '8'
  if (m.san.startsWith('O-O')) return 'brings the King to safety and a Rook into play'
  if (no <= 15 && (m.piece === 'n' || m.piece === 'b') && m.from[1] === home) return `develops the ${NAME[m.piece]}`
  if (no <= 15 && m.piece === 'p' && 'de'.includes(m.to[0]) && '45'.includes(m.to[1])) return 'takes a share of the centre'
  if (m.piece === 'r') {
    const file = g.board().flat().filter((p) => p?.type === 'p' && p.square[0] === m.to[0])
    if (!file.length && m.from[0] !== m.to[0]) return 'puts the Rook on an open file'
  }
  if (m.piece === 'k' && no > 25 && g.board().flat().filter((p) => p && 'qrbn'.includes(p.type)).length <= 4) return 'brings the King into the game'
  if (m.captured) return `takes the ${NAME[m.captured]}`
  g.move(m)
  const loose = g.board().flat().filter((p) => p && p.color !== m.color && p.type !== 'k' && p.type !== 'p' && g.attackers(p.square, m.color).includes(m.to as Square) && (VAL[p.type] > VAL[m.piece] || !g.attackers(p.square, p.color).length))
  if (loose.length) return `attacks the ${NAME[loose[0]!.type]} on ${loose[0]!.square}`
  if (m.san.includes('+')) return 'keeps the King under fire'
  return ''
}

function explain(j: Omit<Judged, 'why'>, bestLine: string[], reply: string[], sb: number, sa: number, you: boolean, prev?: Judged): string {
  const me = new Chess(j.before).move(parts(j.uci)), bm = new Chess(j.before).move(parts(j.best))
  const mb = mateIn(sb), ma = mateIn(sa), who = you ? 'you lose' : 'the computer loses'
  if (j.san.endsWith('#')) return 'Checkmate.'
  if (j.mark === 'book') return "A move from the games in Capablanca's book."
  const mine = outcome(j.before, [j.uci, ...reply], j.side)
  if (!isBad(j.mark)) {
    const does = purpose(j.before, me)
    let t = ''
    if (sa > MATE - 200) t = `Mate in ${ma} from here.`
    else if (j.mark === 'great') t = `The only move that holds ${you ? 'your' : 'its'} position together.`
    else if (me.captured && prev?.uci.slice(2, 4) === me.to && new Chess(prev.before).get(me.to)) t = 'It takes back.'
    else if (me.captured && mine.net >= 1) t = `It wins ${haul(mine.took, mine.gave)}.`
    else if (does) t = `It ${does}.`
    else t = j.mark === 'best' ? 'Nothing better in the position.' : 'A sound move.'
    const alt = purpose(j.before, bm)
    return j.mark === 'good' ? `${t} ${j.bestSan} was a little stronger${alt && alt !== does ? `: it ${alt}` : ''}.` : t
  }
  const lead = j.mark === 'missed' ? `${you ? 'Your opponent' : 'You'} had just slipped, and this lets it pass. ` : ''
  const bw = purpose(j.before, bm), better = ` Better was ${j.bestSan}${bw ? `, which ${bw}` : ''}.`
  const r = reply[0] ? new Chess(j.after).move(parts(reply[0])) : null
  if (sa < -(MATE - 200) && r) return ma <= 1 ? `It allows mate at once: ${r.san}.${better}` : `It allows a forced mate in ${ma}, starting with ${r.san}.${better}`
  if (sb > MATE - 200) return `${lead}There was a mate in ${mb}, starting with ${j.bestSan}.`
  const ideal = outcome(j.before, bestLine, j.side)
  if (mine.net <= -1 && r) {
    const f = r.captured ? '' : fork(r.before, r)
    if (r.captured && r.to === me.to) return `${lead}The ${NAME[r.captured]} can be taken there: ${r.san}.${better}`
    if (r.captured && VAL[r.captured] >= -mine.net - 1) return `${lead}It leaves the ${NAME[r.captured]} on ${r.to} to be taken: ${r.san}.${better}`
    if (f) return `${lead}${r.san} ${f}.${better}`
    return `${lead}After ${r.san} ${who} ${haul(mine.gave, mine.took)}.${better}`
  }
  if (ideal.net - Math.max(mine.net, 0) >= 1) {
    const what = haul(ideal.took, ideal.gave), f = bm.captured ? '' : fork(bm.before, bm)
    return f ? `${lead}${j.bestSan} ${f}, and wins ${what}.` : `${lead}${j.bestSan} would have won ${what}.`
  }
  return `${lead}Nothing falls at once, but it makes ${you ? 'your' : 'its'} game harder.${better}`
}

const key = (fen: string) => fen.split(' ').slice(0, 4).join(' ')
/** Every position the book's own games pass through, for recognising its openings. */
export function bookPositions(lessons: Lesson[]): Set<string> {
  const out = new Set<string>()
  for (const l of lessons) {
    if (l.line.length < 30 || !l.start.startsWith('rnbqkbnr/pppppppp')) continue
    const g = new Chess()
    for (const m of l.line.slice(0, 16)) { g.move(m); out.add(key(g.fen())) }
  }
  return out
}

export function judge(start: string, moves: string[], rv: Review, me: Side, book: Set<string>): Judged[] {
  const g = new Chess(start), out: Judged[] = []
  let inBook = true
  moves.forEach((u, i) => {
    const before = g.fen(), side = g.turn() as Side, no = `${before.split(' ')[5]}.${side === 'b' ? '..' : ''}`
    const m = g.move(parts(u)), after = g.fen(), s = side === 'w' ? 1 : -1
    const sb = rv.score[i] * s, sa = rv.score[i + 1] * s, line = rv.line[i].split(' ').filter(Boolean), reply = rv.line[i + 1].split(' ').filter(Boolean)
    const best = line[0] ?? u, same = best === u || m.san.endsWith('#')
    const lost = same ? 0 : Math.max(0, chance(sb) - chance(sa))
    inBook &&= book.has(key(after))
    const prev = out.at(-1)
    let mark: Mark = same ? 'best' : lost <= 0.02 ? 'fine' : lost <= 0.05 ? 'good' : lost <= 0.1 ? 'slip' : lost <= 0.2 ? 'mistake' : 'blunder'
    if (inBook && lost <= 0.05) mark = 'book'
    else if (same && rv.second[i] != null && !(m.captured && prev?.uci.slice(2, 4) === m.to) && chance(sb) - chance(rv.second[i] * s) >= 0.2) mark = 'great'
    else if (prev && prev.lost >= 0.15 && lost > 0.1 && chance(sa) >= 0.4) mark = 'missed'
    // walking into a mate is never a small matter unless the game was gone already
    if (sa < -(MATE - 200) && sb > -(MATE - 200)) mark = chance(sb) > 0.05 ? 'blunder' : 'mistake'
    const acc = Math.max(0, Math.min(100, 103.1668 * Math.exp(-4.354 * lost) - 3.1669))
    const j = { ply: i + 1, san: m.san, side, no, mark, acc, before, after, uci: u, best, bestSan: new Chess(before).move(parts(best)).san, score: rv.score[i + 1], lost }
    out.push({ ...j, why: explain(j, line, reply, sb, sa, side === me, prev) })
  })
  return out
}

/** One number for a side: between the plain and the harmonic mean, so a blunder still shows. */
export function accuracy(js: Judged[], side: Side): number | null {
  const a = js.filter((j) => j.side === side).map((j) => j.acc)
  if (!a.length) return null
  const mean = a.reduce((x, y) => x + y, 0) / a.length, harm = a.length / a.reduce((x, y) => x + 1 / Math.max(y, 10), 0)
  return Math.round((mean + harm) / 2)
}

export interface Plan { text: string; lesson: string }
/** Habits that cost games slowly. Each one is a plain fact about this game, tied to a lesson that treats it. */
export function plans(start: string, js: Judged[], me: Side, won: boolean): Plan[] {
  const out: Plan[] = [], mine = js.filter((j) => j.side === me)
  const s = me === 'w' ? 1 : -1, home = me === 'w' ? '1' : '8'
  if (start.startsWith('rnbqkbnr/pppppppp') && mine.length >= 10) {
    const minors = (fen: string) => { const g = new Chess(fen); return (['b', 'g'].filter((f) => { const p = g.get((f + home) as Square); return p?.type === 'n' && p.color === me }).length) + (['c', 'f'].filter((f) => { const p = g.get((f + home) as Square); return p?.type === 'b' && p.color === me }).length) }
    const at10 = minors(mine[9].after), queen = mine.slice(0, 8).filter((j) => j.san.startsWith('Q')).length
    if (at10 >= 2) out.push({ text: `After ten moves, ${at10} of your Knights and Bishops had not moved yet.`, lesson: '17' })
    else if (queen >= 3) out.push({ text: `Your Queen made ${queen} of your first eight moves. The other pieces wait while she travels.`, lesson: '17' })
    const c = mine.findIndex((j) => j.san.startsWith('O-O'))
    if ((c < 0 || c >= 15) && mine.length >= 15 && /q/i.test(mine[14].after.split(' ')[0])) out.push({ text: 'Your King was still uncastled at move 15, with Queens on the board.', lesson: 'g10' })
    const g = new Chess(mine[9].after), r = me === 'w' ? '4' : '5', o = me === 'w' ? '5' : '4'
    const held = ['d', 'e'].filter((f) => { const p = g.get((f + r) as Square) || g.get((f + o) as Square); return p && p.type === 'p' && p.color === me }).length
    const theirs = ['d', 'e'].filter((f) => { const p = g.get((f + r) as Square) || g.get((f + o) as Square); return p && p.type === 'p' && p.color !== me }).length
    if (!held && theirs) out.push({ text: 'At move ten you had no Pawn in the centre and your opponent did.', lesson: '18' })
  }
  const top = mine.reduce((a, j) => (j.score * s > a.score * s ? j : a), mine[0])
  if (!won && top && top.score * s >= 300) out.unshift({ text: `You were clearly winning after move ${top.no.replace(/\.+$/, '')}. Turning that into a win is its own skill.`, lesson: 'g7' })
  const end = mine.filter((j) => { const p = j.after.split(' ')[0]; return !/q/i.test(p) && p.replace(/[^rnb]/gi, '').length <= 4 })
  if (end.length >= 10 && end.every((j) => { const g = new Chess(j.after); return g.findPiece({ type: 'k', color: me })[0]?.[1] === home })) out.push({ text: `Your King never left the back rank in ${end.length} moves of ending. There it is a strong piece.`, lesson: 'g12' })
  if (mine.length >= 20) {
    const weak = (fen: string, c: Side) => { const f = new Chess(fen).board().flat().filter((p) => p?.type === 'p' && p.color === c).map((p) => 'abcdefgh'.indexOf(p!.square[0])); return f.filter((x) => !f.includes(x - 1) && !f.includes(x + 1)).length }
    const a = weak(mine[19].after, me), b = weak(mine[19].after, me === 'w' ? 'b' : 'w')
    if (a - b >= 2) out.push({ text: `By move 20 you had ${a} isolated Pawns to your opponent's ${b}. Each one needs a piece to guard it.`, lesson: 'g9' })
  }
  return out.slice(0, 2)
}
