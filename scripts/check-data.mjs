// Replays every lesson and puzzle, and makes sure each lesson can be walked from start to finish.
import { readFileSync } from 'node:fs'
import { Chess } from 'chess.js'

const lessons = JSON.parse(readFileSync('public/data/lessons.json', 'utf8')), puzzles = JSON.parse(readFileSync('public/data/puzzles.json', 'utf8'))
const errs = []
let main = 0, side = 0
for (const l of lessons) {
  const fens = [l.start]
  if (l.line.length) { const g = new Chess(l.start); for (const m of l.line) { g.move(m); fens.push(g.fen()); main++ } }
  let prev = 0
  for (const p of l.body) for (const r of p.r ?? []) {
    if (typeof r === 'string') { if (/undefined|\?\?|[×¦]/.test(r)) errs.push(`${l.id}: odd text "${r.slice(0, 60)}"`); continue }
    if (r.q && !/^[a-h][1-8]$/.test(r.q)) errs.push(`${l.id}: bad square ${r.q}`)
    if (r.m) { if (r.m <= prev) errs.push(`${l.id}: move ${r.m} is out of order`); prev = r.m }
    if (r.v) { side++; new Chess(r.f + ' 0 1', { skipValidation: true }) }
  }
  if (l.line.length - prev > 1) errs.push(`${l.id}: the text ends at move ${prev} of ${l.line.length}`)
  if (!l.title) errs.push(`${l.id}: no title`)
}
for (const [id, fen, mv] of puzzles) { const g = new Chess(fen); for (const m of mv.split(' ')) g.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] }); if (mv.split(' ').length % 2) errs.push(`${id}: odd length`) }
// "Work it out on the board" must open a position that the passage itself talks about
for (const [id, h] of Object.entries(JSON.parse(readFileSync('src/data/handovers.json', 'utf8')))) {
  const l = lessons.find((x) => x.id === id), p = l?.body[h.at]
  if (!p?.r?.some((r) => typeof r === 'string' && /student|reader/.test(r))) errs.push(`${id}: paragraph ${h.at} does not hand over to the reader`)
  else if (h.fen ? !l.body.some((q) => q.r?.some((r) => r.v && r.f + ' 0 1' === h.fen && r.a === h.last)) : !(h.ply <= l.line.length)) errs.push(`${id}: the hand-over position is not in the text`)
}
console.log(`${lessons.length} lessons, ${main} main moves, ${side} side-line moves, ${puzzles.length} puzzles`)
if (errs.length) { console.log(errs.join('\n')); process.exit(1) }
