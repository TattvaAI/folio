# Shivansh Bansal's portfolio

**[shivanshbansal.is-a.dev](https://shivanshbansal.is-a.dev)**

A portfolio on a 3D chessboard. Each light piece is a project, and scrolling plays the moves. At the end, you can play a game against the site.

[![The portfolio home page: my name above a green chessboard with light and dark pieces](.github/preview.webp)](https://shivanshbansal.is-a.dev)

- **The board** is drawn with Three.js. Weaker devices get pictures of it instead.
- **The chess engine** is written in TypeScript, uses a negamax search and runs in a web worker.
- **The demos** are small versions of real projects, such as an email queue and a price-question detector.
- **The chess clock** switches between light and dark.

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
| `npm run pdf` | Builds the resume PDF |

Built with Astro, Three.js and TypeScript.
