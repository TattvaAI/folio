/** Night match: one lamp over a marble board, and a camera that walks from move to move. */
import * as T from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { loadSet, studio, type Kind, type Side } from './set';
import { clamp, mix, smooth, span } from './ease';

export type Noise = 'place' | 'strike' | 'fall';

export async function createNight(canvas: HTMLCanvasElement, onStruggle: () => void, onNoise: (noise: Noise) => void = () => {}) {
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
const scene = new T.Scene();
scene.background = new T.Color('#0d0806').convertSRGBToLinear().multiplyScalar(0.5);
scene.fog = new T.Fog('#0b0605', 9, 24);
const camera = new T.PerspectiveCamera(28, 1, 0.1, 60);

const [set, env] = await Promise.all([loadSet(), studio(renderer)]);
scene.environment = env;
scene.environmentIntensity = 0.17;
const white = set.material('white'), black = set.material('black');
white.envMapIntensity = 1; black.envMapIntensity = 2.6; black.roughness = 0.75;
scene.add(set.board);

// One lamp over the board, and a cold edge from behind so the black stone reads.
const lamp = new T.SpotLight('#ffcf96', 900, 30, 0.42, 0.75, 2);
lamp.position.set(2.5, 11, -3.5);
lamp.castShadow = true;
lamp.shadow.mapSize.set(2048, 2048); lamp.shadow.bias = -0.0002; lamp.shadow.normalBias = 0.02; lamp.shadow.radius = 5;
lamp.shadow.camera.near = 4; lamp.shadow.camera.far = 20;
const rim = new T.DirectionalLight('#8fb0ff', 1.1); rim.position.set(-6, 3.5, -8);
const kick = new T.DirectionalLight('#ff7a3c', 0.5); kick.position.set(9, 1.6, -2);
scene.add(lamp, lamp.target, rim, kick);

const table = new T.Mesh(new T.CircleGeometry(30, 64), new T.MeshStandardMaterial({ color: '#1c0d08', roughness: 0.55 }));
table.rotation.x = -Math.PI / 2; table.position.y = -0.31; table.receiveShadow = true;
scene.add(table);

// The polish: the board gives back a soft picture of the pieces, stronger at a low angle.
const polish = new Reflector(new T.PlaneGeometry(8.05, 8.05), {
  textureWidth: 1024, textureHeight: 640, clipBias: 0.002, multisample: 0,
  shader: {
    name: 'Polish', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
    vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW;
      void main(){ vUv = textureMatrix * vec4(position,1.); vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform sampler2D tDiffuse; varying vec4 vUv; varying vec3 vW;
      void main(){ vec2 uv = vUv.xy/vUv.w; vec3 c = vec3(0.); float n = 0.;
        for(int x=-2;x<=2;x++) for(int y=-2;y<=2;y++){ c += texture2D(tDiffuse, uv + vec2(float(x),float(y))*.0016).rgb; n += 1.; }
        float f = pow(1. - max(dot(normalize(cameraPosition - vW), vec3(0.,1.,0.)),0.), 3.);
        gl_FragColor = vec4(c/n * mix(.05,.75,f), 1.); }`,
  },
});
const pm = polish.material as T.ShaderMaterial;
pm.transparent = true; pm.blending = T.AdditiveBlending; pm.depthWrite = false;
polish.rotation.x = -Math.PI / 2; polish.position.y = 0.004;
scene.add(polish);

// Light in the air.
const beam = new T.Mesh(new T.CylinderGeometry(0.25, 4.6, 12, 64, 1, true), new T.ShaderMaterial({
  transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
  vertexShader: `varying vec3 n; varying vec3 v; varying float h; void main(){ vec4 p = modelViewMatrix*vec4(position,1.); n = normalize(normalMatrix*normal); v = normalize(-p.xyz); h = uv.y; gl_Position = projectionMatrix*p; }`,
  fragmentShader: `varying vec3 n; varying vec3 v; varying float h; void main(){ float e = pow(abs(dot(n,v)), 2.5); gl_FragColor = vec4(vec3(1.,.66,.36)*e*h*h*.075, 1.); }`,
}));
scene.add(beam);
const dustAt = new Float32Array(260 * 3).map((_, i) => (i % 3 === 1 ? Math.random() * 5 : (Math.random() - 0.5) * 9));
const dust = new T.Points(new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(dustAt, 3)),
  new T.PointsMaterial({ color: '#ffc890', size: 0.018, transparent: true, opacity: 0.5, blending: T.AdditiveBlending, depthWrite: false }));
scene.add(dust);

// Dust knocked off the board by a hit. Each grain flies out from the blow and settles.
const GRAINS = 120, PUFF = 1.5;
const grains = Array.from({ length: GRAINS }, () => {
  const a = Math.random() * Math.PI * 2, out = 0.25 + Math.random() * 0.75;
  return [Math.cos(a) * out, 0.15 + Math.random() ** 2 * 0.75, Math.sin(a) * out];
});
const puffAt = new T.BufferAttribute(new Float32Array(GRAINS * 3), 3);
const puffLook = new T.PointsMaterial({ color: '#ffd6a6', size: 0.034, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false });
const puff = new T.Points(new T.BufferGeometry().setAttribute('position', puffAt), puffLook);
puff.frustumCulled = false; puff.visible = false;
scene.add(puff);
let puffAge = PUFF, puffSize = 1, joltAge = 1, jolt = 0;
function blow(where: T.Vector3, size: number) {
  puff.position.copy(where); puffAge = 0; puffSize = size; joltAge = 0; jolt = size;
}

const at = (f: number, r: number) => new T.Vector3(f - 3.5, 0, 3.5 - r);
const put = (kind: Kind, side: Side, f: number, r: number, turn = 0) => {
  const p = set.piece(kind, side); p.position.copy(at(f, r)); p.rotation.y = (side === 'black' ? Math.PI : 0) + turn; scene.add(p); return p;
};
const move = (kind: Kind, from: [number, number], victim: Kind, to: [number, number], hop = 0.16, turn = 0) => ({
  piece: put(kind, 'white', ...from, turn), taken: put(victim, 'black', ...to), from: at(...from), to: at(...to), hop, lift: 0,
  blow: 0, landed: false, // for a heavy capture, seconds since it let go; for the rest, whether it has touched down
});
// Six moves, in the order of the six projects.
const moves = [
  move('king', [4, 1], 'pawn', [3, 2]),
  move('queen', [3, 0], 'bishop', [7, 4]),
  move('rook', [0, 0], 'rook', [0, 5]),
  move('bishop', [2, 0], 'knight', [6, 4]),
  move('knight', [6, 0], 'pawn', [7, 2], 0.9, -0.75),
  move('pawn', [1, 3], 'queen', [2, 4]),
];
// Captures that play the blow in real time instead of following the scroll.
const HEAVY = new Set([0]);
const HANG = 0.62; // how high it is held
// Seconds from letting go: it hangs, touches the other piece, lands, the other piece hits the board, and is at rest.
// The gaps match the recordings: two knocks in the strike, and one bounce in the fall.
const HOLD = 0.16, TOUCH = 0.31, LAND = 0.42, DOWN = 0.8, OVER = 1.05;
const APART = 0.52; // two pieces side by side can't be closer than this
/** How far over the taken piece is, `t` seconds after it was struck: slow to tip, fast to fall, one small bounce. */
function toppled(t: number) {
  const fall = DOWN - TOUCH;
  if (t < fall) return clamp(t / fall) ** 2.4;
  const b = clamp((t - fall) / (OVER - DOWN));
  return 1 - Math.sin(b * Math.PI) * 0.055 * (1 - b);
}
put('king', 'black', 4, 7);
// The story: a pawn walks from b2 to b8 and becomes a queen.
const walker = put('pawn', 'white', 1, 1), crowned = put('queen', 'white', 1, 7);

const STORY = moves.length + 1, END = STORY + 7;
type Shot = { eye: number[]; look: number[]; fov: number; lamp: number[]; focus: number[] };
const shot = (eye: number[], look: number[], fov: number, lamp: number[], focus: number[]): Shot => ({ eye, look, fov, lamp, focus });
const shots: Shot[] = [
  shot([5.7, 1.05, 7.3], [0.45, 0.3, 0.6], 27, [0.6, 0, 0.4], [2.5, 0.7, 3.5]),
  shot([2.95, 0.8, 0.75], [-0.5, 0.79, 1.5], 31, [-0.5, 0, 2.5], [-0.5, 0.7, 1.5]),
  shot([0.2, 1.9, 3.7], [2.75, 0.62, -0.7], 27, [3.5, 0, -0.5], [3.5, 0.7, -0.5]),
  shot([0.5, 0.75, -2.7], [-3.5, 0.6, -1.6], 24, [-3.5, 0, -1.5], [-3.5, 0.7, -1.5]),
  shot([0.9, 1.35, 2.6], [2.55, 0.65, -0.5], 30, [2.5, 0, -0.5], [2.5, 0.7, -0.5]),
  shot([6.4, 1.35, 3.6], [3.2, 0.55, 1.6], 28, [3.5, 0, 1.5], [3.5, 0.6, 1.5]),
  shot([0.9, 1.25, 1.6], [-1.6, 0.45, -0.45], 30, [-1.5, 0, -0.5], [-1.5, 0.5, -0.5]),
  ...Array.from({ length: 7 }, (_, i) => {
    const z = 2.5 - i;
    return shot([-1.0, 1.6, z + 2.9], [-2.3, 0.55, z - 0.1], 29, [-2.5, 0, z], [-2.5, 0.6, z]);
  }),
  // Seen from behind the black king: it is your move.
  shot([0.7, 1.9, -7], [-0.4, 0.55, 0], 34, [0, 0, -2.6], [0.5, 0.9, -3.5]),
];
const curve = (key: 'eye' | 'look' | 'lamp' | 'focus') => new T.CatmullRomCurve3(shots.map((s) => new T.Vector3(...s[key])), false, 'centripetal');
const path = { eye: curve('eye'), look: curve('look'), lamp: curve('lamp'), focus: curve('focus') };

const target = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, target);
composer.addPass(new RenderPass(scene, camera));
const bokeh = new BokehPass(scene, camera, { focus: 6, aperture: 0.0026, maxblur: 0.011 });
composer.addPass(bokeh);
composer.addPass(new OutputPass());

let ratio = Math.min(devicePixelRatio, 1.5);
let width = 0, height = 0, dirty = true;
function resize() {
  width = canvas.clientWidth || innerWidth; height = canvas.clientHeight || innerHeight;
  renderer.setPixelRatio(ratio); renderer.setSize(width, height, false);
  composer.setPixelRatio(ratio); composer.setSize(width, height);
  camera.aspect = width / height; camera.updateProjectionMatrix();
  dirty = true;
}
addEventListener('resize', resize); resize();

const look = new T.Vector3(), focus = new T.Vector3(), axis = new T.Vector3();
let stage = 0, hover = -1, steps = 0, flick = 1;
let px = 0, py = 0, mx = 0, my = 0;
addEventListener('pointermove', (e) => { if (still || e.pointerType !== 'mouse') return; mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; });

/** `settle` puts everything where it ends up, with nothing in flight: for pictures, and for reduced motion. */
function update(time: number, dt: number, settle = still) {
  const i = Math.min(shots.length - 2, Math.floor(stage)), t = stage - i;
  const u = (i + smooth(t)) / (shots.length - 1);
  path.eye.getPoint(u, camera.position); path.look.getPoint(u, look);
  // Between moves the camera lifts, then comes down onto the next piece. In the story it just walks.
  if (i < STORY - 1 || i === END - 1) camera.position.y += Math.sin(smooth(t) * Math.PI) * 1.5;
  px += (mx - px) * Math.min(1, dt * 3); py += (my - py) * Math.min(1, dt * 3);
  camera.position.x += Math.sin(time * 0.16) * 0.12 + px * 0.5;
  camera.position.y += Math.sin(time * 0.21) * 0.04 - py * 0.25;
  const tall = camera.aspect < 0.8;
  camera.fov = mix(shots[i].fov, shots[i + 1].fov, smooth(t)) * (tall ? 1.55 : 1);
  if (tall) camera.setViewOffset(width, height, 0, height * 0.13, width, height);
  else camera.setViewOffset(width, height, -width * mix(0.04, 0.17, clamp(stage)), 0, width, height);
  camera.lookAt(look);
  joltAge += dt;
  if (joltAge < 0.5 && !settle) {
    const shake = Math.exp(-joltAge * 10) * jolt * 0.007;
    camera.rotateX(Math.cos(joltAge * 58) * -shake); camera.rotateZ(Math.sin(joltAge * 47) * shake * 0.8);
  }
  camera.updateMatrixWorld();
  path.lamp.getPoint(u, lamp.target.position);
  const near = clamp(stage);
  lamp.angle = mix(0.42, 0.25, near); flick = Math.min(1, flick + dt * 2.2);
  lamp.intensity = mix(900, 1150, near) * (flick < 0.12 ? 0.15 : flick < 0.22 ? 0.8 : flick < 0.32 ? 0.3 : smooth(flick) * 0.5 + 0.5);
  beam.position.copy(lamp.position).lerp(lamp.target.position, 0.5);
  beam.quaternion.setFromUnitVectors(axis.set(0, 1, 0), focus.copy(lamp.position).sub(lamp.target.position).normalize());
  beam.scale.set(mix(1, 0.62, near), 1, mix(1, 0.62, near));
  path.focus.getPoint(u, focus);
  (bokeh.uniforms as Record<string, T.IUniform>).focus.value = camera.position.distanceTo(focus);
  dust.rotation.y = time * 0.012; dust.position.y = Math.sin(time * 0.1) * 0.2;

  moves.forEach((m, k) => {
    const s = stage - k; // the move plays while its shot arrives
    let go = span(s, 0.3, 0.86), hit = span(s, 0.72, 1), high = Math.sin(go * Math.PI) * m.hop, lean = 0, push = 0;
    const seen = !settle && Math.abs(s - 0.9) < 0.6; // nothing sounds for a move the camera only flies past
    if (HEAVY.has(k)) {
      // Scrolling lifts the piece and holds it over the board. Past that point it lets go by itself,
      // and scrolling back up puts it back.
      const before = m.blow, free = s > (before > 0 ? 0.62 : 0.7);
      m.blow = settle ? (free ? OVER : 0) : clamp(before + (free ? dt : -dt * 1.8), 0, OVER);
      const passed = (t: number) => before < t && m.blow >= t;
      const held = span(s, 0.26, 0.68), drop = clamp((m.blow - HOLD) / (LAND - HOLD)) ** 2;
      go = mix(held * 0.42, 1, drop);
      high = mix(held * HANG, 0, drop);
      lean = held * (1 - drop) * -0.13;
      hit = toppled(Math.max(0, m.blow - TOUCH));
      push = drop && Math.max(0, APART - (1 - go) * m.from.distanceTo(m.to));
      if (seen && passed(TOUCH)) onNoise('strike');
      if (seen && passed(LAND)) blow(m.to, 1);
      if (seen && passed(DOWN)) { blow(m.taken.position, 0.45); onNoise('fall'); }
    } else {
      const landed = go > 0.985;
      if (seen && landed && !m.landed) onNoise('place');
      m.landed = landed;
    }
    m.lift += ((k === hover && s < 0.3 ? 0.2 : 0) - m.lift) * Math.min(1, dt * 10);
    m.piece.position.lerpVectors(m.from, m.to, go);
    m.piece.position.y = high + m.lift;
    const dir = axis.copy(m.to).sub(m.from).normalize();
    m.taken.position.copy(m.to).addScaledVector(dir, Math.max(push, hit * 0.85));
    m.taken.quaternion.setFromAxisAngle(focus.set(dir.z, 0, -dir.x).normalize(), hit * 1.42);
    m.taken.rotateY(Math.PI);
    m.taken.position.y = hit * 0.2;
    if (HEAVY.has(k)) m.piece.quaternion.setFromAxisAngle(focus, lean);
  });

  const walked = clamp(stage - STORY, 0, 6), square = Math.min(5, Math.floor(walked)), step = smooth((walked - square - 0.2) / 0.6);
  walker.position.copy(at(1, 1 + square + step));
  walker.position.y = Math.sin(step * Math.PI) * 0.14;
  const done = square + (step > 0.97 ? 1 : 0);
  if (done > steps && walked > 0 && !settle) onNoise('place');
  steps = walked > 0 ? done : 0;
  const queen = span(walked, 5.75, 6);
  walker.visible = queen < 0.5;
  crowned.visible = queen >= 0.5;
  crowned.position.y = (1 - queen) * 0.5;

  puffAge += dt;
  puff.visible = puffAge < PUFF && !settle;
  if (puff.visible) {
    const t = puffAge, out = (1 - Math.exp(-t * 4.5)) * 0.95 * Math.sqrt(puffSize);
    grains.forEach(([x, y, z], n) => puffAt.setXYZ(n, x * out, Math.max(0.01, y * out - t * t * 0.12), z * out));
    puffAt.needsUpdate = true;
    puffLook.opacity = Math.min(1, 1.1 * puffSize) * (1 - t / PUFF) ** 1.6;
  }
}

// If a device can't keep up, draw less: fewer pixels, then no blur or polish. If even that
// is slow, give up, and the page keeps to still pictures.
let level = 0, running = true, times: number[] = [];
function quit() {
  if (!running) return;
  running = false;
  renderer.dispose(); renderer.forceContextLoss();
  onStruggle();
}
function pace(ms: number) {
  times.push(ms);
  if (times.length < 30) return;
  const typical = times.sort((a, b) => a - b)[15];
  times = [];
  if (typical > 110 || (level === 2 && typical > 50)) return quit();
  if (level === 0 && typical > 24) { level = 1; ratio = 1; resize(); }
  else if (level === 1 && typical > 34) {
    level = 2; bokeh.enabled = false; polish.visible = false; beam.visible = false;
    lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.map?.dispose(); lamp.shadow.map = null;
  }
}
canvas.addEventListener('webglcontextlost', quit); // phones drop the context when memory runs low
document.addEventListener('visibilitychange', () => (times = []));

// Draw twice before showing anything, and time the second: can this device do it at all?
update(0, 0, true);
const gl = renderer.getContext();
let began = 0;
for (let n = 0; n < 2; n++) {
  began = performance.now();
  composer.render();
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
}
if (performance.now() - began > 120) {
  renderer.dispose(); renderer.forceContextLoss();
  throw new Error('too slow');
}

let last = performance.now(), moved = last, frame = 0, was = -1;
function tick(now: number) {
  if (!running) return;
  requestAnimationFrame(tick);
  const ms = now - last, dt = Math.min(0.05, ms / 1000);
  last = now;
  const moving = Math.abs(stage - was) > 1e-4 || puffAge < PUFF || flick < 1 || moves.some((m) => m.blow > 0 && m.blow < OVER);
  if (moving) moved = now;
  was = stage;
  const idle = now - moved > 1200;
  // At rest only the air moves, so half the frames will do (none at all, if motion is unwelcome).
  if (idle && !dirty && (still || frame++ % 2)) return;
  if (!idle && !document.hidden) pace(ms);
  dirty = false;
  update(still ? 0 : now / 1000, dt);
  composer.render();
}
requestAnimationFrame(tick);

return {
  /** How far through the page we are, in stages. The page eases it. */
  setStage(value: number) { stage = value; },
  setHover(index: number) { hover = index; dirty = true; },
  setDark() {},
  /** The lamp blinks as its switch is pressed. */
  blink() { if (!still) flick = 0; dirty = true; },
  /** One finished picture of a stage, for scripts/stills.mjs. */
  capture(n: number) {
    stage = n; mx = my = px = py = 0;
    update(0, 1, true);
    composer.render();
    return canvas.toDataURL('image/webp', 0.76);
  },
};
}
