// Recorded sounds for the board. Loaded only when a visitor asks for sound.
// Every recording is in the public domain (CC0), cut from these pages:
//   place-1        freesound.org/s/646781  chess-piece-bounce, pbimal
//   place-2, -3    freesound.org/s/755250  Chess Pieces Drop, IENBA
//   strike         freesound.org/s/467282  Chess Pieces hitting wooden board, XfiXy8
//   fall           freesound.org/s/849792  Small Chess Set, IENBA
//   lamp           freesound.org/s/631539  Standing lamp switch onoff, greatsoundstube
import type { Noise } from './night';

const files = ['place-1', 'place-2', 'place-3', 'strike', 'fall', 'lamp'] as const;
type File = (typeof files)[number];

/** `ctx` must be made inside the click itself, or Safari keeps it silent. */
export async function createSound(ctx: AudioContext) {
  const clips = {} as Record<File, AudioBuffer>;
  await Promise.all(files.map(async (name) => {
    const reply = await fetch(`/sound/${name}.mp3`);
    if (!reply.ok) throw new Error(`No sound: ${name}`);
    clips[name] = await ctx.decodeAudioData(await reply.arrayBuffer());
  }));
  const out = ctx.createGain();
  out.gain.value = 0;
  out.connect(ctx.destination);

  function play(name: File, volume: number, rate = 1, wait = 0) {
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = clips[name]; source.playbackRate.value = rate; gain.gain.value = volume;
    source.connect(gain).connect(out);
    source.start(ctx.currentTime + wait);
  }
  let on = false, turn = 0;
  const hush = () => (on && !document.hidden ? ctx.resume() : ctx.suspend()).catch(() => {});
  document.addEventListener('visibilitychange', hush);

  return {
    set(value: boolean) {
      on = value;
      out.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, on ? 0.005 : 0.06);
      // A switch and a piece set down, so the press itself shows that sound works.
      if (on) { hush(); play('lamp', 0.9); play('place-1', 0.7, 1, 0.22); }
      else setTimeout(() => on || hush(), 400);
    },
    noise(kind: Noise) {
      if (!on || ctx.state !== 'running') return;
      if (kind === 'strike') play('strike', 0.9);
      else if (kind === 'fall') play('fall', 0.65);
      else {
        turn = (turn + 1) % 3; // no two landings in a row sound the same
        play((['place-1', 'place-2', 'place-3'] as const)[turn], 0.32, 0.9 + Math.random() * 0.12);
      }
    },
  };
}
