# Chess Companion

A phone-first chess trainer: https://jmhernandez1993.github.io/ChessCompanion/

- **Book**: Capablanca's *Chess Fundamentals* (1921) complete: 71 interactive lessons and his 14 annotated games. You find the book's moves on the board, and every side line in the text can be tapped to see it.
- **Puzzles**: five a day near your level, three of them leaning on planning and endings, plus unlimited practice.
- **Play**: a computer opponent with six levels, hints, take-back and a warning before you lose material. Any lesson's starting position can be played out.
- **Game review**: after each game, an accuracy score, a graph, every move judged and explained, your mistakes to try again, and planning notes that point to a lesson.

It works offline once installed. Progress is saved on the device only.

## Run it

```sh
npm install
npm run dev
```

## Put it on a phone

Open the site on the phone, then Share, Add to Home Screen. Every push to `main` updates it (Settings, Pages is set to "GitHub Actions").

## Credits

- Text: José Raúl Capablanca, *Chess Fundamentals*, 1921, public domain. Notation converted, a few misprints corrected.
- Puzzles: [Lichess open database](https://database.lichess.org/#puzzles), CC0.
- Pieces: Cburnett and Rfc1394, Wikimedia Commons, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/), via cm-chessboard.
- Strongest opponent and game reviews: [Stockfish.js 19](https://github.com/nmrugg/stockfish.js), a build of [Stockfish](https://github.com/official-stockfish/Stockfish), [GPL-3.0](public/engine/LICENSE.txt). Included unmodified and run as a separate program.
- Fonts: Newsreader and Schibsted Grotesk, OFL 1.1.
