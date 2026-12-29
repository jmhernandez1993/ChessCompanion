// Playing a lesson's position out against the strongest defence.
import { Chess } from 'chess.js'
import data from './data/practice.json'
import type { Lesson, Side } from './types'
import { set, type Game } from './store'
import type { Verdict } from './engine/stockfish'

/** goal: what best play allows. skip: book moves already made, up to the point where the idea is on the board.
 *  par: Capablanca's number of moves to mate. quiet: the engine misjudges this one, so it gives no verdicts. */
export interface Drill { goal: 'win' | 'draw' | 'press'; skip?: number; me?: Side; par?: number; quiet?: boolean }
export const drill = (id?: string): Drill | undefined => (data as Record<string, Drill>)[id ?? '']

export function practiceGame(l: Lesson, d: Drill): Game {
  const g = new Chess(l.start)
  l.line.slice(0, d.skip ?? 0).forEach((m) => g.move(m))
  const start = g.fen().replace(/ \d+ \d+$/, ' 0 1')
  return { start, moves: [], level: 6, me: d.me ?? l.hero, from: l.title, practice: l.id, id: Date.now() }
}
export function startPractice(l: Lesson) {
  const d = drill(l.id)
  if (d) set({ lesson: null, tryout: null, tab: 'play', review: null, game: practiceGame(l, d) })
}

export const goalText = (d: Drill) => (d.goal === 'win' ? (d.par ? `Goal: checkmate. Capablanca's line takes ${d.par} moves.` : 'Goal: win against the best defence.')
  : d.goal === 'draw' ? 'Goal: hold the draw against the best play.' : "Goal: don't lose, and win if you can. With best play it is level.")

/** What the lesson's end screen says about practising. */
export const invite = (d?: Drill) => (!d ? '' : d.goal === 'win' ? 'Now win it yourself: the computer defends as well as it can.' : d.goal === 'draw' ? 'Now hold the draw yourself: the computer tries everything to win.' : 'Now play it yourself against the computer at its best.')

/** Says so when a move changes what the position is worth with best play. */
export function slipped(before: Verdict, after: Verdict, san: string, reply: string): string | null {
  const [w] = before.wdl, lb = before.wdl[2], [la, , wa] = after.wdl // `after` is seen from the other side
  if (w >= 900 && la >= 800) return `${san} turns a win into a loss: look at ${reply}.`
  if (w >= 900 && wa <= 600) return `${san} lets the win slip. After ${reply}, best play is only a draw.`
  if (lb <= 300 && la >= 900) return `${san} loses: look at ${reply}. You were still holding on before it.`
  return null
}

/** How a finished practice game went, measured against its goal. */
export function outcomeText(game: Game, result: 'won' | 'lost' | 'drew'): string {
  const d = drill(game.practice), n = Math.ceil(game.moves.length / 2)
  if (!d) return ''
  if (result === 'won') return d.par ? `Mate in ${n}. ${n <= d.par ? `Capablanca's line takes ${d.par}.` : `Capablanca's line takes ${d.par}, so there is time to save.`}` : 'You won it against the best defence.'
  if (result === 'drew') return d.goal === 'win' ? 'The win got away. Try it again from the start.' : 'You held it against the best play.'
  return d.goal === 'win' ? 'This one was a win. Try it again, and watch for the moment it turns.' : 'Try it again. It can be held.'
}
