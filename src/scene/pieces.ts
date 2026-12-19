// Chess pieces turned on a lathe, like real ones. Heights are in board squares.
import {
  BoxGeometry, BufferGeometry, ExtrudeGeometry, LatheGeometry, Shape, SphereGeometry, Vector2,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { horseHead } from './knight';
import { HORSE_BASE, PROFILE, type Kind } from './profiles';

const turn = (kind: Kind) => new LatheGeometry(PROFILE[kind].map(([r, y]) => new Vector2(r, y)), 72);

const merge = (parts: BufferGeometry[]) =>
  mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g).deleteAttribute('uv')));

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
  const eyes = [0.1, -0.1].map((z) => new SphereGeometry(0.034, 16, 12).translate(0.25, HORSE_BASE + 0.79, z));
  return [horseHead().translate(0, HORSE_BASE, 0), ...eyes];
}

const build: Record<Kind, () => BufferGeometry> = {
  pawn: () => turn('pawn'),
  rook: () => merge([turn('rook'), ...battlements()]),
  knight: () => merge([turn('knight'), ...horse()]),
  bishop: () => turn('bishop'),
  queen: () => merge([turn('queen'), ...ring(10, 0.272, 1.785, 0.036)]),
  king: () => merge([
    turn('king'),
    new BoxGeometry(0.075, 0.28, 0.07).translate(0, 2.12, 0),
    new BoxGeometry(0.22, 0.075, 0.07).translate(0, 2.15, 0),
  ]),
};

const cache = new Map<Kind, BufferGeometry>();
export function pieceGeometry(kind: Kind) {
  if (!cache.has(kind)) cache.set(kind, build[kind]());
  return cache.get(kind)!;
}
