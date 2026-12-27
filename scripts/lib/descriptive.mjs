// English descriptive notation ("Kt - K B 3", "R P x Q") to chess.js moves.
import { Chess } from 'chess.js'

const FILES = {
  'Q R': ['a'], 'Q Kt': ['b'], 'Q B': ['c'], Q: ['d'], K: ['e'], 'K B': ['f'], 'K Kt': ['g'], 'K R': ['h'],
  R: ['a', 'h'], Kt: ['b', 'g'], B: ['c', 'f'],
}
const PIECE = { K: 'k', Q: 'q', R: 'r', B: 'b', Kt: 'n', P: 'p' }

const SQ = '(?:[KQ] ?(?:Kt|B|R)|Kt|K|Q|R|B)'
const PAWN = '(?:(?:[KQ] )?(?:Kt|B|R) P|[KQ] P|P)'
const PIECES = '(?:[KQ] (?:Kt|R|B)|Kt|K|Q|R|B)'
const FROM = `(?: \\((?:${SQ} ?[1-8])\\))?`
export const MOVE_SRC =
  `(?:O - O - O|O - O|(?:${PAWN}|${PIECES})${FROM} (?:- ${SQ}(?: ?[1-8])?(?![\\w])(?: ?\\((?:Q|R|B|Kt)\\))?|[×X] (?:${PAWN}|${PIECES})(?: \\((?:${SQ} ?[1-8])\\))?(?![\\w])))(?: ?(?:ch|mate)\\b)?(?: ?[!?]+)?`

const sq = (name, rank, white) => {
  const files = FILES[name.replace(/^([KQ])(Kt|B|R)$/, '$1 $2')]
  const r = white ? rank : 9 - rank
  return files.map((f) => f + r)
}
export const squares = (text, white) => {
  const m = text.trim().match(new RegExp(`^(${SQ}) ?([1-8])$`))
  return m ? sq(m[1], +m[2], white) : null
}

const unitMatches = (spec, piece, square, white) => {
  // spec like "P", "B P", "K R P", "Kt", "Q R"
  let s = spec.trim()
  if (/P$/.test(s)) {
    if (piece !== 'p') return false
    s = s.replace(/ ?P$/, '')
    return !s || FILES[s].includes(square[0])
  }
  const m = s.match(/^([KQ]) (Kt|R|B)$/)
  if (m) return piece === PIECE[m[2]] // side of origin handled as a preference
  return piece === PIECE[s]
}
const sidePref = (spec, square, rivals) => {
  const m = spec.trim().match(/^([KQ]) (Kt|R|B)$/)
  if (!m || rivals.length < 2) return true
  const files = rivals.map((r) => r[0]).sort()
  return m[1] === 'K' ? square[0] === files.at(-1) : square[0] === files[0]
}

/** All legal chess.js moves that a descriptive move can mean in this position. */
export function candidates(fen, text) {
  const g = new Chess(fen, { skipValidation: true })
  const white = g.turn() === 'w'
  const legal = g.moves({ verbose: true })
  const t = text.replace(/[!?]+$/, '').trim()
  const ch = / ?ch$/.test(t), mate = / ?mate$/.test(t)
  const core = t.replace(/ ?(ch|mate)$/, '').trim()
  let out
  if (core === 'O - O') out = legal.filter((m) => m.san.startsWith('O-O') && !m.san.startsWith('O-O-O'))
  else if (core === 'O - O - O') out = legal.filter((m) => m.san.startsWith('O-O-O'))
  else {
    const m = core.match(new RegExp(`^(${PAWN}|${PIECES})(?: \\((${SQ} ?[1-8])\\))? ([-×X]) (.+)$`))
    if (!m) return []
    const [, who, from, op, rest0] = m
    let rest = rest0, promo = null
    const pm = rest.match(/ ?\((Q|R|B|Kt)\)$/)
    if (pm) { promo = PIECE[pm[1]]; rest = rest.slice(0, pm.index) }
    out = legal.filter((x) => unitMatches(who, x.piece, x.from, white))
    if (from) { const s = squares(from, white); out = out.filter((x) => s.includes(x.from)) }
    if (op === '-') {
      const d = rest.match(new RegExp(`^(${SQ}) ?([1-8])?$`))
      if (!d) return []
      const s = sq(d[1], d[2] ? +d[2] : 1, white)
      out = out.filter((x) => s.includes(x.to) && !x.captured)
    } else {
      const c = rest.match(new RegExp(`^(${PAWN}|${PIECES})(?: \\((${SQ} ?[1-8])\\))?$`))
      if (!c) return []
      out = out.filter((x) => x.captured && unitMatches(c[1], x.captured, x.isEnPassant?.() ? x.to[0] + x.from[1] : x.to, !white))
      if (c[2]) { const s = [...squares(c[2], white), ...squares(c[2], !white)]; out = out.filter((x) => s.includes(x.to)) }
    }
    if (out.some((x) => x.promotion)) out = out.filter((x) => x.promotion === (promo ?? 'q'))
    // "Q R - Kt 1": when both rooks can go, take the one from that side
    const byTo = out.filter((x) => sidePref(who, x.from, out.filter((y) => y.to === x.to).map((y) => y.from)))
    if (byTo.length) out = byTo
  }
  const strong = out.filter((x) => (mate ? x.san.endsWith('#') : ch ? /[+#]$/.test(x.san) : true))
  if (strong.length) out = strong
  const quiet = out.filter((x) => (ch || mate ? true : !/[+#]$/.test(x.san)))
  return quiet.length ? quiet : out
}
