# Shivansh Bansal's portfolio

**[shivanshbansal.is-a.dev](https://shivanshbansal.is-a.dev)**

A portfolio on a 3D chessboard at night. Each light piece is a project, and scrolling plays the moves.

[![The portfolio home page: my name in large cream letters over a lamp-lit chessboard, with a pale marble knight in the middle](.github/preview.webp)](https://shivanshbansal.is-a.dev)

- **The board** is drawn live with Three.js. Weaker devices and slow connections get pictures of it instead.
- **The demos** are small versions of real projects, such as an email queue and a price-question detector.
- **The story** is told by a pawn. It moves up a square from one date to the next and becomes a queen at the end.
- **The sound** is off until you turn it on, and isn't downloaded before that.

## Run it

Needs Node 22.12 or newer.

```bash
npm install
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm run build` | Builds the site into `dist/` |
| `npm run check` | Type-checks the project |
| `npm run smoke` | Tests the built site in a browser |
| `npm run stills` | Redraws the board pictures for weaker devices |
| `npm run share` | Redraws the picture shown with links to the site |
| `npm run pdf` | Builds the resume PDF |

Built with Astro, Three.js and TypeScript. The titles are set in Nyght Serif and the text in Hanken Grotesk. The chess set is [by Riley Queen](https://polyhaven.com/a/chess_set), from Poly Haven.
