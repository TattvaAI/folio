export const clamp = (t: number, a = 0, b = 1) => Math.max(a, Math.min(b, t));
export const smooth = (t: number) => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); };
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const span = (t: number, a: number, b: number) => smooth((t - a) / (b - a));
