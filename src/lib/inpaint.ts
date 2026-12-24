// Fills a masked area from its edges inward, after Telea (2004): the nearest unknown pixel is
// always next, and it takes a weighted average of the known pixels around it.
// OpenCV's INPAINT_TELEA, which TempMaker uses, works the same way.

export interface Box { x: number; y: number; width: number; height: number }

/** Every masked pixel, in the order it should be filled. */
export type Order = Uint32Array;

const KNOWN = 0;
const EDGE = 1;
const UNKNOWN = 2;

/** A text box with a little room around it: TempMaker's margins (4% wide, 6% high), then a rounded 8px. */
export function maskFor(box: Box, width: number, height: number, spread = 8) {
  const mask = new Uint8Array(width * height);
  const [padX, padY] = [box.width * 0.04, box.height * 0.06];
  const [left, right] = [box.x - padX, box.x + box.width + padX];
  const [top, bottom] = [box.y - padY, box.y + box.height + padY];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = Math.max(left - x, 0, x - right);
      const dy = Math.max(top - y, 0, y - bottom);
      if (dx * dx + dy * dy <= spread * spread) mask[y * width + x] = 1;
    }
  }
  return mask;
}

/** Changes `pixels` (RGBA) in place and returns the order the pixels were filled in. */
export function inpaint(pixels: Uint8ClampedArray, mask: Uint8Array, width: number, height: number, radius = 7): Order {
  const state = new Uint8Array(width * height);
  const far = new Float32Array(width * height);
  const heap = queue(far);
  const order: number[] = [];
  const near = [-1, 1, -width, width];
  const inside = (at: number, step: number) => {
    const x = at % width;
    return !((step === -1 && x === 0) || (step === 1 && x === width - 1) || at + step < 0 || at + step >= state.length);
  };

  for (let i = 0; i < state.length; i++) if (mask[i]) [state[i], far[i]] = [UNKNOWN, 1e6];
  for (let i = 0; i < state.length; i++) {
    if (!mask[i] && near.some((step) => inside(i, step) && mask[i + step])) {
      state[i] = EDGE;
      heap.push(i);
    }
  }

  // Arrival time at a pixel, from one horizontal and one vertical neighbour.
  const solve = (at: number, across: number, down: number) => {
    const a = inside(at, across) && state[at + across] !== UNKNOWN ? far[at + across] : Infinity;
    const b = inside(at, down) && state[at + down] !== UNKNOWN ? far[at + down] : Infinity;
    if (Math.abs(a - b) >= 1 || a === Infinity || b === Infinity) return 1 + Math.min(a, b);
    return (a + b + Math.sqrt(2 - (a - b) ** 2)) / 2;
  };
  // Slope of `value` at a pixel, using only the neighbours that are known.
  const slope = (at: number, step: number, value: (i: number) => number) => {
    const ahead = inside(at, step) && state[at + step] !== UNKNOWN;
    const behind = inside(at, -step) && state[at - step] !== UNKNOWN;
    if (ahead && behind) return (value(at + step) - value(at - step)) / 2;
    if (ahead) return value(at + step) - value(at);
    return behind ? value(at) - value(at - step) : 0;
  };

  const fill = (at: number) => {
    const [x, y] = [at % width, Math.floor(at / width)];
    const distance = (i: number) => far[i];
    const [tx, ty] = [slope(at, 1, distance), slope(at, width, distance)];
    const sum = [0, 0, 0];
    let total = 0;
    for (let v = Math.max(0, y - radius); v <= Math.min(height - 1, y + radius); v++) {
      for (let u = Math.max(0, x - radius); u <= Math.min(width - 1, x + radius); u++) {
        const from = v * width + u;
        const [rx, ry] = [x - u, y - v];
        const length = rx * rx + ry * ry;
        if (state[from] === UNKNOWN || !length || length > radius * radius) continue;
        const along = Math.max(Math.abs(rx * tx + ry * ty), 1e-6);
        const weight = along / (length * Math.sqrt(length)) / (1 + Math.abs(far[from] - far[at]));
        for (let c = 0; c < 3; c++) sum[c] += weight * pixels[from * 4 + c];
        total += weight;
      }
    }
    if (total) for (let c = 0; c < 3; c++) pixels[at * 4 + c] = sum[c] / total;
  };

  for (let at = heap.pop(); at !== undefined; at = heap.pop()) {
    if (state[at] === KNOWN) continue;
    state[at] = KNOWN;
    for (const step of near) {
      const next = at + step;
      if (!inside(at, step) || state[next] === KNOWN) continue;
      const time = Math.min(solve(next, -1, -width), solve(next, 1, -width), solve(next, -1, width), solve(next, 1, width));
      if (state[next] === UNKNOWN) {
        far[next] = time;
        fill(next);
        state[next] = EDGE;
        order.push(next);
        heap.push(next);
      } else if (time < far[next]) {
        far[next] = time;
        heap.push(next);
      }
    }
  }
  return Uint32Array.from(order);
}

/** A binary heap of pixels, nearest first. */
function queue(far: Float32Array) {
  const items: number[] = [];
  const keys: number[] = [];
  const swap = (a: number, b: number) => {
    [items[a], items[b]] = [items[b], items[a]];
    [keys[a], keys[b]] = [keys[b], keys[a]];
  };
  return {
    push(item: number) {
      let i = items.push(item) - 1;
      keys.push(far[item]);
      while (i && keys[(i - 1) >> 1] > keys[i]) swap(i, (i = (i - 1) >> 1));
    },
    pop() {
      if (!items.length) return undefined;
      swap(0, items.length - 1);
      const item = items.pop();
      keys.pop();
      for (let i = 0; ; ) {
        let least = i;
        for (const child of [2 * i + 1, 2 * i + 2]) if (child < keys.length && keys[child] < keys[least]) least = child;
        if (least === i) return item;
        swap(i, least);
        i = least;
      }
    },
  };
}
