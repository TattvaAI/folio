// Chess pieces turned on a lathe, like real ones. Heights are in board squares.
import {
  BoxGeometry, BufferGeometry, ExtrudeGeometry, LatheGeometry, Shape, SphereGeometry, Vector2,
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export type Kind = 'king' | 'queen' | 'rook' | 'bishop' | 'knight' | 'pawn';
type Point = [radius: number, height: number];

const BASE: Point[] = [
  [0, 0], [0.4, 0], [0.42, 0.02], [0.425, 0.06], [0.41, 0.11], [0.37, 0.135], [0.355, 0.15],
  [0.37, 0.17], [0.365, 0.2], [0.32, 0.235], [0.28, 0.26],
];

/** The concave sweep from the base up to the collar. */
const stem = (r0: number, y0: number, r1: number, y1: number): Point[] =>
  Array.from({ length: 15 }, (_, i) => {
    const t = (i + 1) / 15;
    return [r1 + (r0 - r1) * (1 - t) ** 2.3, y0 + (y1 - y0) * t];
  });

const ball = (radius: number, y: number, from = -0.9): Point[] =>
  Array.from({ length: 17 }, (_, i) => {
    const a = from + (i / 16) * (Math.PI / 2 - from);
    return [Math.max(0, Math.cos(a) * radius), y + Math.sin(a) * radius];
  });

const collar = (y: number, r: number): Point[] => [
  [r - 0.07, y], [r, y + 0.015], [r + 0.012, y + 0.04], [r, y + 0.065], [r - 0.08, y + 0.085],
];

const turn = (...parts: Point[][]) =>
  new LatheGeometry(parts.flat().map(([r, y]) => new Vector2(r, y)), 72);

const merge = (parts: BufferGeometry[]) =>
  mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g).deleteAttribute('uv')));

/** Blend the facets of an extruded shape so it looks carved, not cut. */
function soften(g: BufferGeometry) {
  const welded = mergeVertices(g.deleteAttribute('uv').deleteAttribute('normal'), 1e-4);
  welded.computeVertexNormals();
  return welded;
}

function ring(count: number, radius: number, y: number, size: number) {
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2;
    return new SphereGeometry(size, 16, 12).translate(Math.cos(a) * radius, y, Math.sin(a) * radius);
  });
}

function battlements() {
  return Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2;
    const wall = new Shape();
    wall.absarc(0, 0, 0.31, a, a + 0.72, false);
    wall.absarc(0, 0, 0.205, a + 0.72, a, true);
    return new ExtrudeGeometry(wall, { depth: 0.14, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 10 })
      .rotateX(-Math.PI / 2)
      .translate(0, 1.0, 0);
  });
}

function horse() {
  const s = new Shape();
  s.moveTo(0.25, 0);
  s.bezierCurveTo(0.33, 0.16, 0.3, 0.3, 0.17, 0.46); // chest
  s.bezierCurveTo(0.2, 0.5, 0.26, 0.5, 0.33, 0.47); // throat to jaw
  s.bezierCurveTo(0.38, 0.43, 0.45, 0.43, 0.49, 0.48); // lips
  s.bezierCurveTo(0.54, 0.54, 0.53, 0.62, 0.47, 0.68); // nose
  s.bezierCurveTo(0.38, 0.77, 0.3, 0.86, 0.24, 0.98); // face
  s.lineTo(0.2, 1.14); // ear
  s.bezierCurveTo(0.14, 1.1, 0.1, 1.06, 0.07, 1.01);
  s.bezierCurveTo(-0.14, 0.98, -0.31, 0.82, -0.36, 0.56); // mane
  s.bezierCurveTo(-0.39, 0.34, -0.33, 0.16, -0.27, 0);
  s.closePath();
  const head = soften(
    new ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelSize: 0.075, bevelOffset: -0.02, bevelThickness: 0.15, bevelSegments: 12, curveSegments: 20 }),
  ).translate(0, 0.34, -0.05);
  const eyes = [0.17, -0.17].map((z) => new SphereGeometry(0.03, 14, 10).translate(0.235, 1.12, z));
  return [head, ...eyes];
}

const build: Record<Kind, () => BufferGeometry> = {
  pawn: () => turn(BASE, stem(0.27, 0.27, 0.12, 0.7), collar(0.7, 0.22), ball(0.19, 0.94)),
  rook: () => merge([
    turn(BASE, stem(0.29, 0.27, 0.2, 0.8), [[0.27, 0.82], [0.315, 0.86], [0.318, 0.9], [0.318, 1.0], [0.2, 1.0], [0, 0.98]]),
    ...battlements(),
  ]),
  knight: () => merge([turn(BASE, [[0.3, 0.28], [0.31, 0.31], [0.28, 0.34], [0, 0.34]]), ...horse()]),
  bishop: () => merge([
    turn(BASE, stem(0.27, 0.27, 0.125, 0.98), collar(0.98, 0.23), [[0.13, 1.09], [0.17, 1.14], [0.2, 1.22], [0.205, 1.3], [0.18, 1.41], [0.12, 1.53], [0.05, 1.62], [0.03, 1.64]], ball(0.055, 1.68, -0.7)),
  ]),
  queen: () => merge([
    turn(BASE, stem(0.28, 0.27, 0.135, 1.22), collar(1.22, 0.25), collar(1.31, 0.19), [[0.14, 1.42], [0.17, 1.52], [0.23, 1.66], [0.285, 1.76], [0.27, 1.785], [0.2, 1.76], [0.11, 1.82], [0.05, 1.85]], ball(0.07, 1.9, -0.8)),
    ...ring(10, 0.272, 1.785, 0.036),
  ]),
  king: () => merge([
    turn(BASE, stem(0.29, 0.27, 0.145, 1.34), collar(1.34, 0.26), collar(1.43, 0.2), [[0.15, 1.54], [0.18, 1.64], [0.23, 1.78], [0.265, 1.88], [0.25, 1.92], [0.12, 1.98], [0.05, 2.0], [0, 2.0]]),
    new BoxGeometry(0.075, 0.28, 0.07).translate(0, 2.12, 0),
    new BoxGeometry(0.22, 0.075, 0.07).translate(0, 2.15, 0),
  ]),
};

const cache = new Map<Kind, BufferGeometry>();
export function pieceGeometry(kind: Kind) {
  if (!cache.has(kind)) cache.set(kind, build[kind]());
  return cache.get(kind)!;
}
