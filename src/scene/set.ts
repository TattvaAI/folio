/**
 * The scanned chess set (Poly Haven "Chess Set" by Riley Queen, CC0), cut down to one of each
 * piece and packed with meshopt, plus a small studio HDR to light it. Both looks use it.
 */
import {
  BufferAttribute, BufferGeometry, EquirectangularReflectionMapping, Group, Mesh, MeshStandardMaterial,
  PMREMGenerator, type WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type Kind = 'king' | 'queen' | 'rook' | 'bishop' | 'knight' | 'pawn';
export type Side = 'white' | 'black';

/** One square of the scanned board is this many metres, so scaling by it makes a square 1 unit. */
export const SCALE = 1 / 0.0579;

/** The file stores small integers and a node matrix that scales them back. Bake that in. */
function bake(mesh: Mesh): BufferGeometry {
  const out = new BufferGeometry();
  out.setIndex(mesh.geometry.index);
  for (const [name, a] of Object.entries(mesh.geometry.attributes)) {
    const data = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) data[i * a.itemSize + k] = a.getComponent(i, k);
    out.setAttribute(name, new BufferAttribute(data, a.itemSize));
  }
  return out.applyMatrix4(mesh.matrixWorld);
}

export async function loadSet() {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/set/chess.glb');
  gltf.scene.updateMatrixWorld(true);
  const shapes = new Map<string, { geometry: BufferGeometry; material: MeshStandardMaterial }>();
  for (const node of gltf.scene.children) {
    // The bishops come in two parts.
    const parts: Mesh[] = [];
    node.traverse((c) => { if (c instanceof Mesh) parts.push(c); });
    const baked = parts.map(bake);
    shapes.set(node.name, {
      geometry: baked.length === 1 ? baked[0] : mergeGeometries(baked),
      material: parts[0].material as MeshStandardMaterial,
    });
  }
  const find = (name: string) => shapes.get(name)!;
  const material = (side: Side) => find(`piece_king_${side}`).material;
  /** A piece in a holder, one square to the unit, facing the far side of the board. */
  const piece = (kind: Kind, side: Side, mat = material(side)) => {
    const mesh = new Mesh(find(`piece_${kind}_${side}`).geometry, mat);
    mesh.scale.setScalar(SCALE);
    mesh.rotation.y = Math.PI;
    mesh.castShadow = mesh.receiveShadow = true;
    const holder = new Group();
    holder.add(mesh);
    return holder;
  };
  const board = new Mesh(find('board').geometry, find('board').material);
  board.scale.setScalar(SCALE);
  board.position.set(0, -0.0174 * SCALE, 0);
  board.receiveShadow = true;
  /** Geometry alone, already one square to the unit, standing on y = 0 and facing away. */
  const shape = (kind: Kind, side: Side) =>
    find(`piece_${kind}_${side}`).geometry.clone().scale(SCALE, SCALE, SCALE).rotateY(Math.PI);
  return { piece, shape, material, board };
}

export async function studio(renderer: WebGLRenderer) {
  const hdr = await new HDRLoader().loadAsync('/set/studio.hdr');
  hdr.mapping = EquirectangularReflectionMapping;
  const pmrem = new PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(hdr).texture;
  hdr.dispose();
  pmrem.dispose();
  return env;
}
