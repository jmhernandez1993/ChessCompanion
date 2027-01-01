// Checks every practice position: whose move it is, and that its goal is what best play allows, according to Stockfish.
import { spawn } from 'node:child_process'
import { copyFileSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { Chess } from 'chess.js'

const lessons = JSON.parse(readFileSync('public/data/lessons.json', 'utf8')), drills = JSON.parse(readFileSync('src/data/practice.json', 'utf8'))
// Node would read the file as a module inside this project, so it runs from a copy
const dir = mkdtempSync(`${tmpdir()}/stockfish-`)
for (const f of ['stockfish.js', 'stockfish.wasm']) copyFileSync(`public/engine/${f}`, `${dir}/${f}`)
const p = spawn('node', [`${dir}/stockfish.js`], { stdio: ['pipe', 'pipe', 'ignore'] })
let buf = '', hear = () => {}
p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { hear(buf.slice(0, i).trim()); buf = buf.slice(i + 1) } })
const say = (s) => p.stdin.write(s + '\n'), until = (t) => new Promise((ok) => { hear = (l) => l.startsWith(t) && ok(l) })
say('uci'); await until('uciok'); say('setoption name UCI_ShowWDL value true'); say('isready'); await until('readyok')
const odds = (fen, ms = 500) => new Promise((ok) => {
  let w = null
  hear = (l) => { const m = l.match(/ wdl (\d+) (\d+) (\d+)/); if (m) w = m.slice(1).map(Number); if (l.startsWith('bestmove')) ok(w) }
  say(`position fen ${fen}`); say(`go movetime ${ms}`)
})
let bad = 0
for (const [id, d] of Object.entries(drills)) {
  const l = lessons.find((x) => x.id === id), no = (why) => { bad++; console.log('FAIL', id, l?.title ?? '', why) }
  if (!l) { no('has no lesson'); continue }
  const g = new Chess(l.start)
  l.line.slice(0, d.skip ?? 0).forEach((m) => g.move(m))
  if (g.isGameOver()) { no('is already over'); continue }
  if (g.turn() !== (d.me ?? l.hero) && !d.me) { no('starts on the other side\'s move'); continue }
  if (d.quiet) continue
  const wrong = async (ms) => {
    let [w, , x] = await odds(g.fen(), ms)
    if (g.turn() !== (d.me ?? l.hero)) [w, x] = [x, w]
    return (d.goal === 'win' ? w < 800 : d.goal === 'draw' ? w > 100 || x > 100 : x > 100) && `goal is "${d.goal}" but the odds are ${w} to ${x}`
  }
  // on a slow machine half a second can miss a long win, so a doubt gets a proper look before it counts
  const why = (await wrong(500)) && (await wrong(10000))
  if (why) no(why)
}
console.log(`${Object.keys(drills).length} practice positions, ${bad} with a problem`)
p.kill()
process.exit(bad ? 1 : 0)
