import * as T from 'three';
import { blocked, walls } from '../sim/appliances';
import { crossesFurniture, footprint, gapSquared } from '../sim/furniturePose';
import type { Point } from '../sim/floorPlan';
import type { StudioDesign, Furnishing } from '../sim/studio';
import type { sources } from '../sim/roomLight';

export const furnitureHeights = {
  rug: 0.035,
  bed: 0.64,
  sofa: 0.91,
  bench: 0.58,
  console: 0.866,
  hutch: 1.82,
  table: 0.55,
  chair: 0.94,
  shelf: 2.1,
  plant: 0.56,
  lamp: 1.5,
  desk: 0.84,
  heater: 1.62, sink: 1.1, shower: 2.1, wc: 0.85,
  stove: 1.35,
  cabinet: 1.08,
  radio: 1.02,
};

export type SkySample = { inspection?: boolean; dir: Point & { y: number }; day: number; rain: number };
export const studySky: SkySample[] = [
  { dir: { x: -54, y: 39, z: -51 }, day: 1, rain: 0 },
  { dir: { x: -38, y: 19, z: -68 }, day: 0.55, rain: 0 },
  { dir: { x: 29, y: 20, z: -72 }, day: 0, rain: 0 },
];

// Wall-local apertures are emitted by the same pass that places the glazing.
// A cutaway for the camera never opens a new path for sunlight.
export function glazing(wall: T.Group, x: number, w: number, blinds: boolean) {
  (wall.userData.glazing ??= []).push({ x, w, blinds });
}
function windows(room: T.Object3D) {
  const panes: { x: number; z: number; nx: number; nz: number; half: number; blinds: boolean }[] = [];
  const glass = new Set<T.MeshBasicMaterial>();
  room.traverse((o) => {
    if (!o.userData.glazing) return;
    const nx = Math.sin(o.rotation.y),
      nz = Math.cos(o.rotation.y);
    for (const { x, w, blinds } of o.userData.glazing)
      panes.push({ x: o.position.x + nz * x, z: o.position.z - nx * x, nx, nz, half: w / 2, blinds });
    for (const child of o.children)
      if (child instanceof T.Mesh && child.material instanceof T.MeshBasicMaterial) glass.add(child.material);
  });
  return { panes, glass };
}
const clamp = (v: number) => Math.min(1, Math.max(0, v));
type Lamps = ReturnType<typeof sources>;

