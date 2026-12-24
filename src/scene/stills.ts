// Pictures of the board, for devices that can't draw it live. Same controls as the real one.
// Made by `npm run stills`.
import type { Board } from './board';


export function createStills(stage: HTMLElement, isPhone: () => boolean, folder = '/stills', last = 14): Pick<Board, 'setStage' | 'setHover' | 'setDark'> {
  const images = [0, 1].map(() => {
    const image = new Image();
    image.alt = '';
    image.className = 'still';
    stage.prepend(image);
    return image;
  });
  let front = 0;
  let shown = '';
  return {
    setStage(value) {
      const src = `${folder}/${isPhone() ? 'phone' : 'wide'}-${Math.min(last, Math.round(value))}.webp`;
      if (src === shown) return;
      shown = src;
      const next = images[(front = 1 - front)];
      next.src = src;
      next.decode().then(() => {
        if (shown !== src) return; // already scrolled on
        images.forEach((i) => i.classList.toggle('on', i === next));
      }, () => {});
    },
    setHover() {},
    setDark() {},
  };
}
