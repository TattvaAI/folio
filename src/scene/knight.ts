// The knight's head, carved instead of extruded. The profile is inflated into a rounded
// body, details are cut into it, and surface nets turn the result into a mesh.
import { BufferAttribute, BufferGeometry } from 'three';
import { HORSE } from './profiles';

const STEP = 0.0145;
const MIN = [-0.42, -0.03, -0.25];
const CELLS = [66, 83, 35];

const clamp = (t: number) => Math.max(0, Math.min(1, t));
const bump = (x: number, y: number, cx: number, cy: number, r: number) => {
  const t = clamp(1 - Math.hypot(x - cx, y - cy) / r);
  return t * t * (3 - 2 * t);
};

function outline(): [number, number][] {
  const points: [number, number][] = [];
  let [x, y] = HORSE[0];
  for (const c of HORSE.slice(1)) {
    if (c.length === 2) points.push([c[0], c[1]]);
    else
      for (let i = 1; i <= 9; i++) {
        const t = i / 9;
        const u = 1 - t;
        const at = (a: number, b: number, d: number, e: number) => u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * d + t ** 3 * e;
        points.push([at(x, c[0], c[2], c[4]), at(y, c[1], c[3], c[5])]);
      }
    [x, y] = c.slice(-2);
  }
  points.push([HORSE[0][0], HORSE[0][1]]);
  return points;
}

/** How far inside the outline a point is. Negative is outside. */
function depth(points: [number, number][], x: number, y: number) {
  let nearest = Infinity;
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[j];
    const [bx, by] = points[i];
    const t = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1));
    nearest = Math.min(nearest, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)));
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside ? nearest : -nearest;
}

/** Half the thickness of the head at a point of the profile. */
function thickness(x: number, y: number, d: number) {
  const neck = 0.235 - 0.085 * clamp(y / 0.95);
  const muzzle = 1 - 0.36 * clamp((x - 0.24) / 0.26);
  const round = 1 - (1 - clamp(d / 0.2)) ** 2;
  let h = neck * muzzle * Math.sqrt(round);
  h += 0.03 * bump(x, y, 0.17, 0.66, 0.17); // cheek
  h -= 0.028 * bump(x, y, 0.25, 0.79, 0.075); // eye socket
  h -= 0.022 * bump(x, y, 0.45, 0.6, 0.045); // nostril
  const mouth = Math.abs(y - (0.515 + (0.5 - x) * 0.18));
  h -= 0.02 * clamp(1 - mouth / 0.018) * clamp((x - 0.35) / 0.06);
  // The mane: locks cut across the back of the neck.
  const back = clamp((0.02 - x - (y - 0.5) * -0.12) / 0.1) * clamp((y - 0.08) / 0.15);
  const lock = Math.atan2(y - 0.42, 0.42 - x) * 13 + x * 9;
  return h - back * (0.012 + 0.016 * Math.cos(lock));
}

export function horseHead(): BufferGeometry {
  const points = outline();
  const [nx, ny, nz] = CELLS;
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const field = new Float32Array(nx * ny * nz);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const x = MIN[0] + i * STEP;
      const y = MIN[1] + j * STEP;
      const d = depth(points, x, y);
      const h = d > 0 ? thickness(x, y, d) : d;
      for (let k = 0; k < nz; k++) {
        const z = Math.abs(MIN[2] + k * STEP);
        let f = z - h;
        if (y > 0.97) f = Math.max(f, 0.012 + (y - 0.97) * 0.42 - z); // two ears
        field[at(i, j, k)] = f;
      }
    }
  }

  // Surface nets: one vertex in every cell the surface passes through.
  const vertex = new Int32Array(field.length).fill(-1);
  const positions: number[] = [];
  const index: number[] = [];
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let hits = 0;
        const sum = [0, 0, 0];
        for (let a = 0; a < 8; a++)
          for (const bit of [1, 2, 4]) {
            if (a & bit) continue;
            const b = a | bit;
            const fa = field[at(i + (a & 1), j + ((a >> 1) & 1), k + (a >> 2))];
            const fb = field[at(i + (b & 1), j + ((b >> 1) & 1), k + (b >> 2))];
            if (fa < 0 === fb < 0) continue;
            const t = fa / (fa - fb);
            sum[0] += (a & 1) + (bit === 1 ? t : 0);
            sum[1] += ((a >> 1) & 1) + (bit === 2 ? t : 0);
            sum[2] += (a >> 2) + (bit === 4 ? t : 0);
            hits++;
          }
        if (!hits) continue;
        vertex[at(i, j, k)] = positions.length / 3;
        positions.push(...[i, j, k].map((c, n) => MIN[n] + (c + sum[n] / hits) * STEP));
      }
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const here = field[at(i, j, k)] < 0;
        const quad = (a: number, b: number, c: number, d: number, flip: boolean) =>
          flip ? index.push(a, c, b, b, c, d) : index.push(a, b, c, b, d, c);
        if (here !== field[at(i + 1, j, k)] < 0)
          quad(vertex[at(i, j - 1, k - 1)], vertex[at(i, j, k - 1)], vertex[at(i, j - 1, k)], vertex[at(i, j, k)], !here);
        if (here !== field[at(i, j + 1, k)] < 0)
          quad(vertex[at(i - 1, j, k - 1)], vertex[at(i - 1, j, k)], vertex[at(i, j, k - 1)], vertex[at(i, j, k)], !here);
        if (here !== field[at(i, j, k + 1)] < 0)
          quad(vertex[at(i - 1, j - 1, k)], vertex[at(i, j - 1, k)], vertex[at(i - 1, j, k)], vertex[at(i, j, k)], !here);
      }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}
