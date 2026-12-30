import { Group, Mesh, MeshStandardMaterial, type Color, type Material, type Object3D } from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';

// These are art slots, never enemy kinds, factions or save identifiers.
export type Zone06VisualSlot = 'keystone_bulwark' | 'keystone_prism' | 'keystone_centurion';
export interface Zone06Visual {
  /** Detached, per-instance model in metres, feet at y=0 and facing +Z. */
  root: Object3D;
  /** Release owned resources only. GLB buffers and textures may be shared. */
  dispose?: () => void;
}

// Physics applies temporary status colours recursively. Only registered
// parts use an authored palette instead of the body's single reset tint.
const palettes = new WeakMap<Mesh, Map<MeshStandardMaterial, Color>>();
export function tintZone06Mesh(mesh: Mesh, hex?: number) {
  const palette = palettes.get(mesh);
  if (!palette) return false;
  for (const [paint, original] of palette) {
    if (hex === undefined) paint.color.copy(original);
    else paint.color.setHex(hex);
  }
  return true;
}

function ownPaint(model: Zone06Visual) {
  const sources = new Map<Mesh, Material | Material[]>();
  const copies = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  model.root.traverse(mesh => {
    if (!(mesh instanceof Mesh)) return;
    const palette = new Map<MeshStandardMaterial, Color>();
    const copy = (source: Material) => {
      if (!(source instanceof MeshStandardMaterial)) return source;
      let paint = copies.get(source);
      if (!paint) {
        paint = source.clone();
        paint.onBeforeCompile = source.onBeforeCompile;
        paint.customProgramCacheKey = source.customProgramCacheKey;
        copies.set(source, paint);
      }
      palette.set(paint, source.color.clone());
      return paint;
    };
    const source = mesh.material;
    const owned = Array.isArray(source) ? source.map(copy) : copy(source);
    if (!palette.size) return;
    sources.set(mesh, source);
    mesh.material = owned;
    palettes.set(mesh, palette);
  });
  return { root: model.root, dispose() {
    for (const [mesh, source] of sources) {
      mesh.material = source;
      palettes.delete(mesh);
    }
    for (const paint of copies.values()) paint.dispose();
    sources.clear();
    copies.clear();
    model.dispose?.();
  }};
}

/** One registry per sandbox, surviving Rapier resets without global listeners.
 * Register a loaded model before or after its host is built. The returned
 * function restores the current placeholder, including a late-loaded rig. */
export class Zone06EnemyVisualRegistry {
  private static readonly worlds = new WeakMap<PhysicsWorld, Zone06EnemyVisualRegistry>();
  static forWorld(world: PhysicsWorld) {
    let registry = this.worlds.get(world);
    if (!registry) this.worlds.set(world, registry = new Zone06EnemyVisualRegistry());
    return registry;
  }

  private readonly models = new Map<Zone06VisualSlot, Zone06Visual>();
  private readonly mounts = new Map<Zone06VisualSlot, (root?: Object3D) => void>();

  register(slot: Zone06VisualSlot, model: Zone06Visual) {
    if (model.root.parent || [...this.models.values()].some(v => v.root === model.root))
      throw new Error('Zone 06 requires a separate, detached visual per slot');
    const previous = this.models.get(slot);
    const instance = ownPaint(model);
    this.models.set(slot, instance);
    this.mounts.get(slot)?.(model.root);
    previous?.dispose?.();
    return () => {
      if (this.models.get(slot) !== instance) return;
      this.models.delete(slot);
      this.mounts.get(slot)?.();
      instance.dispose();
    };
  }

  /** The original rig may continue animating off-scene. Keep its combat cue
   * on the physical mount independently of the replaceable geometry. */
  mount(slot: Zone06VisualSlot, fallback: Group, cue: Object3D) {
    const host = new Group().add(fallback);
    const socket = new Group();
    if (slot === 'keystone_prism') {
      // The turret's static box is centred 1.1 m above ground and faces +X.
      socket.position.y = -1.1;
      socket.rotation.y = Math.PI / 2;
    }
    const swap = (root?: Object3D) => {
      socket.clear();
      if (root) {
        host.remove(fallback);
        host.add(socket.add(root), cue);
      } else {
        host.remove(socket);
        host.add(fallback.add(cue));
      }
    };
    this.mounts.get(slot)?.();
    this.mounts.set(slot, swap);
    const model = this.models.get(slot);
    if (model) swap(model.root);
    return host;
  }

  dispose() {
    for (const [slot, model] of this.models) {
      this.mounts.get(slot)?.();
      model.dispose?.();
    }
    this.models.clear();
    this.mounts.clear();
  }
}
