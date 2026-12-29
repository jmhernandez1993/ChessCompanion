import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess, DEFAULT_POSITION } from 'chess.js'
import type { Side } from '../types'
import { dayKey, keep, set, useStore, type Game, type Past } from '../store'
import { ask, LEVELS } from '../engine/client'
import type { Reply } from '../engine/engine'
import { standIn, strong, warm, type Verdict } from '../engine/stockfish'
import { drill, goalText, outcomeText, slipped } from '../practice'
import { Board } from './Board'

const parts = (u: string) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] })
const replay = (g: Game) => { const c = new Chess(g.start), seen = [c.fen()]; for (const m of g.moves) { c.move(parts(m)); seen.push(c.fen()) } return { c, seen } }
const pawns = (cp: number) => (cp >= 800 ? 'a Queen' : cp >= 430 ? 'a Rook' : cp >= 260 ? 'a piece' : 'about two Pawns')

const when = (d: string) => { const [y, m, x] = d.split('-').map(Number); return new Date(y, m - 1, x).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) }
const idOf = (g: Game) => g.id ?? 1

function Setup() {
  const s = useStore()
  const [me, setMe] = useState<Side | 'r'>('w')
  const lv = LEVELS[s.level - 1]
  return (
    <section className="page">
      <header className="top"><h1>Play the computer</h1><p>Start at level 3. Move up when you win two in a row.</p></header>
      <div className="wrap">
        <fieldset><legend>Level</legend><div className="seg">{LEVELS.map((l) => <button key={l.n} aria-pressed={s.level === l.n} onClick={() => set({ level: l.n })}>{l.n}</button>)}</div><p>{lv.note}.</p></fieldset>
        <fieldset><legend>You play</legend><div className="seg">{([['w', 'White'], ['b', 'Black'], ['r', 'Either']] as const).map(([k, t]) => <button key={k} aria-pressed={me === k} onClick={() => setMe(k)}>{t}</button>)}</div></fieldset>
        <label className="check"><input type="checkbox" checked={s.coach} onChange={(e) => set({ coach: e.target.checked })} /><span>Warn me when I'm about to lose material</span></label>
        <button className="btn" onClick={() => set({ game: { start: DEFAULT_POSITION, moves: [], level: s.level, me: me === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : me, id: Date.now() } })}>Start game</button>
      </div>
      {s.past.length > 0 && <div className="history"><h2>Your games</h2><ul>{s.past.map((p) => <li key={p.id}><button onClick={() => set({ review: p.id })}><i className={p.result} aria-hidden="true" /><span>{p.game.practice ? `${p.result === 'won' ? 'Won' : p.result === 'lost' ? 'Lost' : 'Drew'}: ${p.game.from}` : `${p.result === 'won' ? 'Won' : p.result === 'lost' ? 'Lost' : 'Drew'} at level ${p.game.level}`}<small>{when(p.day)}, {Math.ceil(p.game.moves.length / 2)} moves</small></span><em>{p.acc != null ? `${p.acc}` : 'Review'}</em></button></li>)}</ul></div>}
    </section>
  )
}

