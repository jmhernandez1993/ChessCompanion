// Checks the engine's move generator against known counts, then its play on puzzles.
import { build } from 'esbuild'
import { readFileSync } from 'node:fs'

const r = await build({ entryPoints: ['src/engine/engine.ts'], bundle: true, format: 'esm', write: false })
const { perft, think } = await import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'))
const known = [
  ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 4, 197281],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3, 97862],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 5, 674624],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 4, 422333],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 3, 62379],
]
let ok = true
for (const [fen, d, n] of known) { const got = perft(fen, d); if (got !== n) ok = false; console.log(got === n ? 'ok  ' : 'FAIL', d, got, n) }
const pz = JSON.parse(readFileSync('public/data/puzzles.json', 'utf8')).filter((_, i) => i % 12 === 0)
const { Chess } = await import('chess.js')
let hit = 0, nodes = 0; const t = Date.now()
for (const [, fen, moves] of pz) {
  const g = new Chess(fen), ms = moves.split(' '); g.move({ from: ms[0].slice(0, 2), to: ms[0].slice(2, 4), promotion: ms[0][4] })
  const a = think({ fen: g.fen(), depth: 12, ms: 300 }); nodes += a.nodes
  if (a.move === ms[1]) hit++
}
console.log(`finds the first move of ${hit}/${pz.length} puzzles at 0.3 s each, ${Math.round(nodes / (Date.now() - t))}k positions a second`)
if (!ok || hit / pz.length < .85) process.exit(1)
