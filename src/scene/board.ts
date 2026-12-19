// The chessboard behind the page. Each ivory piece is a project. When its section
// is reached, the camera goes to it and it captures a black piece.
import {
  ACESFilmicToneMapping, BoxGeometry, Color, DirectionalLight, InstancedMesh, Matrix4, Mesh, MeshPhysicalMaterial,
  MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Raycaster, Scene,
  ShadowMaterial, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { pieceGeometry, type Kind } from './pieces';

type Square = [file: number, rank: number]; // a1 is [0, 0]
type Move = { kind: Kind; from: Square; to: Square; takes: Kind; azimuth: number; turn?: [from: number, to: number] };

// Every capture is legal for its piece. Each azimuth is a clear line of sight to the
// square it lands on; turn keeps the knight in profile.
const MOVES: Move[] = [
  { kind: 'king', from: [4, 1], to: [3, 2], takes: 'pawn', azimuth: 0.35 }, // Kxd3
  { kind: 'queen', from: [3, 0], to: [7, 4], takes: 'bishop', azimuth: -0.6 }, // Qxh5
  { kind: 'rook', from: [0, 0], to: [0, 5], takes: 'rook', azimuth: -0.3 }, // Rxa6
  { kind: 'bishop', from: [2, 0], to: [6, 4], takes: 'knight', azimuth: -0.35 }, // Bxg5
  { kind: 'knight', from: [6, 0], to: [7, 2], takes: 'pawn', azimuth: -0.75, turn: [0.9, 2.05] }, // Nxh3
  { kind: 'pawn', from: [1, 3], to: [2, 4], takes: 'queen', azimuth: -0.5 }, // bxc5
];

const TOP = 0.03; // surface of the squares
const TABLE = -0.44;
const SIZE = 0.92;
const world = ([f, r]: Square) => new Vector3(f - 3.5, TOP, 3.5 - r);
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp = (t: number) => Math.max(0, Math.min(1, t));

export type BoardHandlers = { onHover(index: number): void; onPick(index: number): void };

export function createBoard(canvas: HTMLCanvasElement, handlers: BoardHandlers) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  const camera = new PerspectiveCamera(30, 1, 0.1, 80);

  const key = new DirectionalLight('#fff3dc', 2.6);
  key.position.set(-5, 9, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 24 });
  key.shadow.normalBias = 0.025;
  key.shadow.radius = 6;
  scene.add(key);

  // Board
  const squares = new InstancedMesh(new BoxGeometry(0.988, 0.06, 0.988), new MeshStandardMaterial({ roughness: 0.55 }), 64);
  const light = new Color('#e2d6ae');
  const dark = new Color('#1d5a3d');
  for (let i = 0; i < 64; i++) {
    const f = i % 8;
    const r = Math.floor(i / 8);
    squares.setMatrixAt(i, new Matrix4().makeTranslation(f - 3.5, 0, 3.5 - r));
    squares.setColorAt(i, (f + r) % 2 ? light : dark);
  }
  squares.receiveShadow = true;
  const frame = new Mesh(
    new RoundedBoxGeometry(8.9, 0.42, 8.9, 5, 0.09),
    new MeshPhysicalMaterial({ color: '#4b2c1a', roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
  );
  frame.position.y = -0.23;
  frame.castShadow = frame.receiveShadow = true;
  const table = new Mesh(new PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new ShadowMaterial({ opacity: 0.2 }));
  table.position.y = TABLE;
  table.receiveShadow = true;
  scene.add(squares, frame, table);

  // Pieces
  const boxwood = new MeshPhysicalMaterial({ color: '#e0bd7c', roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25 });
  const ebony = new MeshPhysicalMaterial({ color: '#15110f', roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.18 });
  function place(kind: Kind, square: Square, material: MeshPhysicalMaterial, turn = 0) {
    const mesh = new Mesh(pieceGeometry(kind), material);
    mesh.scale.setScalar(SIZE);
    mesh.position.copy(world(square));
    mesh.rotation.y = turn;
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }
  const actors = MOVES.map((m, i) => ({
    ...m,
    start: world(m.from),
    end: world(m.to),
    tray: new Vector3(5.35, TABLE, -2.5 + i),
    mesh: place(m.kind, m.from, boxwood, m.turn?.[0] ?? 0.3),
    taken: place(m.takes, m.to, ebony, m.takes === 'knight' ? 3.6 : 0),
    t: 0,
    lift: 0,
  }));
  const blackKing = place('king', [4, 7], ebony, 0.2);
  const everyone = [...actors.flatMap((a) => [a.mesh, a.taken]), blackKing];

  // View: what the camera looks at, where from, and how far the picture is shifted
  // on screen to leave room for the text.
  type View = { x: number; y: number; z: number; azimuth: number; polar: number; distance: number; shiftX: number; shiftY: number };
  let width = 1;
  let height = 1;
  let active = -1;
  let hover = -1;
  let drag = 0;
  const pointer = new Vector2();
  function goal(): View {
    const tall = width < 900;
    if (active < 0) {
      return tall
        ? { x: 0, y: 0.2, z: 0.2, azimuth: 0.45 + drag, polar: 1.0, distance: 25, shiftX: 0, shiftY: -0.03 }
        : { x: 0, y: 0.5, z: 0.3, azimuth: 0.5 + drag, polar: 1.14, distance: 17.6, shiftX: 0.23, shiftY: 0 };
    }
    const { end, azimuth } = actors[active];
    return { x: end.x, y: 0.75, z: end.z, azimuth, polar: 1.2, distance: tall ? 11 : 8.6, shiftX: tall ? 0 : 0.24, shiftY: tall ? -0.2 : 0.04 };
  }
  let view = goal();

  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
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
    if (intro < 2.4) {
      intro += dt;
      change = 1;
    }
    const g = goal();
    (Object.keys(g) as (keyof View)[]).forEach((k) => (view[k] = ease(view[k], g[k], 3.2)));

    actors.forEach((a, i) => {
      const to = i <= active ? 1 : 0;
      const next = still ? to : a.t + Math.sign(to - a.t) * Math.min(Math.abs(to - a.t), dt * 1.15);
      change += Math.abs(next - a.t);
      a.t = next;
      a.lift = ease(a.lift, i === hover && active < 0 ? 1 : 0, 12);
      const e = smooth(a.t);
      a.mesh.position.lerpVectors(a.start, a.end, e);
      if (a.turn) a.mesh.rotation.y = a.turn[0] + (a.turn[1] - a.turn[0]) * e;
      a.mesh.position.y = TOP + Math.sin(Math.PI * e) * (a.kind === 'knight' ? 1.5 : 0.35) + a.lift * 0.45;
      // The captured piece leaves as the attacker arrives, and stands beside the board.
      const out = smooth(clamp((a.t - 0.45) / 0.55));
      a.taken.position.lerpVectors(a.end, a.tray, out);
      a.taken.position.y += Math.sin(Math.PI * out) * 1.6;
    });

    // Opening: the pieces are set down one after another.
    if (intro < 2.5) {
      everyone.forEach((m, i) => {
        const p = clamp((intro - 0.1 - i * 0.07) / 0.6);
        m.position.y += (1 - p) ** 3 * 7;
        m.visible = p > 0;
      });
    }
    return change;
  }

  function render() {
    const azimuth = view.azimuth + (still ? 0 : pointer.x * 0.05);
    const polar = view.polar - (still ? 0 : pointer.y * 0.025);
    camera.position.set(
      view.x + Math.sin(polar) * Math.sin(azimuth) * view.distance,
      view.y + Math.cos(polar) * view.distance,
      view.z + Math.sin(polar) * Math.cos(azimuth) * view.distance,
    );
    camera.lookAt(view.x, view.y, view.z);
    camera.setViewOffset(width, height, -view.shiftX * width, -view.shiftY * height, width, height);
    renderer.render(scene, camera);
  }

  function tick(now: number) {
    requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!visible) return;
    const moving = update(dt) > 1e-4;
    if (!moving && !dirty) return; // nothing moved, so keep the last picture
    dirty = false;
    render();
  }

  // Pointer: hover lifts a piece, click opens it, dragging turns the board.
  const ray = new Raycaster();
  const at = new Vector2();
  const meshes = actors.map((a) => a.mesh);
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
    if (e.pointerType === 'mouse') {
      pointer.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
      if (!still) dirty = true;
    }
    if (down && active < 0) {
      const dx = e.clientX - down.x;
      if (Math.abs(dx) > 5) down.moved = true;
      if (down.moved) drag = down.drag - dx * 0.006;
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    const index = down?.moved ? -1 : pieceAt(e);
    if (index !== hover) handlers.onHover((hover = index));
    canvas.style.cursor = index >= 0 ? 'pointer' : active < 0 ? 'grab' : '';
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
  view = goal();
  requestAnimationFrame(tick);

  return {
    /** -1 is the opening view, 0 to 5 are the moves in order. */
    setActive(index: number) {
      active = index;
      if (index >= 0) drag = 0;
    },
    setHover(index: number) {
      hover = index;
    },
    setDark(isDark: boolean) {
      scene.environmentIntensity = isDark ? 0.4 : 0.5;
      key.intensity = isDark ? 2.1 : 2.6;
      (table.material as ShadowMaterial).opacity = isDark ? 0.45 : 0.2;
      renderer.toneMappingExposure = isDark ? 0.95 : 1;
      dirty = true;
    },
  };
}
