import { windowLight } from './WindowLight';
import { sources as roomLights } from '../sim/roomLight';
import { extensions } from '../sim/upperPlan';
import * as T from 'three';
import type { SoundSynth } from '../../core/SoundSynth';
import type { Furnishing, StudioDesign, StudioHouse } from '../sim/studio';
import { applianceOn, walls, blocked } from '../sim/appliances';
export { applianceOn, applianceAction, toggleAppliance, nearbyAppliance } from '../sim/appliances';

// The existing lamp shade and stove embers are their own backlit batches.
// Keep the shade when switched off and leave the contact shadow untouched.
export function paintAppliance(model: T.Object3D, f: Furnishing) {
  if (f.kind === 'radio' && applianceOn(f)) {
    const pilot = new T.Mesh(
      new T.BoxGeometry(0.085, 0.042, 0.017),
      new T.MeshBasicMaterial({ color: 0x7effd0, toneMapped: false }),
    );
    pilot.name = 'record-pilot';
    pilot.position.set(0.24, 0.548, 0.245);
    model.add(pilot);
  }
  if (applianceOn(f) || (f.kind !== 'lamp' && f.kind !== 'stove')) return;
  for (const obj of model.children) {
    if (obj instanceof T.Mesh && obj.material instanceof T.MeshBasicMaterial && obj.name !== 'contact') {
      if (f.kind === 'lamp') obj.material.color.setHex(0x807b83);
      else obj.visible = false;
    }
  }
}

/** A floor-local irradiance map avoids global light slots, shadow maps, per-frame
 * updates and spill between storeys. All emitters contribute at a bounded resolution. */
export function addRoomLighting(
  room: T.Object3D,
  d: StudioDesign,
  items: Furnishing[],
  level: number,
  props: T.Object3D[] = [],
  dynamic = false,
) {
  const sources = roomLights({ design: d, items }, level);
  if (!dynamic && !d.lighting && !sources.length) return;
  const [front, right, back, left] = extensions(d);
  const depth = d.depth + (level ? 2 * Math.max(front, back) : 0);
  const width = d.width + (level ? 2 * Math.max(left, right) : 0);
  const w = Math.min(384, Math.ceil(width * 12)),
    h = Math.min(384, Math.ceil(depth * 12));
  const data = new Uint8Array(w * h * 4);
  const ambient = d.lighting === 1 ? [68, 37, 12] : d.lighting === 2 ? [11, 26, 64] : [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) {
    data[i] = ambient[0];
    data[i + 1] = ambient[1];
    data[i + 2] = ambient[2];
    data[i + 3] = 255;
  }
  const edges = walls(d, level);
  for (const f of sources) {
    const { r, rgb } = f;
    const x0 = (f.x / width + 0.5) * w,
      z0 = (f.z / depth + 0.5) * h;
    const rx = (r * w) / width,
      rz = (r * h) / depth;
    for (let row = Math.max(0, Math.floor(z0 - rz)); row < Math.min(h, z0 + rz); row++) {
      const z = ((row + 0.5) / h - 0.5) * depth;
      for (let col = Math.max(0, Math.floor(x0 - rx)); col < Math.min(w, x0 + rx); col++) {
        const x = ((col + 0.5) / w - 0.5) * width;
        const dist = ((x - f.x) ** 2 + (z - f.z) ** 2) / (r * r);
        if (dist >= 1 || blocked(edges, f, { x, z })) continue;
        const power = (1 - dist) ** 3;
        const at = (row * w + col) * 4;
        data[at] = Math.min(255, data[at] + power * rgb[0]);
        data[at + 1] = Math.min(255, data[at + 1] + power * rgb[1]);
        data[at + 2] = Math.min(255, data[at + 2] + power * rgb[2]);
      }
    }
  }
  const texture = new T.DataTexture(data, w, h);
  texture.name = 'indoor-irradiance';
  texture.magFilter = texture.minFilter = T.LinearFilter;
  texture.channel = 1;
  texture.needsUpdate = true;
  room.updateWorldMatrix(true, true);
  const inverse = room.matrixWorld.clone().invert();
  let owner: T.Material | undefined;
  const point = new T.Vector3();
  for (const root of [room, ...props]) {
    if (root !== room) root.updateWorldMatrix(true, true);
    root.traverse((mesh) => {
      if (!(mesh instanceof T.Mesh) || !(mesh.material instanceof T.MeshStandardMaterial)) return;
      const geo = mesh.geometry,
        pos = geo.getAttribute('position');
      const local = new T.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld);
      const uv = new Float32Array(2 * pos.count);
      for (let i = 0; i < pos.count; i++) {
        point.fromBufferAttribute(pos, i).applyMatrix4(local);
        uv[2 * i] = point.x / width + 0.5;
        uv[2 * i + 1] = point.z / depth + 0.5;
      }
      geo.setAttribute('uv1', new T.BufferAttribute(uv, 2));
      const mat = mesh.material;
      mat.lightMap = texture;
      mat.lightMapIntensity = 4.8;
      if (d.lighting === 1) mat.color.setRGB(0.96, 0.86, 0.75);
      if (d.lighting === 2) mat.color.setRGB(0.53, 0.68, 0.92);
      owner ??= mat;
    });
  }
  if (owner) owner.addEventListener('dispose', () => texture.dispose());
  else texture.dispose();
  if (owner && dynamic) return windowLight(room, d, items, level, width, depth, texture, sources);
}

// One musical phrase per listener. Use the game clock rather than intervals:
// no background loops, no accumulated backlog, no voices scheduled on exit.
export class HomeRecord {
  private home?: StudioHouse;
  private level = 0;
  private step = 0;
  private remaining = 0;
  update(
    home: StudioHouse | undefined,
    level: number,
    dt: number,
    sound: Pick<SoundSynth, 'playRecordNote'>,
  ) {
    if (!home?.items.some((f) => f.level === level && f.kind === 'radio' && applianceOn(f))) {
      this.home = undefined;
      return;
    }
    if (home !== this.home || this.level !== level) {
      this.home = home;
      this.level = level;
      this.step = this.remaining = 0;
    }
    this.remaining -= dt;
    if (this.remaining > 0) return;
    const note = melody[this.step];
    if (note !== null) sound.playRecordNote(220 * 2 ** (note / 12));
    this.remaining = 0.32;
    this.step = (this.step + 1) % melody.length;
  }
}
// Two bars of rising fifths, then a descending answer.
const melody = [
  5,
  12,
  17,
  null,
  14,
  12,
  9,
  null,
  2,
  9,
  14,
  17,
  12,
  null,
  9,
  null,
  0,
  7,
  12,
  14,
  16,
  null,
  12,
  7,
  -2,
  5,
  10,
  14,
  12,
  null,
  5,
  null,
];