// Static irradiance, daylight, moving silhouettes. The first two layers are reused while walking.
export function windowLight(
  room: T.Object3D,
  d: StudioDesign,
  items: Furnishing[],
  level: number,
  width: number,
  depth: number,
  texture: T.DataTexture,
  lamps: Lamps,
) {
  const { panes, glass } = windows(room);
  const { width: w, height: h } = texture.image;
  const data = texture.image.data as Uint8Array;
  const base = data.slice(),
    lit = data.slice();
  const barriers = walls(d, level);
  const bodies = items
    .filter((f) => f.level === level && f.kind !== 'rug')
    .map((f) => ({ box: footprint(f), height: furnitureHeights[f.kind] }));
  const paints = new Map<T.MeshStandardMaterial, T.Color>();
  const read = (o: T.Object3D) => {
    if (o instanceof T.Mesh && o.material.lightMap === texture)
      paints.set(o.material, o.material.color.clone());
  };
  room.traverse(read);
  const p = { x: 0, z: 0 },
    q = { x: 0, z: 0 };
  const ramp = (n: number) => clamp(n * 9 + 0.5);
  function cast(sky: SkySample, dx: number, dz: number) {
    lit.set(base);
    const daylight = sky.day,
      dusk = 1 - Math.abs(daylight * 2 - 1);
    const tint = new T.Color().setRGB(
      0.48 + 0.52 * daylight,
      0.63 + 0.37 * daylight - 0.16 * dusk,
      0.99 - 0.37 * dusk,
    );
    for (const [mat, initial] of paints) mat.color.copy(initial).multiply(tint);
    for (const mat of glass)
      mat.color.setRGB(
        0.12 + 0.88 * daylight + 0.38 * dusk,
        0.27 + 0.73 * daylight - 0.14 * dusk,
        0.66 + 0.34 * daylight - 0.48 * dusk,
      );
    const energy = (0.16 + 0.84 * daylight) * (1 - 0.78 * sky.rain);
    const rgb = [
      (35 + 136 * daylight + 99 * dusk) * energy,
      (84 + 46 * daylight - 19 * dusk) * energy,
      (209 - 142 * daylight - 106 * dusk) * energy,
    ];
    for (const a of panes) {
      const slope = dx * a.nx + dz * a.nz;
      if (slope < 0.06) continue;
      const shear = dx * a.nz - dz * a.nx;
      const cx = a.x + dx * 1.65,
        cz = a.z + dz * 1.65;
      const rx = Math.abs(a.nz) * a.half + Math.abs(dx) * 0.74 + 0.14,
        rz = Math.abs(a.nx) * a.half + Math.abs(dz) * 0.74 + 0.14;
      const x0 = Math.max(0, Math.floor(((cx - rx) / width + 0.5) * w)),
        x1 = Math.min(w, Math.ceil(((cx + rx) / width + 0.5) * w));
      const y0 = Math.max(0, Math.floor(((cz - rz) / depth + 0.5) * h)),
        y1 = Math.min(h, Math.ceil(((cz + rz) / depth + 0.5) * h));
      for (let j = y0; j < y1; j++)
        for (let i = x0; i < x1; i++) {
          p.x = ((i + 0.5) / w - 0.5) * width;
          p.z = ((j + 0.5) / h - 0.5) * depth;
          const x = p.x - a.x,
            z = p.z - a.z;
          const height = (x * a.nx + z * a.nz) / slope;
          const across = x * a.nz - z * a.nx - height * shear;
          const edge = Math.min(a.half - Math.abs(across), height - 0.96, 2.35 - height);
          if (edge < -0.06) continue;
          q.x = p.x - dx * (height - 0.02);
          q.z = p.z - dz * (height - 0.02);
          if (blocked(barriers, q, p)) continue;
          let light =
            ramp(edge) * (0.19 + 0.81 * ramp(Math.min(Math.abs(across), Math.abs(height - 1.92)) - 0.055));
          if (a.blinds) light *= 0.26 + 0.17 * Math.cos(42 * height);
          for (const b of bodies) {
            if (gapSquared(b.box, p.x, p.z) < 0.001) continue;
            const t = Math.min(height - 0.02, b.height);
            q.x = p.x - dx * t;
            q.z = p.z - dz * t;
            if (crossesFurniture(b.box, p, q)) {
              light *= 0.12;
              break;
            }
          }
          const k = (j * w + i) * 4;
          for (let c = 0; c < 3; c++) lit[k + c] = Math.min(255, lit[k + c] + light * rgb[c]);
        }
    }
  }
  // Project a soft moving silhouette away from each reachable lamp and the sun.
  function shadow(actor: Point, dx: number, dz: number, weight: number, solar: boolean) {
    const len = dx * dx + dz * dz;
    if (len < 0.01) return;
    const cx = actor.x + dx * 0.5,
      cz = actor.z + dz * 0.5,
      rx = Math.abs(dx) * 0.5 + 0.38,
      rz = Math.abs(dz) * 0.5 + 0.38;
    const x0 = Math.max(0, Math.floor(((cx - rx) / width + 0.5) * w)),
      x1 = Math.min(w, Math.ceil(((cx + rx) / width + 0.5) * w));
    const y0 = Math.max(0, Math.floor(((cz - rz) / depth + 0.5) * h)),
      y1 = Math.min(h, Math.ceil(((cz + rz) / depth + 0.5) * h));
    for (let j = y0; j < y1; j++)
      for (let i = x0; i < x1; i++) {
        p.x = ((i + 0.5) / w - 0.5) * width;
        p.z = ((j + 0.5) / h - 0.5) * depth;
        const x = p.x - actor.x,
          z = p.z - actor.z,
          t = clamp((x * dx + z * dz) / len);
        const opacity = weight * clamp(1 - ((x - dx * t) ** 2 + (z - dz * t) ** 2) / 0.13) * (1 - 0.45 * t);
        if (!opacity || blocked(barriers, actor, p)) continue;
        const k = (j * w + i) * 4;
        for (let c = k; c < k + 3; c++)
          data[c] = Math.max(0, data[c] - opacity * (solar ? lit[c] - base[c] : base[c]));
      }
  }
  // Warm local emphasis in the inspection view, composited after shadowing.
  // It is part of the diagnostic overlay and never adds a home electrical load.
  function inspectionLight(actor: Point) {
    const radius=2.45;
    const x0=Math.max(0,Math.floor(((actor.x-radius)/width+.5)*w)),
      x1=Math.min(w,Math.ceil(((actor.x+radius)/width+.5)*w));
    const y0=Math.max(0,Math.floor(((actor.z-radius)/depth+.5)*h)),
      y1=Math.min(h,Math.ceil(((actor.z+radius)/depth+.5)*h));
    for(let j=y0;j<y1;j++) for(let i=x0;i<x1;i++){
      p.x=((i+.5)/w-.5)*width;
      p.z=((j+.5)/h-.5)*depth;
      const t=1-((p.x-actor.x)**2+(p.z-actor.z)**2)/(radius*radius);
      if(t<=0 || blocked(barriers,actor,p))continue;
      const k=4*(j*w+i),light=t*t;
      data[k]=Math.min(255,data[k]+136*light);
      data[k+1]=Math.min(255,data[k+1]+88*light);
      data[k+2]=Math.min(255,data[k+2]+43*light);
    }
  }
  let prev = '',
    px = Infinity,
    pz = Infinity;
  return (sky: SkySample, actor?: Point) => {
    // Recover the horizontal axes even for quarter turns beyond 90°.
    const axis = new T.Vector3(1, 0, 0).applyQuaternion(room.quaternion);
    const dx = -(sky.dir.x * axis.x + sky.dir.z * axis.z) / sky.dir.y,
      dz = (sky.dir.x * axis.z - sky.dir.z * axis.x) / sky.dir.y;
    const key = [dx, dz, sky.day, sky.rain, Number(!!sky.inspection)].map((n) => Math.round(n * 60)).join('/');
    const x = actor?.x ?? Infinity,
      z = actor?.z ?? Infinity;
    if (key === prev && ((x === px && z === pz) || Math.hypot(x - px, z - pz) < 0.035)) return;
    if (key !== prev) cast(sky, dx, dz);
    prev = key;
    px = x;
    pz = z;
    data.set(lit);
    if (actor) {
      shadow(actor, dx * 1.4, dz * 1.4, 0.92, true);
      for (const lamp of lamps) {
        const dist = Math.hypot(x - lamp.x, z - lamp.z);
        if (dist < 0.1 || dist >= lamp.r || blocked(barriers, lamp, actor)) continue;
        const scale = Math.min(1.7, lamp.r - dist) / dist;
        shadow(actor, (x - lamp.x) * scale, (z - lamp.z) * scale, 0.8 * (1 - dist / lamp.r), false);
      }
      if(sky.inspection) inspectionLight(actor);
    }
    texture.needsUpdate = true;
  };
}
