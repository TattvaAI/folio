// The outlines of the six pieces, in board squares. The 3D pieces and the icons both
// come from these, so they always match.
export type Kind = 'king' | 'queen' | 'rook' | 'bishop' | 'knight' | 'pawn';
export type Point = [radius: number, height: number];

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

/** Half outlines, turned on the lathe. */
export const PROFILE: Record<Kind, Point[]> = {
  pawn: [...BASE, ...stem(0.27, 0.27, 0.12, 0.7), ...collar(0.7, 0.22), ...ball(0.19, 0.94)],
  rook: [...BASE, ...stem(0.29, 0.27, 0.2, 0.8), [0.27, 0.82], [0.315, 0.86], [0.318, 0.9], [0.318, 1.0], [0.2, 1.0], [0, 0.98]],
  knight: [...BASE, [0.3, 0.28], [0.31, 0.31], [0.295, 0.34], [0.25, 0.37], [0.17, 0.395], [0, 0.41]],
  bishop: [
    ...BASE, ...stem(0.27, 0.27, 0.125, 0.98), ...collar(0.98, 0.23), [0.13, 1.09], [0.17, 1.14], [0.2, 1.22],
    [0.205, 1.3], [0.18, 1.41], [0.12, 1.53], [0.05, 1.62], [0.03, 1.64], ...ball(0.055, 1.68, -0.7),
  ],
  queen: [
    ...BASE, ...stem(0.28, 0.27, 0.135, 1.22), ...collar(1.22, 0.25), ...collar(1.31, 0.19), [0.14, 1.42], [0.17, 1.52],
    [0.23, 1.66], [0.285, 1.76], [0.27, 1.785], [0.2, 1.76], [0.11, 1.82], [0.05, 1.85], ...ball(0.07, 1.9, -0.8),
  ],
  king: [
    ...BASE, ...stem(0.29, 0.27, 0.145, 1.34), ...collar(1.34, 0.26), ...collar(1.43, 0.2), [0.15, 1.54], [0.18, 1.64],
    [0.23, 1.78], [0.265, 1.88], [0.25, 1.92], [0.12, 1.98], [0.05, 2.0], [0, 2.0],
  ],
};

/** The horse's head in profile: a start point, then lines (2 numbers) and curves (6). */
export const HORSE_BASE = 0.34;
export const HORSE: number[][] = [
  [0.25, 0],
  [0.33, 0.16, 0.3, 0.3, 0.17, 0.46], // chest
  [0.2, 0.5, 0.26, 0.5, 0.33, 0.47], // throat to jaw
  [0.38, 0.43, 0.45, 0.43, 0.49, 0.48], // lips
  [0.54, 0.54, 0.53, 0.62, 0.47, 0.68], // nose
  [0.38, 0.77, 0.3, 0.86, 0.24, 0.98], // face
  [0.2, 1.14], // ear
  [0.14, 1.1, 0.1, 1.06, 0.07, 1.01],
  [-0.14, 0.98, -0.31, 0.82, -0.36, 0.56], // mane
  [-0.39, 0.34, -0.33, 0.16, -0.27, 0],
];

const n = (v: number) => +v.toFixed(3);
const box = (x: number, y: number, w: number, h: number) => `M${n(x)} ${n(-y)}h${n(w)}v${n(-h)}h${n(-w)}Z`;
const dot = (x: number, y: number, r: number) => `M${n(x - r)} ${n(-y)}a${r} ${r} 0 1 0 ${n(2 * r)} 0a${r} ${r} 0 1 0 ${n(-2 * r)} 0Z`;

/** The piece as an SVG path, standing on y = 0. */
export function silhouette(kind: Kind): string {
  const half = PROFILE[kind];
  const outline = [...half, ...half.map(([r, y]): Point => [-r, y]).reverse()];
  let d = `M${outline.map(([x, y]) => `${n(x)} ${n(-y)}`).join('L')}Z`;
  if (kind === 'rook') d += [-0.318, -0.09, 0.138].map((x) => box(x, 0.98, 0.18, 0.17)).join('');
  if (kind === 'queen') d += [-0.27, -0.14, 0.14, 0.27].map((x) => dot(x, 1.79, 0.045)).join('');
  if (kind === 'king') d += box(-0.0375, 1.96, 0.075, 0.3) + box(-0.11, 2.11, 0.22, 0.075);
  if (kind === 'knight') {
    const up = (c: number[]) => c.map((v, i) => n(i % 2 ? -(v + HORSE_BASE) : v)).join(' ');
    d += HORSE.map((c, i) => (i ? (c.length === 2 ? 'L' : 'C') : 'M') + up(c)).join('') + 'Z';
  }
  return d;
}
