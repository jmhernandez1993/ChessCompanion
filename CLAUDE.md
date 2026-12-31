# ChessCompanion

Phone-first chess trainer for one player rated about 800-1000 whose weak spot is strategy. Same setup as the owner's `pokemon-binder`: React 19, Vite, TypeScript, installable PWA, GitHub Pages.

## Commands

- `npm run dev`: run locally
- `npm test`: replays every lesson and puzzle, checks the engine, the game review and the practice positions
- `npm run build`: the installable app, in `dist/`
- `npm run build:preview`: one page plus `data/`, in `dist-preview/`, for the private preview in chat
- `npm run book`: rebuilds the lessons from the book text

## Trying changes from the phone

The owner tests in chat on a phone. After a change: `npm run build:preview`, then update the existing artifact "Chess Companion" with `dist-preview/index.html` and any changed file in `data/` or `engine/`. Keep the same artifact so progress saved in the browser survives. Never rename the `chess-companion` storage key or lesson ids; new saved fields need a default in `src/store.ts`.

## Layout

- `src/components/`: `Board` (tap, drag, keyboard), `Lesson`, `Book`, `Today` (daily puzzles), `Play`, `Review`
- `src/engine/`: own engine (alpha-beta, runs in a worker); levels are in `client.ts`
- `public/engine/`: Stockfish.js 19 lite (GPL-3.0, unmodified), run as a separate worker by `src/engine/stockfish.ts`. It plays lesson practice and level 6 and does the game reviews; the own engine steps in when it cannot load
- `src/practice.ts`, `src/data/practice.json`: "Play this position". Always against the strongest play, never at the saved level. Each lesson has a goal (win, draw or press), and `skip` starts it where the lesson's idea is on the board
- `src/components/Explore.tsx`: "Explore" in a lesson. A free board from the position on screen, for both sides or with the computer replying. `src/data/handovers.json` lists the passages where the book tells the reader to work something out ("Work it out on the board"), and the position each one means
- `src/update.ts`: the installed app looks for a new version whenever it comes back on screen. The version is shown at the end of the Book tab
- `src/review/judge.ts`: verdict and explanation for each move, accuracy, planning notes tied to lessons
- `src/store.ts`: everything saved on the device
- `src/themes.ts`: what each puzzle idea teaches, strategic ones first
- `public/data/`: generated, do not edit by hand

## The book

Text: Capablanca's *Chess Fundamentals* (1921, public domain), in `scripts/source/`. `scripts/convert-book.mjs` rewrites the old descriptive notation as algebraic and replays every move. When something reads wrong, fix it in `scripts/lib/book-fixes.mjs`, not in the JSON; `npm run book -- --report --only=43` shows how one example was read. Keep Capablanca's wording. Do not copy text from modern algebraic editions, whose edits are under copyright.

All of it is converted: Part I (71 lessons) and Part II (14 annotated games, ids `g1` to `g14`). Whole games are shown from the winner's side, and can be followed along or guessed move by move.

## Look

A wooden set: walnut and maple squares with a light grain (`scripts/make-board.py` draws `src/assets/board.webp`), ivory and charcoal pieces, brass for whatever needs attention. a1 and h8 are dark squares. Schibsted Grotesk is the app speaking, Newsreader is Capablanca.
