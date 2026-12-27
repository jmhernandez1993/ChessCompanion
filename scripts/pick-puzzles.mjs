// Picks a puzzle pool for an 800-1000 player from a Lichess puzzle CSV (CC0),
// leaning on quiet, defensive and endgame themes, and checks every line is legal.
//   node scripts/pick-puzzles.mjs <puzzles.csv>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { Chess } from 'chess.js'

const file = process.argv[2] ?? '../src-data/puz/Ali-Raza764_chess_puzzles_api/puzzles_10000.csv'
const PLAN = ['quietMove', 'defensiveMove', 'zugzwang', 'trappedPiece', 'advancedPawn', 'pawnEndgame', 'rookEndgame', 'bishopEndgame', 'knightEndgame', 'queenEndgame', 'capturingDefender', 'clearance', 'interference', 'intermezzo', 'xRayAttack']
const SHOW = new Set([...PLAN, 'fork', 'pin', 'skewer', 'discoveredAttack', 'deflection', 'attraction', 'hangingPiece', 'backRankMate', 'kingsideAttack', 'exposedKing', 'sacrifice', 'promotion', 'mateIn1', 'mateIn2', 'mateIn3', 'endgame', 'middlegame', 'opening', 'advantage', 'crushing', 'mate'])
const PER_BAND = 150

const rows = readFileSync(file, 'utf8').trim().split('\n').slice(1).map((l) => l.split(','))
const pool = rows.map((r) => ({ id: r[0], fen: r[1], moves: r[2], rating: +r[3], rd: +r[4], pop: +r[5], plays: +r[6], themes: r[7].split(' ') }))
  .filter((p) => p.rating >= 450 && p.rating < 1600 && p.pop >= 85 && p.plays >= 300 && p.rd <= 95)
const score = (p) => p.themes.filter((t) => PLAN.includes(t)).length * 3 + (p.themes.includes('oneMove') ? -2 : 0) + (p.themes.includes('advantage') ? 1 : 0) + p.pop / 100
const bands = {}
for (const p of pool) (bands[Math.floor(p.rating / 100)] ??= []).push(p)
const out = []
let bad = 0
for (const b of Object.values(bands)) {
  b.sort((x, y) => score(y) - score(x) || (x.id < y.id ? -1 : 1))
  for (const p of b.slice(0, PER_BAND)) {
    try {
      const g = new Chess(p.fen)
      for (const m of p.moves.split(' ')) g.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] })
      if (p.themes.includes('mate') && !g.isCheckmate()) throw new Error('no mate')
      out.push([p.id, p.fen, p.moves, p.rating, p.themes.filter((t) => SHOW.has(t)).join(' ')])
    } catch { bad++ }
  }
}
out.sort((x, y) => x[3] - y[3])
mkdirSync('public/data', { recursive: true })
writeFileSync('public/data/puzzles.json', '[\n' + out.map((x) => JSON.stringify(x)).join(',\n') + '\n]\n')
console.log(`${out.length} puzzles, ${bad} rejected, ratings ${out[0][3]}-${out.at(-1)[3]}, ${out.filter((p) => p[4].split(' ').some((t) => PLAN.includes(t))).length} with strategy or endgame themes`)
