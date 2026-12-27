// Turns the 1921 text of "Chess Fundamentals" (public domain) into interactive lessons:
// algebraic notation, with every move replayed on a real board. Anything illegal is reported.
//   npm run book                      writes public/data/lessons.json
//   npm run book -- --report --only=43  shows how one example was read
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { MOVE_SRC, candidates } from './lib/descriptive.mjs'
import { FIXES } from './lib/book-fixes.mjs'

const [txt = 'scripts/source/chess-fundamentals-1921.txt', figs = 'scripts/source/diagrams.json'] = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const report = process.argv.includes('--report')
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',').map(Number)
const figures = { ...JSON.parse(readFileSync(figs, 'utf8')), ...FIXES.figures }
const START = new Chess().fen()

/* ---------- 1. clean text into blocks ---------- */
let raw = readFileSync(txt, 'utf8').replace(/\r/g, '')
const a = raw.indexOf('PART I\n\nCHAPTER I')
raw = raw.slice(a, raw.search(/\n\[1\] /))
for (const [from, to] of FIXES.text) {
  if (!raw.includes(from)) throw new Error('text fix not found: ' + from)
  raw = raw.replace(from, to)
}
let fig = 0
raw = raw
  .replace(/\[Illustration[^\]]*\]/g, () => `\n\n@@FIG${++fig}@@\n\n`)
  .replace(/^ *\{\d+\} *$/gm, '').replace(/^ *\{\d+\} */gm, '').replace(/ *\{\d+\} */g, ' ')
  .replace(/\[\d+\](?!.*Illus)/g, '')
  .replace(/\/\*|\*\//g, '')
  .replace(/^ *\* +\* +\*.*$/gm, '')

const blocks = []
for (const chunk of raw.split(/\n\s*\n/)) {
  const lines = chunk.split('\n').filter((l) => l.trim())
  if (!lines.length) continue
  let cur = null
  for (const l of lines) {
    const table = /^ {5,}\S/.test(l) && /^\s*\d+\s*\.|^\s*\d+\.?\.\.\./.test(l)
    const t = (table ? l.trim().replace(/ {3,}/g, ' ¦ ') : l.trim()).replace(/\s+/g, ' ').replace(/\.{4,} ¦ /, '... ')
    if (table) { blocks.push({ kind: 'table', text: t }); cur = null }
    else if (cur) cur.text += ' ' + t
    else blocks.push((cur = { kind: 'p', text: t }))
  }
}

/* ---------- 2. sections and lessons ---------- */
const lessons = []
let chapter = null, section = null, lesson = null, pendingFig = null, intro = []
const flushText = () => {
  if (section && intro.length && !lesson) lessons.push((lesson = { ex: null, chapter, section, blocks: intro.splice(0) }))
  else if (lesson && intro.length) lesson.blocks.push(...intro.splice(0))
}
for (let i = 0; i < blocks.length; i++) {
  const bl = blocks[i], t = bl.text
  if (/^PART I$/.test(t)) continue
  let m
  if (/^PART II$/.test(t)) { flushText(); chapter = { n: 'games', title: 'ILLUSTRATIVE GAMES', intro: [] }; section = null; lesson = null; continue }
  if ((m = t.match(/^GAME (\d+)\. (.+)$/))) {
    const where = blocks[++i].text.replace(/[()]/g, '').replace(/([a-z]) (\d{4})$/, '$1, $2'), who = blocks[++i].text.match(/^White: (.+?)\.? Black: (.+?)\.?$/)
    section = { n: +m[1], title: m[2] }
    lesson = { ex: null, key: 'g' + m[1], game_: +m[1], opening: m[2], where, pw: who[1], pb: who[2], chapter, section, blocks: [], fig: null, whole: true }
    lessons.push(lesson)
    continue
  }
  if (/^CHAPTER [IVX]+$/.test(t)) { flushText(); chapter = { n: t.slice(8), title: blocks[++i].text, intro: [] }; section = null; lesson = null; continue }
  if ((m = t.match(/^(\d+)\. ([A-Z][^a-z]{4,}?)(?: _v\._ [^a-z]+)?(?: _EN MASSE_)?(?: \(.*\))?$/)) && bl.kind === 'p') {
    flushText(); section = { n: +m[1], title: t.replace(/^\d+\. /, '').replace(/ \(.*\)$/, '').replace(/_/g, '') }; lesson = null; pendingFig = null
    continue
  }
  if (!section) { chapter.intro.push(bl); continue }
  if ((m = t.match(/^@@FIG(\d+)@@$/))) {
    // a diagram right before the next "EXAMPLE" belongs to that example
    const next = blocks[i + 1]?.text ?? ''
    if (/^EXAMPLE \d+/.test(next)) pendingFig = +m[1]
    else (lesson ? lesson.blocks : intro).push({ kind: 'fig', n: +m[1] })
    continue
  }
  if ((m = t.match(/^EXAMPLE (\d+)\.(?:--)?\s*/))) {
    const before = lesson ? [] : intro.splice(0)
    lesson = { ex: +m[1], chapter, section, blocks: before, fig: pendingFig }
    pendingFig = null
    lessons.push(lesson)
    const rest = t.slice(m[0].length)
    if (rest) lesson.blocks.push({ kind: 'p', text: rest, first: true })
    continue
  }
  ;(lesson ? lesson.blocks : intro).push(bl)
}
flushText()

// Some examples stop and start again from a second diagram: make those their own lesson.
for (let i = 0; i < lessons.length; i++) {
  const L = lessons[i], cut = FIXES.splits[L.key ?? L.ex]
  if (!cut) continue
  const at = L.blocks.findIndex((x) => x.kind === 'fig' && x.n === cut.fig)
  lessons.splice(i + 1, 0, { ...L, key: cut.key, part: cut.key.slice(-1), blocks: L.blocks.splice(at), fig: cut.fig })
}

/* ---------- 3. replay ---------- */
const TOK = new RegExp(`(?:(\\d{1,3}) ?\\.? ?(\\.{2,})? ?)?(${MOVE_SRC})`, 'g')
const flip = (fen) => { const p = fen.split(' '); p[1] = p[1] === 'w' ? 'b' : 'w'; p[3] = '-'; return p.join(' ') }
const play = (fen, mv) => { const g = new Chess(fen, { skipValidation: true }); const r = g.move(typeof mv === 'string' ? mv : { from: mv.from, to: mv.to, promotion: mv.promotion }); return { san: r.san, from: r.from, to: r.to, fen: g.fen() } }
const problems = []

function convert(L) {
  const fx = FIXES.lessons[L.key ?? L.ex ?? 's' + L.section.n] ?? {}
  // starting position: diagram given before the first move, else the normal start position
  let startFig = L.fig
  if (startFig == null) {
    for (const bl of L.blocks) {
      if (bl.kind === 'fig') { startFig = bl.n; break }
      if (bl.kind === 'table') break
    }
  }
  if (L.whole) startFig = null
  if (fx.fig !== undefined) startFig = fx.fig
  const toks = []
  L.blocks.forEach((bl, bi) => {
    if (bl.kind === 'fig') { toks.push({ t: 'fig', n: bl.n }); return }
    let last = 0, depth = 0
    const push = (s) => { if (s) { toks.push({ t: 'txt', s }); for (const c of s) depth += c === '(' ? 1 : c === ')' ? -1 : 0; if (depth < 0) depth = 0 } }
    for (const m of bl.text.matchAll(TOK)) {
      push(bl.text.slice(last, m.index))
      toks.push({ t: 'mv', n: m[1] ? +m[1] : null, dots: !!m[2], s: m[3], table: bl.kind === 'table', paren: depth > 0, bi })
      last = m.index + m[0].length
    }
    push(bl.text.slice(last).replace(/^(\d+\. )?\.{4,}/, ''))
    toks.push({ t: 'end', table: bl.kind === 'table', first: bl.first })
  })
  const firstMain = fx.first ?? toks.find((t) => t.t === 'mv' && t.table) ?? toks.find((t) => t.t === 'mv' && t.n)
  let start = START, n0 = 1, black = false
  if (firstMain) { n0 = firstMain.n ?? 1; black = firstMain.dots }
  if (startFig) start = `${figures[startFig]} ${black ? 'b' : 'w'} - - 0 ${n0}`
  if (fx.castling) start = start.replace(' - - ', ` ${fx.castling} - `)
  const game = [{ fen: start }] // game[i].fen = position after i plies
  const idxOf = (n, blk) => 2 * (n - n0) + (blk ? 1 : 0) - (black ? 1 : 0)
  let v = null // running variation {idx, fen, main?}
  let mvNo = -1, bad = 0
  const out = []

  // how well do the following tokens fit after choosing this candidate?
  const look = (ti, fen, idx, d = 7) => {
    if (!d) return 0
    let j = ti + 1
    while (j < toks.length && (toks[j].t === 'txt' && /^[\s,;.()!?¦]*$/.test(toks[j].s) || toks[j].t === 'end' || toks[j].t === 'fig')) j++
    const nx = toks[j]
    if (!nx || nx.t !== 'mv') return 0
    if (nx.n != null && idxOf(nx.n, nx.dots) !== idx + 1) return 0
    const cs = candidates(fen, nx.s)
    if (!cs.length) return -5
    return 1 + Math.max(...cs.slice(0, 4).map((c) => look(j, play(fen, c).fen, idx + 1, d - 1)))
  }
  const best = (ti, fen, idx, tok) => {
    const cs = candidates(fen, tok.s)
    if (cs.length < 2) return { c: cs[0], amb: false }
    const sc = cs.map((c) => look(ti, play(fen, c).fen, idx))
    const mx = Math.max(...sc), top = cs.filter((_, i) => sc[i] === mx)
    return { c: top[0], amb: top.length > 1 ? cs.map((c) => c.san).join('/') : false }
  }

  let prevMv = null, textSince = ''
  const vh = {} // positions seen inside side lines, by ply, most recent first
  const remember = (ix, f) => { (vh[ix] ??= []).unshift(f) }
  const parens = []
  const id = `Ex ${L.key ?? L.ex ?? 's' + L.section.n}`
  toks.forEach((tok, ti) => {
    if (tok.t === 'txt') {
      for (const c of tok.s) { if (c === '(') parens.push(v); else if (c === ')' && parens.length) { const old = parens.pop(); if (old) v = old } }
      textSince += tok.s; out.push(tok); return
    }
    if (tok.t === 'end') { out.push(tok); textSince += ' ¶ '; parens.length = 0; return }
    if (tok.t === 'fig') { out.push({ ...tok, at: game.length - 1 }); return }
    mvNo++
    const o = fx.moves?.[mvNo] ?? (fx.vars?.some(([a, b]) => mvNo >= a && mvNo <= b) ? { as: 'var' } : undefined)
    const alone = tok.n == null
    const joined = alone && prevMv && /^[\s¦]*[,;.]?\s*(best|e\.p\.|\([^)]*\))?[,;]?[\s¦]*$/.test(textSince.replace(/¶/g, '')) && !(/¶/.test(textSince) && !tok.table)
    let role, idx
    if (o?.as === 'skip') { out.push({ t: 'txt', s: o.text }); textSince = ''; return }
    if (!alone) {
      idx = idxOf(tok.n, tok.dots)
      const contV = v && v.idx + 1 === idx
      const isMain = (idx === game.length - 1 && !tok.paren && tok.table) || (idx === game.length - 1 && !tok.paren && !(contV && prevMv?.role === 'var' && !/¶/.test(textSince)) && !/\b(if|had|suppose|should|cannot win|can't win|e\.g\.|instead|after)\b[^.;:]*$/i.test(textSince.slice(-60)))
      role = isMain && !(L.whole && !tok.table) ? 'main' : 'var' // in a whole game, only the printed columns are the game
    } else if (joined) { role = prevMv.role; idx = prevMv.idx + 1 } else role = 'idea'
    if (o?.as) role = o.as
    if (role === 'main') idx = game.length - 1

    const cur = game.length - 1
    // candidate base positions, best first: [fen, ply index, isThreat]
    let opts = []
    const seen = (ix) => (vh[ix] ?? []).map((f) => [f, ix])
    if (o?.vh != null) opts = seen(o.vh)
    else if (o?.from === 'v') opts = [[v.fen, v.idx + 1]]
    else if (o?.at != null) opts = [[game[o.at].fen, o.at]]
    else if (role === 'main') opts = [[game[cur].fen, cur]]
    else if (role === 'var') {
      idx ??= v ? v.idx + 1 : cur
      if (v && v.idx + 1 === idx) opts.push([v.fen, idx])
      if (tok.table || /¶/.test(textSince) === false) opts.push(...seen(idx))
      if (game[idx]) opts.push([game[idx].fen, idx])
      opts.push(...seen(idx))
    } else {
      const cue = textSince.slice(-70)
      const altFirst = /\b(if|not|instead|better|best|might|could|alternative|other|otherwise|would)\b/i.test(cue)
      if (prevMv?.role === 'idea' && prevMv.base && /\bor\b[^.;]*$/i.test(cue)) opts.push(prevMv.base)
      const newSentence = /[.!?]\s/.test(textSince) && prevMv?.role === 'idea'
      if (altFirst && prevMv?.role === 'var' && !/¶/.test(textSince)) opts.push(prevMv.base)
      if (v && prevMv?.role !== 'main' && !newSentence) opts.push([v.fen, v.idx + 1])
      const alt = cur > 0 ? [[game[cur - 1].fen, cur - 1]] : [], now = [[game[cur].fen, cur]], nul = [[flip(game[cur].fen), cur, true]]
      if (L.whole && joined && v) opts.unshift([v.fen, v.idx + 1]) // "If then A; B, C": carry on the same line
      opts.push(...(/threat/i.test(cue) ? [...nul, ...alt, ...now] : altFirst ? [...alt, ...now, ...nul] : [...now, ...alt, ...nul]))
    }
    opts = opts.filter(Boolean)
    if (o?.flip) opts = opts.map(([f, ix]) => [flip(f), ix, true])
    if (o?.after) opts = opts.flatMap(([f, ix, th]) => {
      try { for (const san of o.after) { const r = play(f, san); if (role === 'main') game.push({ ...r, silent: true }); f = r.fen; ix++ } } catch { return [] }
      return [[f, ix, th]]
    })
    if (role === 'idea' && !o) {
      // "...forces Black to play P - Q 4": read the move from the side that is named
      const who = [...textSince.replace(/.*¶/s, '').replace(/.*[.;:] /s, '').matchAll(/\b(White|Black|He|he)\b(?!'s)(?! (?:King|Queen|Rook|Pawn|Bishop|Knight|has))/g)].map((m) => m[1]).filter((w) => /White|Black/.test(w)).at(-1)
      if (who) { const w = who[0].toLowerCase(); opts = [...opts.filter((x) => x && x[0].split(' ')[1] === w), ...opts.filter((x) => x && x[0].split(' ')[1] !== w)] }
    }
    let pick = null, fen, threat = false, fallback = null
    for (const [f, ix, th] of opts) {
      let p2
      if (o?.san) p2 = { c: new Chess(f, { skipValidation: true }).moves({ verbose: true }).find((m) => m.san === o.san) }
      else try { p2 = best(ti, f, ix, tok) } catch { continue }
      if (!p2.c) continue
      const good = look(ti, play(f, p2.c).fen, ix) >= 0
      if (good) { pick = p2; fen = f; idx = ix; threat = !!th; break }
      fallback ??= { p2, f, ix, th }
    }
    if (!pick && fallback) { pick = fallback.p2; fen = fallback.f; idx = fallback.ix; threat = !!fallback.th }
    if (!pick?.c) {
      bad++; problems.push(`${id} #${mvNo} ${role} "${tok.n ?? ''}${tok.dots ? '...' : ''} ${tok.s}" idx ${idx} | …${textSince.slice(-50)}| ${opts[0]?.[0] ?? 'no position'}`)
      out.push({ t: 'mv', role: 'bad', s: tok.s, n: tok.n, dots: tok.dots, no: mvNo }); prevMv = { role, idx: idx ?? -9 }; textSince = ''; return
    }
    if (pick.amb && !o?.ok) problems.push(`${id} #${mvNo} AMBIGUOUS ${tok.s} -> ${pick.amb} (took ${pick.c.san})`)
    const r = play(fen, pick.c)
    if (role === 'main') { game.push({ ...r, table: tok.table }); v = null } else { if (!threat || role === 'var') remember(idx, fen); remember(idx + 1, r.fen); v = { idx, fen: r.fen } }
    const rec = { t: 'mv', role, san: r.san, fen: r.fen, from: r.from, to: r.to, n: tok.n, dots: tok.dots, white: fen.split(' ')[1] === 'w', idx, threat, no: mvNo, src: tok.s, mark: tok.s.match(/[!?]+$/)?.[0] ?? '' }
    if (role === 'main') rec.ply = game.length - 1
    out.push(rec); prevMv = { role, idx, base: [fen, idx, threat] }; textSince = ''
  })
  return { ...L, start, startFig, game, out, bad, n0, black }
}

const done = lessons.map(convert)

/* ---------- 4. reports ---------- */
const pieces = (f) => f.split(' ')[0]
const expand = (f) => pieces(f).replace(/\d/g, (d) => '.'.repeat(+d)).split('/').join('')
for (const L of done) {
  for (const o of L.out) {
    if (o.t !== 'fig' || o.n === L.startFig) continue
    const hit = L.game.findIndex((g) => pieces(g.fen) === pieces(figures[o.n]))
    if (hit < 0) {
      const A = expand(figures[o.n]), ds = L.game.map((g, i) => [[...expand(g.fen)].map((c, k) => (c !== A[k] ? 'abcdefgh'[k % 8] + (8 - (k >> 3)) + ':' + A[k] + '>' + c : '')).filter(Boolean), i]).sort((x, y) => x[0].length - y[0].length)[0]
      problems.push(`Ex ${L.key ?? L.ex} FIG ${o.n} does not match; closest after ply ${ds?.[1]} (at ${o.at}): ${ds?.[0].join(' ')}`)
    } else o.ply = hit
  }
}
if (report) {
  const pick = done.filter((L) => !only || only.includes(L.ex))
  for (const L of pick) {
    if (only || process.argv.includes('--full')) {
      console.log(`\n### Ex ${L.key ?? L.ex} [${L.section.n}. ${L.section.title}] fig ${L.startFig} ${L.start}`)
      console.log(L.out.map((o) => (o.t === 'txt' ? o.s : o.t === 'end' ? '\n' : o.t === 'fig' ? `[FIG${o.n}@${o.ply}]` : `«${o.no}${{ main: 'M', var: 'v', idea: o.threat ? 't' : 'i', bad: 'BAD' }[o.role]}${o.n != null ? ':' + o.n + (o.dots ? '…' : '.') : ''} ${o.san ?? o.s}»`)).join(''))
    } else console.log(`Ex ${L.ex ?? '-'} s${L.section.n} fig ${L.startFig ?? 'start'} main ${L.game.length - 1} plies, bad ${L.bad}: ${L.game.slice(1).map((g) => g.san).join(' ').slice(0, 160)}`)
  }
  const pp = only ? problems.filter((p) => only.some((n) => p.startsWith(`Ex ${n} `))) : problems
  console.log(`\n${pp.length} problems`); console.log(pp.join('\n'))
}

/* ---------- 5. export ---------- */
const PAWN = { 'Q R': 'a', 'Q Kt': 'b', 'Q B': 'c', Q: 'd', K: 'e', 'K B': 'f', 'K Kt': 'g', 'K R': 'h' }
const WORD = { K: 'King', Q: 'Queen', R: 'Rook', B: 'Bishop', Kt: 'Knight', P: 'Pawn' }
const leftovers = []
function prose(text, key) {
  return text
    .replace(/\b([KQ] (?:Kt|B|R)) (?=P\b|Pawns?\b)/g, (_, f) => PAWN[f] + '-')
    .replace(/\b([KQ]) (?=P\b)/g, (_, f) => PAWN[f] + '-')
    .replace(/\b(Kt|R|B)(?=(?:'s)? P\b)/g, (f) => WORD[f] + "'s")
    .replace(/-P\b/g, '-Pawn').replace(/\bP(?=\b(?!\.? ?[A-Z][a-z]))/g, 'Pawn')
    .replace(/\bdis\. ch\./g, '(discovered check).').replace(/\b([KQ]) (?=(?:Kt|B|R)\b)/g, (_, f) => WORD[f] + "'s ")
    .replace(/(?<![A-Z]\. ?|[A-Z]\. [A-Z]\. )\b(Kt|K|Q|R|B)\b(?!\.\w)/g, (m, f, at, all) => {
      if (/(King|Queen)'s $/.test(all.slice(0, at))) return WORD[f]
      const around = all.slice(Math.max(0, at - 12), at + 14)
      if (/^[A-Z]\. ?[A-Z]/.test(all.slice(at)) && !/\b(the|a|an|his|my|own|for|and|to)( \w+'s)? $/.test(all.slice(0, at))) return m
      if (/(White|Black): $/.test(all.slice(0, at)) || /^[A-Z]\. /.test(all.slice(at)) && /[A-Z][a-z]/.test(all.slice(at + 3, at + 6)) && !/\b(the|a|an|his|my) $/.test(all.slice(0, at))) return m
      leftovers.push(`${key}: …${around.replace(/\n/g, ' ')}…`)
      return WORD[f]
    })
    .replace(/ {2,}/g, ' ').replace(/--/g, '\u2014')
}
const SQTOK = /\b(?:[KQ] )?(?:Kt|B|R|K|Q) ?[1-8]\b/g
const cap = (t) => t.charAt(0) + t.slice(1).toLowerCase()
const nice = (t) => cap(t.trim()).replace(/ruy lopez/i, 'Ruy Lopez').replace(/ knight/g, ' Knight').replace(/ bishop/g, ' Bishop').replace(/\brook/g, 'Rook').replace(/\bpawn/g, 'Pawn').replace(/ pieces?/g, (m) => m).replace(/ _v\._ /g, ' v. ')

const surname = (n) => n.split(' ').at(-1)
const data = done.map((L) => {
  const key = L.key ?? L.ex ?? 's' + L.section.n
  const sqs = (FIXES.squares[key] ?? '').split(' ').filter(Boolean)
  let si = 0
  const paras = []
  let runs = [], table = false
  const add = (r) => { if (typeof r === 'string' && typeof runs.at(-1) === 'string') runs[runs.length - 1] += r; else runs.push(r) }
  const addText = (s) => {
    let last = 0
    for (const m of s.matchAll(SQTOK)) {
      add(prose(s.slice(last, m.index), key)); add({ q: sqs[si++] ?? '??' }); last = m.index + m[0].length
    }
    add(prose(s.slice(last), key))
  }
  const flush = () => {
    const clean = runs.map((r) => (typeof r === 'string' ? r.replace(/\s*¦\s*/g, ' ') : r)).filter((r) => r !== '')
    if (typeof clean[0] === 'string') clean[0] = clean[0].trimStart()
    if (clean.some((r) => typeof r !== 'string' || r.trim())) paras.push({ ...(table ? { t: 1 } : {}), r: clean.filter((r) => r !== '') })
    runs = []
  }
  // the chapter's opening words go in front of its first lesson
  if (L.chapter && !L.chapter.used) { L.chapter.used = true; for (const b of L.chapter.intro) { addText(b.text); flush() } }
  for (const o of L.out) {
    if (o.t === 'end') { table = o.table; flush(); table = false } else if (o.t === 'txt') addText(o.s)
    else if (o.t === 'fig') {
      flush()
      // a diagram is only worth showing when it is not a position of the main line
      if (o.n !== L.startFig && o.ply == null) paras.push({ fig: figures[o.n] })
    } else {
      const num = o.n != null ? (o.dots ? `${o.n}...` : `${o.n}.`) : ''
      const mark = o.mark ? { k: o.mark } : {}
      if (o.role === 'main') add({ m: o.ply, ...(num ? { n: num } : {}), ...mark })
      else { const dots = !num && !o.white && o.role === 'idea' ? '...' : num; add({ v: o.san, f: o.fen.split(' ').slice(0, 4).join(' '), a: o.from + o.to, ...(dots ? { n: dots } : {}), ...mark }) }
    }
  }
  flush()
  if (si !== sqs.length) problems.push(`Ex ${key} squares: text has ${si}, list has ${sqs.length}`)
  const kings = /K/.test(L.start) && /k/.test(L.start.split(' ')[0])
  return {
    id: String(key), ex: L.ex ?? null, part: L.part, ch: L.chapter.n, sec: L.section.n,
    title: L.whole ? `${surname(L.pw)} v. ${surname(L.pb)}` : FIXES.titles[key],
    ...(L.whole ? { game: { n: L.game_, white: L.pw, black: L.pb, where: L.where, opening: nice(L.opening).replace('Queen\'s gambit', "Queen's Gambit").replace(/ defence/, ' Defence').replace(/ declined/, ' Declined').replace(/ game/, ' Game'), result: FIXES.games[key][0], about: FIXES.games[key][1] } } : {}),
    start: L.start.replace(/ - - 0 \d+$/, ' - - 0 1'), n0: L.n0 || 1,
    hero: FIXES.hero[key] ?? L.start.split(' ')[1], line: L.game.slice(1).map((g) => g.san), kings,
    board: L.startFig != null || L.game.length > 1, body: paras,
  }
})
const chapters = []
for (const L of done) {
  let c = chapters.find((x) => x.n === L.chapter.n)
  if (!c) chapters.push((c = { n: L.chapter.n, title: nice(L.chapter.title), sections: [] }))
  if (!c.sections.some((x) => x.n === L.section.n)) c.sections.push({ n: L.section.n, title: nice(L.section.title) })
}
if (report) { console.log('\nEXPORT'); console.log(problems.filter((p) => /squares/.test(p)).join('\n')); console.log(leftovers.join('\n')) }
else {
  const line = (a) => '[\n' + a.map((x) => JSON.stringify(x)).join(',\n') + '\n]\n'
  mkdirSync('public/data', { recursive: true })
  writeFileSync('public/data/lessons.json', line(data)); writeFileSync('src/data/chapters.json', JSON.stringify(chapters, null, 1) + '\n')
  console.log(`${data.length} lessons, ${data.reduce((n, l) => n + l.line.length, 0)} main-line moves, ${problems.length} notes`)
}
