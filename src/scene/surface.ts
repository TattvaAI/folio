// Wood grain and contact shadows, drawn once on a 2D canvas.
import { CanvasTexture, SRGBColorSpace, type Texture } from 'three';

function painter(width: number, height: number, paint: (g: CanvasRenderingContext2D, random: () => number) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  let seed = 7; // the same board on every visit
  paint(canvas.getContext('2d')!, () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  });
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function grain(g: CanvasRenderingContext2D, random: () => number, w: number, h: number, lines: number, strength: number) {
  for (let i = 0; i < lines; i++) {
    const y = random() * h;
    const sway = (random() - 0.5) * h * 0.09;
    g.strokeStyle = `rgba(${random() > 0.35 ? '10,6,2' : '255,240,210'},${random() * strength})`;
    g.lineWidth = 0.5 + random() * h * 0.012;
    g.beginPath();
    g.moveTo(0, y);
    g.bezierCurveTo(w * 0.3, y + sway, w * 0.65, y - sway, w, y + sway * 0.4);
    g.stroke();
  }
}

/** All 64 squares, each cut from its own piece of wood. */
export function boardTexture(size: number, anisotropy: number): Texture {
  const texture = painter(size, size, (g, random) => {
    const s = size / 8;
    for (let i = 0; i < 64; i++) {
      const f = i % 8;
      const row = Math.floor(i / 8);
      const isLight = (f + row) % 2 === 0; // row 0 is rank 8
      const shade = (random() - 0.5) * 7;
      g.save();
      g.beginPath();
      g.rect(f * s, row * s, s, s);
      g.clip();
      g.translate((f + 0.5) * s, (row + 0.5) * s);
      g.rotate((random() > 0.5 ? 0 : Math.PI) + (random() - 0.5) * 0.12);
      g.translate(-0.6 * s, -0.6 * s);
      g.fillStyle = isLight ? `hsl(44 42% ${77 + shade * 0.7}%)` : `hsl(152 50% ${20 + shade * 0.5}%)`;
      g.fillRect(0, 0, s * 1.2, s * 1.2);
      grain(g, random, s * 1.2, s * 1.2, 70, isLight ? 0.1 : 0.2);
      g.restore();
      g.strokeStyle = 'rgba(8,20,13,.55)';
      g.lineWidth = s * 0.008;
      g.strokeRect(f * s, row * s, s, s);
    }
  });
  texture.anisotropy = anisotropy;
  return texture;
}

export const frameTexture = () =>
  painter(1024, 256, (g, random) => {
    g.fillStyle = '#4a2a18';
    g.fillRect(0, 0, 1024, 256);
    grain(g, random, 1024, 256, 160, 0.3);
  });

/** The soft dark patch where a piece meets the board. */
export const contactTexture = () =>
  painter(128, 128, (g) => {
    const fade = g.createRadialGradient(64, 64, 12, 64, 64, 64);
    fade.addColorStop(0, 'rgba(0,0,0,.9)');
    fade.addColorStop(0.55, 'rgba(0,0,0,.42)');
    fade.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = fade;
    g.fillRect(0, 0, 128, 128);
  });
