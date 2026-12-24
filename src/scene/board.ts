// The chessboard behind the page. Each light piece is a project. Scrolling plays the
// game: the piece crosses the board and captures as the page moves under your finger. Then
// a pawn walks the b-file through the story, and at the end the full set comes out to play.
import {
  ACESFilmicToneMapping, BoxGeometry, DirectionalLight, Fog, Mesh, MeshBasicMaterial, MeshPhysicalMaterial,
  MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Raycaster, Scene,
  ShadowMaterial, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { SCALE, loadSet, studio } from './set';
import type { Kind } from './profiles';
import { boardTexture, contactTexture, frameTexture } from './surface';

type Square = [file: number, rank: number]; // a1 is [0, 0]
type Move = { kind: Kind; from: Square; to: Square; takes: Kind; azimuth: number; turn?: [from: number, to: number]; raise?: number };

// Every capture is legal for its piece. Each azimuth is a clear line of sight to the
// square it lands on; turn keeps the knight in profile; raise makes room for a tall caption.
const MOVES: Move[] = [
  { kind: 'king', from: [4, 1], to: [3, 2], takes: 'pawn', azimuth: 0.35 }, // Kxd3
  { kind: 'queen', from: [3, 0], to: [7, 4], takes: 'bishop', azimuth: -0.6 }, // Qxh5
  { kind: 'rook', from: [0, 0], to: [0, 5], takes: 'rook', azimuth: -0.3, raise: 0.05 }, // Rxa6
  { kind: 'bishop', from: [2, 0], to: [6, 4], takes: 'knight', azimuth: -0.35 }, // Bxg5
  { kind: 'knight', from: [6, 0], to: [7, 2], takes: 'pawn', azimuth: -0.75, turn: [0.9, 2.05] }, // Nxh3
  { kind: 'pawn', from: [1, 3], to: [2, 4], takes: 'queen', azimuth: -1.2 }, // bxc5
];

// The story: a pawn goes from b2 to b8, one square for each event. Each azimuth keeps the
// rook on a6 out of the way.
const STORY = MOVES.length + 1;
const MARCH = [-0.45, -0.5, -0.55, -0.6, -0.7, -1.45, -1.9];
const QUEEN = STORY + MARCH.length - 1; // where the pawn promotes
/** The last stage: the full set, seen from black's side. */
export const END = QUEEN + 1;

const TOP = 0.03; // surface of the squares
const TABLE = -0.44;
const SIZE = 0.92;
const world = ([f, r]: Square) => new Vector3(f - 3.5, TOP, 3.5 - r);
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp = (t: number) => Math.max(0, Math.min(1, t));

export type BoardHandlers = {
  onHover(index: number): void;
  onPick(index: number): void;
  onStruggle(): void;
};
/** Part of the stage left free for the board at the end, in pixels. */
export type Room = { x: number; y: number; width: number; height: number };

export type Board = Awaited<ReturnType<typeof createBoard>>;

export async function createBoard(canvas: HTMLCanvasElement, handlers: BoardHandlers) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const small = Math.min(screen.width, screen.height) < 900;
  const lean = (navigator as { deviceMemory?: number }).deviceMemory! <= 4;
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  const fog = (scene.fog = new Fog('#000'));
  const [set, environment] = await Promise.all([loadSet(), studio(renderer)]);
  scene.environment = environment;
  const camera = new PerspectiveCamera(30, 1, 0.5, 90);

  // One warm lamp to the side and a cool light behind, so every edge is drawn by light.
  const key = new DirectionalLight('#ffe9c4', 3);
  key.position.set(-6, 8, 3.5);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(small ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 24 });
  key.shadow.normalBias = 0.03;
  key.shadow.radius = small ? 4 : 6;
  const rim = new DirectionalLight('#d4ecff', 1.5);
  rim.position.set(5, 5, -8);
  scene.add(key, rim);

  // Board: wood squares, a brass inlay and a walnut frame.
  const squares = new Mesh(
    new PlaneGeometry(8, 8).rotateX(-Math.PI / 2),
    new MeshPhysicalMaterial({
      map: boardTexture(lean ? 1024 : small ? 2048 : 3072, Math.min(8, renderer.capabilities.getMaxAnisotropy())),
      roughness: 0.62, specularIntensity: 0.22, // satin, so the back light never bleaches it
    }),
  );
  squares.position.y = TOP;
  squares.receiveShadow = true;
  const inlay = new Mesh(new BoxGeometry(8.1, 0.05, 8.1), new MeshStandardMaterial({ color: '#b8904a', metalness: 1, roughness: 0.34 }));
  const frame = new Mesh(
    new RoundedBoxGeometry(9.1, 0.42, 9.1, 6, 0.12),
    new MeshPhysicalMaterial({ map: frameTexture(), roughness: 0.55, specularIntensity: 0.25 }),
  );
  frame.position.y = -0.23;
  frame.castShadow = frame.receiveShadow = true;
  const table = new Mesh(new PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new ShadowMaterial({ opacity: 0.2 }));
  table.position.y = TABLE;
  table.receiveShadow = true;
  scene.add(squares, inlay, frame, table);

  // Pieces, each with a soft contact shadow under it.
  // The scanned set's own wood, so grain and horse are real.
  const boxwood = set.material('white').clone();
  boxwood.color.set('#f2cf94'); // warmed to boxwood
  const ebony = set.material('black');
  const patch = new PlaneGeometry(1.2, 1.2).rotateX(-Math.PI / 2);
  const patchMap = contactTexture();
  function place(kind: Kind, square: Square, material: MeshStandardMaterial, turn = 0) {
    const mesh = new Mesh(set.shape(kind, material === boxwood ? 'white' : 'black'), material);
    mesh.scale.setScalar(SIZE);
    mesh.position.copy(world(square));
    mesh.rotation.y = turn;
    mesh.castShadow = mesh.receiveShadow = true;
    const contact = new Mesh(patch, new MeshBasicMaterial({ map: patchMap, transparent: true, depthWrite: false }));
    scene.add(mesh, contact);
    return { mesh, contact };
  }
  const actors = MOVES.map((m, i) => ({
    ...m,
    start: world(m.from),
    end: world(m.to),
    tray: new Vector3(5.45, TABLE, -2.5 + i),
    piece: place(m.kind, m.from, boxwood, m.turn?.[0] ?? 0.3),
    taken: place(m.takes, m.to, ebony, m.takes === 'knight' ? 3.6 : 0),
    lift: 0,
  }));
  const blackKing = place('king', [4, 7], ebony, 0.2);
  const walker = place('pawn', [1, 1], boxwood);
  const crowned = place('queen', [1, 7], boxwood);
  const opening = [...actors.flatMap((a) => [a.piece, a.taken]), blackKing];
  const everyone = [...opening, walker, crowned];

  // Where the camera looks, from where, and how far the picture is shifted on screen
  // to leave room for the text.
  type View = { x: number; y: number; z: number; azimuth: number; polar: number; distance: number; shiftX: number; shiftY: number; haze: number };
  let width = 1;
  let height = 1;
  let drag = 0;
  let turned = 0; // drag, eased
  /** 0 is the opening, 1 to 6 the moves, 7 to 13 the story, 14 the game. */
  // Words under the board on a tall phone, beside it everywhere else, a phone held sideways included.
  const isTall = () => width < 900 && height > 480;
  function viewAt(stage: number): View {
    const tall = isTall();
    if (stage === 0) {
      if (tall) {
        // Between the name above and the words below, however short the screen is.
        const top = 100 + Math.min(248, 0.316 * width);
        const bottom = height - 216;
        const distance = Math.max(26.5, (12.8 * height) / Math.max(0.24 * height, bottom - top - 14));
        const shiftY = ((top + bottom) / 2 + 8) / height - 0.5 - 1.5 / distance;
        return { x: 0, y: 0.2, z: 0.2, azimuth: 0.45 + turned, polar: 1.02, distance, shiftX: 0, shiftY, haze: 1.5 };
      }
      // The near corner reaches 0.676 of the window's height left of centre. Step back until it clears
      // the words, which are as wide as `.pitch > p` in index.astro allows.
      const shiftX = 0.255 + 0.07 * Math.min(1, Math.max(0, (1360 - width) / 460));
      const words = 0.045 * width + Math.min(416, 0.33 * width) + 8;
      const back = Math.max(1, (0.676 * height) / ((0.5 + shiftX) * width - words));
      return { x: 0, y: 0.5, z: 0.3, azimuth: 0.5 + turned, polar: 1.14, distance: 17.6 * back, shiftX, shiftY: 0, haze: 1.5 };
    }
    if (stage === END) return ending();
    if (stage >= STORY) {
      const step = stage - STORY;
      const z = 2.5 - step;
      return tall
        ? { x: -1.9, y: 0.5, z, azimuth: MARCH[step], polar: 1.0, distance: 13, shiftX: 0, shiftY: -0.2, haze: 2.5 }
        : { x: -1.6, y: 0.6, z, azimuth: MARCH[step], polar: 1.02, distance: 11.5, shiftX: 0.23, shiftY: 0.03, haze: 2.5 };
    }
    const { end, azimuth, raise = 0 } = actors[stage - 1];
    return { x: end.x, y: 0.85, z: end.z, azimuth, polar: 1.21, distance: tall ? 10.4 : 8.6, shiftX: tall ? 0 : 0.24, shiftY: tall ? -0.2 - raise : 0.04, haze: 1.5 };
  }

  // The last view fits the whole board into the room the page leaves for it.
  const EDGES = [-4.6, 4.6].flatMap((x) => [
    new Vector3(x, 0, -4.6), new Vector3(x, 0, 4.6), new Vector3(x * 0.8, 1.7, 3.5), new Vector3(x * 0.8, 1.2, -3.5),
  ]);
  let room: Room | null = null;
  let fitted: View | null = null;
  function ending(): View {
    if (fitted) return fitted;
    const tall = isTall();
    const box = room ?? { x: width * (tall ? 0.02 : 0.5), y: height * 0.1, width: width * (tall ? 0.96 : 0.48), height: height * 0.8 };
    const azimuth = -Math.PI - (tall ? 0.02 : 0.1);
    const polar = tall ? 0.52 : 0.78;
    const eye = new PerspectiveCamera(camera.fov, width / height, 0.5, 90);
    const point = new Vector3();
    const measure = (distance: number) => {
      eye.position.set(Math.sin(polar) * Math.sin(azimuth), Math.cos(polar), Math.sin(polar) * Math.cos(azimuth)).multiplyScalar(distance);
      eye.lookAt(0, 0, 0);
      eye.updateMatrixWorld();
      let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
      for (const edge of EDGES) {
        point.copy(edge).project(eye);
        left = Math.min(left, point.x);
        right = Math.max(right, point.x);
        top = Math.min(top, -point.y);
        bottom = Math.max(bottom, -point.y);
      }
      const px = (n: number) => (n * width) / 2;
      const py = (n: number) => (n * height) / 2;
      return { width: px(right - left), height: py(bottom - top), x: px((left + right) / 2), y: py((top + bottom) / 2) };
    };
    let [near, far] = [10, 70];
    for (let i = 0; i < 18; i++) {
      const mid = (near + far) / 2;
      const size = measure(mid);
      if (size.width > box.width || size.height > box.height) near = mid;
      else far = mid;
    }
    const size = measure(far);
    return (fitted = {
      x: 0, y: 0, z: 0, azimuth, polar, distance: far, haze: 9,
      shiftX: (box.x + box.width / 2 - width / 2 - size.x) / width,
      shiftY: (box.y + box.height / 2 - height / 2 - size.y) / height,
    });
  }

  let target = 0;
  let stage = 0;
  let hover = -1;
  const pointer = new Vector2();
  const gaze = new Vector2(); // pointer, eased
  const view = viewAt(0);

  let ratio = Math.min(devicePixelRatio, small ? 2 : 1.75);
  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    fitted = null;
    dirty = true;
  }

  let dirty = true;
  let visible = true;
  let intro = still ? 99 : 0;
  let haze = 0; // light air hides more, so it starts further back
  const shown = { x: 0, y: 0, distance: 0 }; // the last view, eased when the room changes
  let last = performance.now();

  function update(dt: number) {
    let change = 0;
    const ease = (now: number, to: number, speed: number) => {
      const next = still ? to : to + (now - to) * Math.exp(-dt * speed);
      change += Math.abs(next - now);
      return next;
    };
    stage = ease(stage, still ? Math.round(target) : target, 9);
    turned = ease(turned, target < 0.5 ? drag : 0, 8);
    gaze.x = ease(gaze.x, pointer.x, 5);
    gaze.y = ease(gaze.y, pointer.y, 5);
    if (intro < 2.6) {
      intro += target > 0.2 ? dt * 3 : dt; // already scrolling: finish setting up
      change = 1;
    }

    const at = Math.min(END - 1, Math.floor(stage));
    const part = clamp(stage - at);
    const from = viewAt(at);
    const to = viewAt(at + 1);
    const mix = smooth(part);
    (Object.keys(from) as (keyof View)[]).forEach((k) => (view[k] = from[k] + (to[k] - from[k]) * mix));
    if (at === END - 1) {
      const last = to as View;
      if (!shown.distance || part < 0.5) Object.assign(shown, { x: last.shiftX, y: last.shiftY, distance: last.distance });
      shown.x = ease(shown.x, last.shiftX, 9);
      shown.y = ease(shown.y, last.shiftY, 9);
      shown.distance = ease(shown.distance, last.distance, 9);
      view.shiftX += (shown.x - last.shiftX) * mix;
      view.shiftY += (shown.y - last.shiftY) * mix;
      view.distance += (shown.distance - last.distance) * mix;
    }
    // Step back to watch a move. The pawn's walk is short enough to follow closely.
    if (at > 0 && at < STORY) view.distance += Math.sin(Math.PI * part) * 2.2;
    const settle = 1 - clamp(intro / 2.6); // the camera comes down as the pieces are set
    view.azimuth -= settle ** 3 * 0.9;
    view.distance *= 1 + settle ** 3 * 0.35;

    actors.forEach((a, i) => {
      const t = clamp((stage - i - 0.22) / 0.62);
      a.lift = ease(a.lift, i === hover && target < 0.5 ? 1 : 0, 12);
      const e = smooth(t);
      const { mesh } = a.piece;
      mesh.position.lerpVectors(a.start, a.end, e);
      if (a.turn) mesh.rotation.y = a.turn[0] + (a.turn[1] - a.turn[0]) * e;
      mesh.position.y = TOP + Math.sin(Math.PI * e) * (a.kind === 'knight' ? 1.5 : 0.3) + a.lift * 0.45;
      // The captured piece leaves as the attacker arrives, and stands beside the board.
      const out = smooth(clamp((t - 0.45) / 0.55));
      a.taken.mesh.position.lerpVectors(a.end, a.tray, out);
      a.taken.mesh.position.y += Math.sin(Math.PI * out) * 1.6;
    });

    blackKing.mesh.position.y = TOP;

    // The pawn drops onto b2, walks to b8 and becomes a queen.
    const arrived = clamp((stage - STORY + 0.75) / 0.6);
    const walked = Math.max(0, Math.min(MARCH.length - 1, stage - STORY));
    const step = Math.floor(walked);
    walker.mesh.position.z = 2.5 - step - smooth(clamp((walked - step - 0.2) / 0.6));
    walker.mesh.position.y = TOP + (1 - arrived) ** 3 * 7;
    const crown = smooth(clamp((stage - QUEEN + 0.22) / 0.22));
    walker.mesh.scale.setScalar(SIZE * (1 - crown) + 1e-4);
    crowned.mesh.scale.setScalar(SIZE * crown + 1e-4);
    crowned.mesh.position.y = TOP;
    crowned.mesh.rotation.y = (1 - crown) * 2.4;

    everyone.forEach(({ mesh, contact }, i) => {
      let there = mesh !== walker.mesh && mesh !== crowned.mesh;
      if (mesh === walker.mesh) there = arrived > 0 && crown < 1;
      if (mesh === crowned.mesh) there = crown > 0;
      if (intro < 2.6 && i < opening.length) {
        const p = clamp((intro - 0.1 - i * 0.07) / 0.6);
        mesh.position.y = Math.max(mesh.position.y, TABLE) + (1 - p) ** 3 * 7;
        there = p > 0;
      }
      const floor = Math.abs(mesh.position.x) > 4.6 ? TABLE : TOP;
      // At the ending the captured pieces lift away, clear of the footer.
      if (actors.some((a) => a.taken.mesh === mesh)) {
        const rise = clamp((clamp(stage - END + 1) - i * 0.009) / 0.42);
        mesh.position.y += rise ** 2 * 16;
        there &&= rise < 1;
      }
      mesh.visible = contact.visible = there;
      contact.position.set(mesh.position.x, floor + 0.006, mesh.position.z);
      contact.scale.setScalar(mesh.scale.x / SIZE);
      contact.material.opacity = 0.75 * (1 - clamp((mesh.position.y - floor) / 0.9));
    });
    return change;
  }

  function render() {
    const azimuth = view.azimuth + gaze.x * 0.05;
    const polar = view.polar - gaze.y * 0.025;
    camera.position.set(
      view.x + Math.sin(polar) * Math.sin(azimuth) * view.distance,
      view.y + Math.cos(polar) * view.distance,
      view.z + Math.sin(polar) * Math.cos(azimuth) * view.distance,
    );
    camera.lookAt(view.x, view.y, view.z);
    camera.setViewOffset(width, height, -view.shiftX * width, -view.shiftY * height, width, height);
    fog.near = view.distance + view.haze + haze;
    fog.far = fog.near + 13.5;
    renderer.render(scene, camera);
  }

  // If a device can't keep up, draw less: fewer pixels, then plainer light. If even that
  // is slow, give up, and the page shows still pictures instead.
  let level = 0;
  let times: number[] = [];
  let wasMoving = false;
  function pace(ms: number) {
    times.push(ms);
    if (times.length < 24 && (times.length < 5 || times.reduce((a, b) => a + b) < 800)) return;
    const rest = times.slice(1).sort((a, b) => a - b); // the first frame also sets everything up
    const typical = rest[Math.floor((rest.length - 1) / 2)];
    times = [];
    if (typical > 110 || (level === 2 && typical > 50)) return quit();
    if (level === 0 && typical > 24) {
      level = 1;
      ratio = Math.min(ratio, 1.4);
      resize();
    } else if (level === 1 && typical > 36) {
      level = 2;
      ratio = 1;
      key.castShadow = false;
      resize();
    }
  }

  let running = true;
  function quit() {
    if (!running) return;
    running = false;
    renderer.dispose();
    renderer.forceContextLoss();
    handlers.onStruggle();
  }
  document.addEventListener('visibilitychange', () => {
    times = []; // time in the background says nothing about speed
    wasMoving = false;
  });
  canvas.addEventListener('webglcontextlost', quit); // phones drop the context when memory runs low

  function tick(now: number) {
    if (!running) return;
    requestAnimationFrame(tick);
    const ms = now - last;
    const dt = Math.min(0.1, ms / 1000);
    last = now;
    if (!visible) return;
    const moving = update(dt) > 1e-4;
    if (moving && wasMoving) pace(ms);
    wasMoving = moving;
    if (!running || (!moving && !dirty)) return; // nothing moved, so keep the last picture
    dirty = false;
    render();
  }

  // Pointer: hover lifts a piece, click opens it, dragging turns the board.
  const ray = new Raycaster();
  const at = new Vector2();
  const meshes = actors.map((a) => a.piece.mesh);
  function aim(e: PointerEvent) {
    const box = canvas.getBoundingClientRect();
    at.set(((e.clientX - box.left) / box.width) * 2 - 1, -((e.clientY - box.top) / box.height) * 2 + 1);
    ray.setFromCamera(at, camera);
  }
  function pieceAt(e: PointerEvent) {
    if (target > STORY - 0.4) return -1;
    aim(e);
    const hit = ray.intersectObjects(meshes, false)[0];
    return hit ? meshes.indexOf(hit.object as (typeof meshes)[number]) : -1;
  }
  let down: { x: number; drag: number; moved: boolean } | null = null;
  canvas.addEventListener('pointerdown', (e) => (down = { x: e.clientX, drag, moved: false }));
  addEventListener('pointerup', () => (down = null));
  addEventListener('pointercancel', () => (down = null));
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' && !still) {
      pointer.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
    }
    if (down && target < 0.5) {
      const dx = e.clientX - down.x;
      if (Math.abs(dx) > 5) down.moved = true;
      if (down.moved) drag = down.drag - dx * 0.006;
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const index = down?.moved ? -1 : pieceAt(e);
    if (index !== hover) handlers.onHover((hover = index));
    canvas.style.cursor = index >= 0 ? 'pointer' : target < 0.5 ? 'grab' : '';
  });
  canvas.addEventListener('pointerleave', () => handlers.onHover((hover = -1)));
  let moved = false;
  canvas.addEventListener('pointerup', () => (moved = down?.moved ?? false));
  canvas.addEventListener('click', (e) => {
    const index = moved ? -1 : pieceAt(e as PointerEvent);
    if (index >= 0) handlers.onPick(index);
  });

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry]) => (visible = entry.isIntersecting)).observe(canvas);
  resize();

  function setDark(isDark: boolean) {
    fog.color.set(getComputedStyle(document.documentElement).getPropertyValue('--ground').trim());
    haze = isDark ? 0 : 1.5;
    scene.environmentIntensity = isDark ? 0.3 : 0.42;
    key.intensity = isDark ? 2.5 : 2.9;
    rim.intensity = isDark ? 1.3 : 0.9;
    (table.material as ShadowMaterial).opacity = isDark ? 0.5 : 0.22;
    renderer.toneMappingExposure = isDark ? 0.95 : 1.02;
    dirty = true;
  }

  // Draw twice before showing anything. The first sets up the shaders; the second, timed
  // to the last pixel, tells whether this device can do it at all.
  const gl = renderer.getContext();
  const settled = intro;
  intro = 99;
  update(0);
  let began = 0;
  for (let i = 0; i < 2; i++) {
    began = performance.now();
    render();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }
  if (performance.now() - began > 90) {
    running = false;
    renderer.dispose();
    renderer.forceContextLoss();
    throw new Error('too slow'); // index.astro looks for this
  }
  intro = settled;
  last = performance.now();
  requestAnimationFrame(tick);

  return {
    /** How far through the page we are, in stages. Fractions are between two of them. */
    setStage(value: number) {
      target = value;
      if (value > 0.5) drag = 0;
    },
    setHover(index: number) {
      hover = index;
    },
    setDark,
    setRoom(value: Room) {
      room = value;
      fitted = null;
      dirty = true;
    },
    /** One finished picture of a stage, for scripts/stills.mjs. */
    capture(at: number) {
      target = stage = at;
      intro = 99;
      scene.fog = null; // the pictures are used on both the light and the dark side
      update(0);
      render();
      return canvas.toDataURL('image/webp', 0.72);
    },
  };
}
