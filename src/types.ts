export type Side = 'w' | 'b'
/** A run of lesson text: words, a named square, a main-line move, or a side-line move. */
export type Run =
  | string
  | { q: string }
  | { m: number; n?: string; k?: string }
  | { v: string; f: string; a: string; n?: string; k?: string }
export type Para = { t?: 1; r: Run[]; fig?: undefined } | { fig: string; r?: undefined; t?: undefined }
export interface Lesson {
  id: string; ex: number | null; part?: string; ch: string; sec: number; title: string
  start: string; n0: number; hero: Side; line: string[]; kings: boolean; board: boolean; body: Para[]
  game?: { n: number; white: string; black: string; where: string; opening: string; result: string; about: string }
}
export interface Chapter { n: string; title: string; sections: { n: number; title: string }[] }
/** id, position, moves (first one is the opponent's), rating, themes */
export type Puzzle = [string, string, string, number, string]