function Match({ game }: { game: Game }) {
  const { coach } = useStore()
  const pr = drill(game.practice), top = !!pr || game.level === 6 // Stockfish plays practice and level 6
  const { c, seen } = useMemo(() => replay(game), [game])
  const fen = c.fen(), over = c.isGameOver() || !!game.resigned || !!game.agreed, mine = c.turn() === game.me && !over
  const [marks, setMarks] = useState<string[]>([])
  const [warn, setWarn] = useState<{ uci: string; text: string; fen: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [level, setLevel] = useState(false) // nothing left to play for
  const best = useRef<{ fen: string; r: Promise<Reply | Verdict> } | null>(null)
  const ahead = useRef<{ fen: string; v: Verdict } | null>(null) // the reply, already worked out while checking the move
  const list = useRef<HTMLParagraphElement>(null)

  useEffect(() => { if (top) warm() }, [top])
  // only if this same game is still on the board, since an answer can take a moment
  const push = (u: string) => set((s) => (s.game?.id === game.id && s.game?.moves.length === game.moves.length ? { game: { ...s.game, moves: [...s.game.moves, u] } } : {}))
  useEffect(() => { setMarks([]); setWarn(null); list.current?.scrollTo({ left: 1e6 }) }, [fen])
  useEffect(() => {
    if (over) return
    let live = true
    if (mine) {
      const r = top ? strong(fen, game.start, game.moves, 700).then((v) => { if (live) setLevel(v.wdl[1] >= 900); return v }) : ask({ fen, depth: 7, ms: 700 })
      best.current = { fen, r }
      return () => { live = false }
    }
    const lv = LEVELS[game.level - 1], t = Date.now()
    setBusy(true)
    const early = game.start === DEFAULT_POSITION && game.moves.length < (top ? 6 : 10) // some variety in the first moves
    const think: Promise<Reply | Verdict> = !top || early ? ask({ fen, past: seen.slice(0, -1), ...lv, noise: lv.noise || (early ? 12 : 0) })
      : ahead.current?.fen === fen ? Promise.resolve(ahead.current.v) : strong(fen, game.start, game.moves, 900)
    think.then((r) => {
      setTimeout(() => { if (live && r.move) { setBusy(false); push(r.move) } }, Math.max(0, 450 - (Date.now() - t)))
    })
    return () => { live = false; setBusy(false) }
  }, [fen, over, mine]) // eslint-disable-line react-hooks/exhaustive-deps

  const onMove = async (m: { from: string; to: string; promotion?: string }) => {
    const u = m.from + m.to + (m.promotion ?? '')
    if (best.current?.fen !== fen || (pr ? pr.quiet : !coach)) return push(u)
    const g = new Chess(fen), r = g.move(m), next = g.fen()
    if (g.isGameOver() && !(pr && g.isStalemate())) return push(u)
    setBusy(true)
    const b = await best.current.r
    const a = g.isStalemate() ? null : top ? await strong(next, game.start, [...game.moves, u], 800) : await ask({ fen: next, depth: 6, ms: 500 })
    setBusy(false)
    let text: string | null = null
    if (pr && !a) text = (b as Verdict).wdl[0] >= 900 ? `${r.san} is stalemate: no legal move, so it is a draw.` : null
    else if (a?.move) {
      if (top) ahead.current = { fen: next, v: a as Verdict }
      const loss = b.score + a.score, reply = new Chess(next).move(parts(a.move)).san
      text = pr ? slipped(b as Verdict, a as Verdict, r.san, reply) : loss >= 170 && b.score > -500 && -a.score < 500 ? `${r.san} ${top ? 'is a mistake' : `loses ${pawns(loss)}`}: look at ${reply}.` : null
    }
    if (text && b.move !== u) setWarn({ uci: u, text, fen: next }); else push(u)
  }
  const hint = async () => { const r = await best.current?.r; if (r?.move) setMarks((x) => (x.length ? [r.move!.slice(0, 2), r.move!.slice(2, 4)] : [r.move!.slice(0, 2)])) }
  // undo to the person's previous turn: their own move, and the reply if there was one
  const undo = c.turn() === game.me ? 2 : 1
  const mineCount = Math.floor((game.moves.length + (game.start.split(' ')[1] === game.me ? 1 : 0)) / 2)
  const again = () => set({ game: { ...game, moves: [], resigned: false, agreed: false, id: Date.now() } })
  const back = () => set({ game: { ...game, resigned: false, agreed: false, moves: game.moves.slice(0, game.moves.length - undo) } })

  const won = c.isCheckmate() && c.turn() !== game.me
  const status = warn ? 'Are you sure?' : game.resigned ? 'You resigned' : game.agreed ? 'A draw.' : c.isCheckmate() ? (won ? 'Checkmate. You win.' : 'Checkmate. The computer wins.')
    : c.isStalemate() ? 'Stalemate. A draw.' : c.isGameOver() ? 'A draw.' : mine ? (busy ? 'Checking your move…' : c.isCheck() ? 'You are in check' : 'Your move') : 'Thinking…'
  // a finished game goes into the list; a resignation counts as a loss
  const result: Past['result'] | null = !over ? null : game.resigned ? 'lost' : c.isCheckmate() ? (won ? 'won' : 'lost') : 'drew'
  const how = game.resigned ? 'by resignation' : game.agreed ? 'by agreement' : c.isCheckmate() ? 'by checkmate' : c.isStalemate() ? 'by stalemate' : c.isInsufficientMaterial() ? 'with too few pieces to mate' : c.isThreefoldRepetition() ? 'by repetition' : 'by the fifty-move rule'
  useEffect(() => { if (result && game.moves.length > 1) keep({ id: idOf(game), day: dayKey(), game, result, how }) }, [result]) // eslint-disable-line react-hooks/exhaustive-deps
  const sans = c.history(), first = +game.start.split(' ')[5], b0 = game.start.split(' ')[1] === 'b' ? 1 : 0
  const last = warn ? warn.uci.slice(0, 4) : game.moves.at(-1)?.slice(0, 4) ?? null

  return (
    <section className="page match">
      <header className="top slim"><h1>{status}</h1><p>{pr ? game.from : `Level ${game.level}`}</p></header>
      <div className="stage"><Board fen={warn?.fen ?? fen} last={last} side={game.me} can={mine && !busy && !warn ? game.me : null} marks={marks} onMove={onMove} /></div>
      {warn ? (
        <div className="warn" role="alertdialog" aria-label="Careful">
          <p>{warn.text}</p>
          <div className="row"><button className="btn" onClick={() => setWarn(null)}>Take it back</button><button className="btn quiet" onClick={() => push(warn.uci)}>{pr ? 'Play on' : 'Play it anyway'}</button></div>
        </div>
      ) : (
        <>
          <p className="score" ref={list}>{sans.length ? sans.map((x, i) => <span key={i}>{(i + b0) % 2 === 0 || i === 0 ? <i>{first + ((i + b0) >> 1)}.{(i + b0) % 2 ? '..' : ''}</i> : null}{x} </span>) : pr ? 'The computer plays its best.' : 'Moves appear here.'}</p>
          {pr && <p className="goal">{result ? outcomeText(game, result) : goalText(pr)}{!result && pr.skip && !sans.length ? " The book's line up to here is already played." : ''}</p>}
          {top && sans.length > 0 && standIn() && <p className="note">Stockfish did not load here, so the app's own engine is playing at full strength.</p>}
          <div className="row pad">
            {pr && over && <button className="btn" onClick={again}>Try again</button>}
            {over && game.moves.length > 1 ? <button className={`btn${pr ? ' quiet' : ''}`} aria-label="Review game" onClick={() => set({ review: idOf(game) })}>{pr ? 'Review' : 'Review game'}</button> : over ? null : <button className="btn quiet" onClick={hint} disabled={!mine}>Hint</button>}
            {pr && over && <button className="btn quiet" aria-label="Back to the lesson" onClick={() => set({ game: null, lesson: game.practice!, tab: 'book' })}>Lesson</button>}
            {!pr && over && <button className="btn quiet" onClick={again}>Play again</button>}
            {!over && <button className="btn quiet" onClick={back} disabled={busy || !mineCount}>Take back</button>}
            {pr && !over && (level || pr.quiet) && mine && mineCount >= 15 && <button className="btn quiet" onClick={() => set({ game: { ...game, agreed: true } })}>Agree a draw</button>}
            {pr && !over ? <button className="btn quiet" onClick={() => set({ game: null, lesson: game.practice!, tab: 'book' })}>Leave</button>
              : !pr && <button className="btn quiet" onClick={() => (over || !sans.length ? set({ game: null }) : set({ game: { ...game, resigned: true } }))}>{over || !sans.length ? 'New game' : 'Resign'}</button>}
          </div>
        </>
      )}
    </section>
  )
}
export function Play() { const { game } = useStore(); return game ? <Match game={game} /> : <Setup /> }
