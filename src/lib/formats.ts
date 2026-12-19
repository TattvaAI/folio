// Active formats in the Shorts Factory, copied from its STATE.json on 19 Dec 2026.
// mean and sd describe the score each format has earned so far; pBest is the
// system's own estimate from 4,000 draws.
export const formats = [
  { id: 'myth-vs-lab', name: 'Myth versus lab', mean: 0.504, sd: 0.507, pBest: 0.372 },
  { id: 'under-the-hood', name: 'Under the hood', mean: 0, sd: 1, pBest: 0.244 },
  { id: 'psych-drama', name: 'Psychology drama', mean: 0.325, sd: 0.467, pBest: 0.221 },
  { id: 'flash-fact', name: 'Flash fact', mean: -0.186, sd: 0.729, pBest: 0.106 },
  { id: 'body-3d', name: 'Your body in 3D', mean: 0.055, sd: 0.318, pBest: 0.057 },
] as const;

/** Scores are drawn on an axis from -MAX to +MAX. */
export const MAX = 2.6;

/** Position of a score along the axis, 0 to 100. */
export const toPercent = (score: number) =>
  ((Math.max(-MAX, Math.min(MAX, score)) + MAX) / (2 * MAX)) * 100;

/** One draw from a normal distribution (Box-Muller). */
export function draw(mean: number, sd: number, random = Math.random): number {
  const u = 1 - random();
  return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
}

/** SVG path of the bell curve in a 100 x 30 box. All curves share one height scale. */
export function curve(mean: number, sd: number): string {
  const tallest = 1 / Math.min(...formats.map((f) => f.sd));
  const points = Array.from({ length: 81 }, (_, i) => {
    const x = -MAX + (i / 80) * 2 * MAX;
    const y = Math.exp(-((x - mean) ** 2) / (2 * sd ** 2)) / sd / tallest;
    return `${((i / 80) * 100).toFixed(2)} ${(30 - y * 28).toFixed(2)}`;
  });
  return `M0 30 L${points.join(' L')} L100 30 Z`;
}
