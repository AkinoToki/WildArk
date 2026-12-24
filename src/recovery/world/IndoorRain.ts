import { tapStreams } from './TapStreams';
import { indoorDrain } from './IndoorDrain';
import * as T from 'three';
import { dampFinish, floorFilm } from './FloorFilm';
import { apertures, opened, poolLimit, stream, type Shower } from '../sim/homeWater';
import { entrances } from '../sim/floorPlan';
import type { StudioHouse } from '../sim/studio';
import { PaintedBatch } from './PaintedBatch';
import { doorLeaf, setDoorOpen } from './StudioExterior';

// A shallow sliding sash sits just ahead of the baked window reveal.
function sash(w: number) {
  const b = new PaintedBatch(),
    half = w * 0.46;
  b.add('box', 0x193845, half * 0.5, 1.65, 0.18, half, 1.34, 0.025);
  for (const sign of [-1, 1]) {
    b.add('box', 0xe7d3a5, half * 0.5, 1.65 + sign * 0.65, 0.215, half, 0.046, 0.052);
    b.add('box', 0x63867d, half * 0.5 + sign * (half * 0.5 - 0.023), 1.65, 0.215, 0.046, 1.32, 0.052);
  }
  b.add('box', 0x79a9aa, half * 0.5, 2.14, 0.209, half - 0.086, 0.27, 0.02);
  b.add('box', 0x357184, half * 0.5, 1.87, 0.207, half - 0.086, 0.25, 0.02);
  b.add('box', 0xf4b45e, 0.07, 1.55, 0.25, 0.044, 0.22, 0.044);
  return new T.Mesh(b.bake(), new T.MeshBasicMaterial({ vertexColors: true }));
}
function puddle() {
  const geom = new T.CircleGeometry(1, 40);
  const points = geom.getAttribute('position');
  for (let i = 1; i < points.count; i++) {
    const angle = ((i - 1) * Math.PI) / 20,
      r = 1 + 0.09 * Math.sin(angle * 3) + 0.06 * Math.cos(angle * 7);
    points.setXY(i, points.getX(i) * r, points.getY(i) * r);
  }
  // Sky reflection breaks up across the uneven wet edge.
  const colors = [0.05, 0.25, 0.39];
  for (let i = 1; i < points.count; i++) {
    const gleam = Math.pow(Math.max(0, Math.sin((i - 1) * 0.314)), 6);
    colors.push(0.035 + 0.44 * gleam, 0.28 + 0.55 * gleam, 0.39 + 0.58 * gleam);
  }
  geom.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  const pool = new T.Mesh(
    geom,
    new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }),
  );
  pool.rotation.x = -Math.PI / 2;
  for (let i = 0; i < 3; i++) {
    const ring = new T.Mesh(
      new T.RingGeometry(0.92, 1, 24),
      new T.MeshBasicMaterial({ color: 0xc3f4ff, transparent: true, depthWrite: false }),
    );
    ring.position.set((i - 1) * 0.37, 0.21 * Math.cos(i * 3), 0.006);
    ring.renderOrder = 4;
    pool.add(ring);
  }
  return pool;
}

export function indoorRain(room: T.Group, s: StudioHouse, level: number) {
  const updateFilm=floorFilm(room,s,level), updateFinish=dampFinish(room,s);
  const streams=tapStreams(room,s,level);
  const updateDrain = indoorDrain(room, s, level);
  const sites = entrances(s.design);
  const ports = apertures(s.design)
    .filter((a) => a.level === level)
    .map((a) => {
      const frame = new T.Group();
      frame.position.set(a.x, 0, a.z);
      frame.userData.wall = Math.atan2(-a.nx, -a.nz) / (Math.PI / 2);
      frame.name = '雨窗 · ' + a.key;
      const id = Number(a.key.slice(1));
      if (a.door) {
        frame.rotation.y = Math.atan2(a.nx, a.nz);
        for (const sign of [-1, 1]) {
          const leaf = doorLeaf(sites[id], sign);
          leaf.position.set(0, 0, 0.25);
          leaf.rotation.y = 0;
          Object.assign(leaf.userData, { originX: 0, originZ: 0.25, pocket: 0.76 });
          frame.add(leaf);
        }
      } else {
        frame.rotation.y = Math.atan2(a.nx, a.nz);
        frame.add(sash(a.width));
      }
      const pool = puddle();
      pool.name = '室内积水 · ' + a.key;
      room.add(frame, pool);
      return { a, id, frame, pool, basin: stream(s, a, 0.48) };
    });
  const count = 32,
    points = new T.BufferAttribute(new Float32Array(ports.length * count * 6), 3);
  const geom = new T.BufferGeometry();
  geom.setAttribute('position', points);
  const rain = new T.LineSegments(
    geom,
    new T.LineBasicMaterial({ color: 0xb2e9fc, transparent: true, depthWrite: false }),
  );
  rain.name = '斜雨';
  rain.frustumCulled = false;
  room.add(rain);
  let clock = 0;
  return (sky: Shower, dt: number, gates: { opening: number }[]) => {
    clock += dt;
    updateDrain(clock);
    streams?.(clock);
    updateFilm();
    updateFinish();
    let n = 0;
    for (const { a, id, frame, pool, basin } of ports) {
      const open = opened(s, a);
      if (a.door) setDoorOpen(frame, gates[id].opening);
      else frame.children[0].visible = open;
      const ml = s.rain?.pools[a.key] ?? 0,
        wet = open && sky.rain > 0.01 && sky.wind >= 0.02;
      pool.visible = ml > 0;
      if (!wet && !ml) continue;
      const jet = wet && sky.wind !== 0.48 ? stream(s, a, sky.wind) : basin;
      if (!jet) {
        pool.visible = false;
        continue;
      }
      const { start, end } = jet;
      if (ml) {
        const size = 0.17 + 0.57 * Math.sqrt(ml / poolLimit);
        const center = basin?.end ?? end;
        pool.position.set(center.x, 0.044, center.z);
        pool.scale.set(size, size * 0.75, 1);
        pool.material.opacity = 0.42 + (0.28 * ml) / poolLimit;
        pool.children.forEach((ring, i) => {
          const t = (clock * 1.48 + i * 0.37) % 1;
          ring.scale.setScalar(0.06 + t * 0.32);
          (ring as T.Mesh<T.RingGeometry, T.MeshBasicMaterial>).material.opacity = wet
            ? 0.85 * (1 - t)
            : 0.11;
        });
      }
      if (!wet) continue;
      for (let i = 0; i < count * sky.rain; i++) {
        const t = (clock * (2.3 + (i % 4) * 0.21) + i * 0.618) % 1,
          u = Math.sin(i * 53.1) * Math.min(0.5, a.width * 0.34);
        for (const f of [t, Math.min(t + 0.088, 1)]) {
          const side = u * (1 - 0.65 * f);
          points.setXYZ(
            n++,
            start.x + (end.x - start.x) * f + a.nz * side,
            0.06 + (1 - f) * (1.72 + 0.45 * Math.sin(i * 2.4)),
            start.z + (end.z - start.z) * f - a.nx * side,
          );
        }
      }
    }
    rain.visible = n > 0;
    geom.setDrawRange(0, n);
    points.needsUpdate = !!n;
    rain.material.opacity = 0.45 + 0.32 * sky.rain;
  };
}
