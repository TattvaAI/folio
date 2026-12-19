// The chessboard behind the page. Each light piece is a project. Scrolling plays the
// game: the piece crosses the board and captures as the page moves under your finger.
import {
  ACESFilmicToneMapping, BoxGeometry, DirectionalLight, Fog, Mesh, MeshBasicMaterial, MeshPhysicalMaterial,
  MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Raycaster, Scene,
  ShadowMaterial, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { pieceGeometry } from './pieces';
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

const TOP = 0.03; // surface of the squares
const TABLE = -0.44;
const SIZE = 0.92;
const world = ([f, r]: Square) => new Vector3(f - 3.5, TOP, 3.5 - r);
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp = (t: number) => Math.max(0, Math.min(1, t));

export type BoardHandlers = { onHover(index: number): void; onPick(index: number): void; onStruggle(): void };

export type Board = ReturnType<typeof createBoard>;

export function createBoard(canvas: HTMLCanvasElement, handlers: BoardHandlers) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const small = Math.min(screen.width, screen.height) < 900;
  const lean = (navigator as { deviceMemory?: number }).deviceMemory! <= 4;
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  const fog = (scene.fog = new Fog('#000'));
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  const camera = new PerspectiveCamera(30, 1, 0.1, 80);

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
  const boxwood = new MeshPhysicalMaterial({ color: '#dcb673', roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.3 });
  const ebony = new MeshPhysicalMaterial({ color: '#17110e', roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.24 });
  const patch = new PlaneGeometry(1.2, 1.2).rotateX(-Math.PI / 2);
  const patchMap = contactTexture();
  function place(kind: Kind, square: Square, material: MeshPhysicalMaterial, turn = 0) {
    const mesh = new Mesh(pieceGeometry(kind), material);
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
  const everyone = [...actors.flatMap((a) => [a.piece, a.taken]), blackKing];

  // Where the camera looks, from where, and how far the picture is shifted on screen
  // to leave room for the text.
  type View = { x: number; y: number; z: number; azimuth: number; polar: number; distance: number; shiftX: number; shiftY: number };
  const END = MOVES.length + 2;
  let width = 1;
  let height = 1;
  let drag = 0;
  let turned = 0; // drag, eased
  /** 0 is the opening, 1 to 6 the moves, then the view from above, then black's side. */
  function viewAt(stage: number): View {
    const tall = width < 900;
    if (stage === 0) {
      return tall
        ? { x: 0, y: 0.2, z: 0.2, azimuth: 0.45 + turned, polar: 1.02, distance: 25, shiftX: 0, shiftY: -0.045 }
        : { x: 0, y: 0.5, z: 0.3, azimuth: 0.5 + turned, polar: 1.14, distance: 17.6, shiftX: 0.23, shiftY: 0 };
    }
    if (stage === END - 1) return { x: 0, y: 0, z: 0, azimuth: 1.3, polar: 0.7, distance: tall ? 24 : 17, shiftX: tall ? 0 : 0.2, shiftY: tall ? -0.1 : 0 };
    if (stage === END) {
      return tall
        ? { x: 0.2, y: 0.9, z: -1.6, azimuth: 2.86, polar: 1.2, distance: 14.5, shiftX: 0, shiftY: -0.16 }
        : { x: 0.2, y: 0.9, z: -1.2, azimuth: 2.74, polar: 1.22, distance: 13, shiftX: 0.24, shiftY: 0.04 };
    }
    const { end, azimuth, raise = 0 } = actors[stage - 1];
    return { x: end.x, y: 0.85, z: end.z, azimuth, polar: 1.21, distance: tall ? 10.4 : 8.6, shiftX: tall ? 0 : 0.24, shiftY: tall ? -0.2 - raise : 0.04 };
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
    dirty = true;
  }

  let dirty = true;
  let visible = true;
  let intro = still ? 99 : 0;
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
    if (at > 0) view.distance += Math.sin(Math.PI * part) * 2.2; // step back to watch the move
    const settle = 1 - clamp(intro / 2.6); // the camera comes down as the pieces are set
    view.azimuth -= settle ** 3 * 0.9;
    view.distance *= 1 + settle ** 3 * 0.35;

    const cleared = smooth(clamp(stage - END + 1)) * 7; // captured pieces leave before the ending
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
      a.taken.mesh.position.x += cleared;
      a.taken.mesh.position.y += Math.sin(Math.PI * out) * 1.6;
    });

    blackKing.mesh.position.y = TOP;
    everyone.forEach(({ mesh, contact }, i) => {
      if (intro < 2.6) {
        const p = clamp((intro - 0.1 - i * 0.07) / 0.6);
        mesh.position.y = Math.max(mesh.position.y, TABLE) + (1 - p) ** 3 * 7;
        mesh.visible = p > 0;
      }
      const floor = Math.abs(mesh.position.x) > 4.6 ? TABLE : TOP;
      contact.position.set(mesh.position.x, floor + 0.006, mesh.position.z);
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
    fog.near = view.distance + 1.5;
    fog.far = view.distance + 15;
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
      boxwood.clearcoat = ebony.clearcoat = 0;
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
  function pieceAt(e: PointerEvent) {
    const box = canvas.getBoundingClientRect();
    at.set(((e.clientX - box.left) / box.width) * 2 - 1, -((e.clientY - box.top) / box.height) * 2 + 1);
    ray.setFromCamera(at, camera);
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
  const opening = intro;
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
  intro = opening;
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
    /** One finished picture of a stage, for scripts/stills.mjs. */
    capture(at: number) {
      target = stage = at;
      intro = 99;
      scene.fog = null; // the pictures are used on both the light and the dark side
      everyone.forEach(({ mesh }) => (mesh.visible = true));
      update(0);
      render();
      return canvas.toDataURL('image/webp', 0.72);
    },
  };
}
