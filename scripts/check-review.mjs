// Runs short games through the review and checks the verdicts that must be right.
import { build } from 'esbuild'
import { readFileSync } from 'node:fs'
import { Chess } from 'chess.js'

const load = async (f) => { const r = await build({ entryPoints: [f], bundle: true, format: 'esm', write: false }); return import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64')) }
const { think } = await load('src/engine/engine.ts'), { judge, bookPositions, accuracy } = await load('src/review/judge.ts')
const book = bookPositions(JSON.parse(readFileSync('public/data/lessons.json', 'utf8')))
function review(line, me) {
  const g = new Chess(), fens = [g.fen()], u = []
  for (const m of line.split(' ')) { const r = g.move(m); u.push(r.from + r.to + (r.promotion ?? '')); fens.push(g.fen()) }
  const rs = fens.map((fen) => think({ fen, depth: 30, ms: 200, line: true }))
  return judge(fens[0], u, { score: rs.map((r, i) => r.score * (fens[i].split(' ')[1] === 'w' ? 1 : -1)), line: rs.map((r) => (r.line ?? []).join(' ')), second: {} }, me, book)
}
let ok = true
const want = (what, got, test) => { const good = test(got); if (!good) ok = false; console.log(good ? 'ok  ' : 'FAIL', what, good ? '' : got) }

const a = review('e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#', 'b')
want("known opening moves come from the book", a[0].mark, (x) => x === 'book')
want('walking into mate is a blunder', a[5].mark, (x) => x === 'blunder')
want('and the mate is named', a[5].why, (x) => x.includes('Qxf7#'))
want('the mated side scores lower', [accuracy(a, 'w'), accuracy(a, 'b')], ([w, b]) => w > b + 20)
const b = review('e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 h6 Nxf7 Kxf7', 'w')
want('a legal game gets a verdict on every move', b.length, (x) => x === 10)
const c = review('d4 d5 Qd3 Nc6 Qxh7 Rxh7', 'w')
want('giving up the Queen is a blunder', c[4].mark, (x) => x === 'blunder')
want('and says so', c[4].why, (x) => x.includes('Rxh7'))
if (!ok) process.exit(1)
