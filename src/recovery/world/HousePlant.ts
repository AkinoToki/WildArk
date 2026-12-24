import * as T from 'three';
import { circuits } from '../sim/houseWiring';
import { neighbours, readCell } from '../sim/floorWater';
import { zones } from '../sim/roomAir';
import { shutter } from '../sim/indoorClimate';
import type { StudioHouse } from '../sim/studio';
import { frame, health, type RoofUnit } from '../sim/roofPlan';
import { network, pipeMedia } from '../sim/supplyPlan';
import type { PhysicsWorld, SandboxBody } from '../../physics/PhysicsWorld';
import { disposeYardParts } from './YardFinish';
import { PaintedBatch } from './PaintedBatch';

function mount(root: T.Group, name: string, b: PaintedBatch, finish?: T.MeshStandardMaterial) {
  const mesh = new T.Mesh(
    b.bake(),
    finish ?? new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.23 }),
  );
  mesh.name = name;
  root.add(mesh);
  return mesh;
}
const dark = 0x21333e,
  white = 0xeee9d6,
  mint = 0x58ead7,
  orange = 0xff9346;
export function roomPlant(room: T.Group, s: StudioHouse, l: number) {
  const pipes = s.rain?.supply;
  if (pipes?.manual[l]) {
    const b = new PaintedBatch();
    let any = false;
    pipeMedia.forEach((c, i) => {
      if (!pipes[c]) return;
      const tiles = pipes[c]!,
        { live } = network(s.design, tiles, pipes.manual[0]),
        offset = (i - 1) * 0.064;
      for (const [key, k] of Object.entries(tiles)) {
        const p = readCell(s.design, key);
        if (!p || p.level !== l) continue;
        any = true;
        const color = live.has(key) ? [0x48c9ff, 0xff7250, 0x8ac69d, 0xc493fb][i] : 0x596069;
        const x = p.x + offset,
          z = p.z + offset,
          y = 0.063 + 0.008 * i;
        for (const q of neighbours(s.design, p)) {
          if (!tiles[q.key]) continue;
          const dx = q.x - p.x,
            dz = q.z - p.z;
          b.add('box', color, x + dx / 4, y, z + dz / 4, dx ? 0.26 : 0.04, 0.028, dz ? 0.26 : 0.04);
        }
        b.add(
          'round',
          k === 'closed' ? orange : color,
          x,
          y + 0.012,
          z,
          k === 'pipe' ? 0.046 : 0.063,
          k === 'stack' ? 0.09 : 0.045,
          0.054,
        );
        if (k === 'tap' || k === 'valve')
          b.add('box', k === 'tap' ? white : mint, x, y + 0.038, z, 0.052, 0.016, 0.052);
      }
    });
    if (any) mount(room, '分色供水管', b);
  }
  const n = s.rain?.wiring;
  if (n?.manual[l]) {
    const b = new PaintedBatch(),
      { hot } = circuits(s.design, n);
    let any = false;
    for (const [k, part] of Object.entries(n.tiles)) {
      const p = readCell(s.design, k);
      if (!p || p.level !== l) continue;
      any = true;
      const x = p.x + 0.113,
        z = p.z + 0.113,
        c = hot.has(k) ? mint : orange;
      for (const q of neighbours(s.design, p)) {
        if (!n.tiles[q.key]) continue;
        const dx = q.x - p.x,
          dz = q.z - p.z;
        b.add('box', dark, x + dx / 4, 0.077, z + dz / 4, dx ? 0.26 : 0.059, 0.032, dz ? 0.26 : 0.059);
        b.add('box', c, x + dx / 4, 0.095, z + dz / 4, dx ? 0.25 : 0.018, 0.008, dz ? 0.25 : 0.018);
      }
      if (part === 'wire') b.add('hex', c, x, 0.086, z, 0.074, 0.033, 0.074);
      else if (part === 'panel') {
        b.add('box', dark, x, 0.09, z, 0.36, 0.062, 0.28);
        b.add('box', white, x, 0.124, z, 0.32, 0.014, 0.244);
        for (let i = -1; i <= 1; i++) {
          b.add('box', dark, x + i * 0.087, 0.135, z, 0.061, 0.018, 0.167);
          b.add('box', c, x + i * 0.087, 0.148, z - 0.039, 0.044, 0.011, 0.039);
        }
      } else {
        b.add('box', white, x, 0.083, z, 0.18, 0.063, 0.18);
        if (part === 'socket')
          for (const dx of [-0.036, 0.036]) b.add('round', dark, x + dx, 0.119, z, 0.043, 0.01, 0.043);
        else b.add('box', c, x, 0.12, z, 0.125, 0.042, 0.08, 0, part === 'open' ? 0.29 : -0.29);
      }
    }
    if (any) mount(room, '地面配电', b);
  }
  // The wall and door share one material so the cutaway fades both together.
  const wall = room.getObjectByName('divider-' + l);
  const finish =
    wall instanceof T.Mesh && wall.material instanceof T.MeshStandardMaterial ? wall.material : undefined;
  const sets = zones(s.design, l).thresholds.map(({ p, yaw }, k) => {
    const group = new T.Group();
    room.add(group);
    group.position.set(p.x, 0, p.z);
    group.rotation.y = yaw;
    const leaves = [-1, 1].map((side) => {
      const b = new PaintedBatch();
      b.add('box', 0x2e585c, 0, 1.16, 0, 0.737, 2.29, 0.052);
      b.add('box', white, 0, 1.52, 0, 0.64, 1.34, 0.061);
      b.add('box', 0x73a9ac, 0, 1.59, 0, 0.52, 0.69, 0.069);
      b.add('box', orange, 0, 0.67, 0, 0.68, 0.051, 0.063);
      b.add('box', mint, -side * 0.295, 1.03, 0, 0.037, 0.217, 0.083);
      const leaf = mount(group, '隔热门', b, finish);
      leaf.position.x = side * 0.375;
      return { side, leaf };
    });
    return (dt: number) => {
      const status = shutter(s, l, k);
      group.visible = status !== 'none';
      if (!group.visible) return;
      for (const { side, leaf } of leaves)
        leaf.position.x = T.MathUtils.damp(
          leaf.position.x,
          side * (status === 'open' ? 1.13 : 0.375),
          20,
          dt,
        );
    };
  });
  const jets = s.items.flatMap((f, i) => {
    if (f.level !== l || (f.kind !== 'sink' && f.kind !== 'shower')) return [];
    const shower = f.kind === 'shower',
      h = shower ? 1.72 : 0.19;
    const b = new PaintedBatch();
    for (let j = 0; j < (shower ? 9 : 1); j++) {
      const a = (j * Math.PI) / 4,
        x = j ? Math.cos(a) * 0.103 : 0,
        z = j ? Math.sin(a) * 0.103 : 0;
      b.add('round', 0x85e4f5, x, 0, z, shower ? 0.014 : 0.026, h, shower ? 0.014 : 0.026);
    }
    const water = mount(room, '卫浴水流', b);
    water.position.set(f.x, shower ? 1.01 : 0.969, f.z);
    water.material.transparent = true;
    water.material.opacity = 0.74;
    water.material.depthWrite = false;
    water.visible = false;
    return [
      (t: number) => {
        const job = s.rain?.delivery?.flow?.runs.find((a) => a.i === i);
        water.visible = !!job?.rate;
        if (!water.visible) return;
        const k = (0.65 + (0.35 * job!.rate) / (shower ? 40 : 20)) * (1 + 0.055 * Math.sin(21 * t));
        water.scale.set(k, 1, k);
      },
    ];
  });
  let time = 0;
  return (dt: number) => {
    time += dt;
    sets.forEach((f) => f(dt));
    jets.forEach((j) => j(time));
  };
}
export function rooftop(shell: T.Group, s: StudioHouse, materials: Set<T.Material>, physics?: PhysicsWorld) {
  const bodies: SandboxBody[] = [];
  const group = new T.Group();
  group.name = '屋顶能源';
  shell.add(group);
  let last: RoofUnit[] | undefined;
  const updates: ((dt: number, wind: number) => void)[] = [];
  function clear(live = true) {
    if (live && physics) for (const body of bodies) physics.retireBody(body);
    bodies.length = updates.length = 0;
    group.traverse((o) => {
      if (o instanceof T.Mesh) materials.delete(o.material);
    });
    disposeYardParts(group);
    group.clear();
  }
  function build(u: RoofUnit) {
    if (!u.at) return;
    const { x, y, z, yaw, roll } = frame(s.design, u, u.at);
    const root = new T.Group();
    root.position.set(x, y, z);
    root.rotation.set(0, yaw, roll, 'ZYX');
    group.add(root);
    function body(name: string, dy: number, dz: number, w: number, h: number, d: number) {
      if (!physics) return;
      const q = shell.quaternion.clone().multiply(root.quaternion);
      const at = new T.Vector3(0, dy, dz)
        .applyQuaternion(root.quaternion)
        .add(root.position)
        .applyQuaternion(shell.quaternion)
        .add(shell.position);
      bodies.push(
        physics.addStaticBox(at, new T.Vector3(w / 2, h / 2, d / 2), null, '屋顶 · ' + name, [], q),
      );
    }
    let rotor: T.Mesh | undefined;
    if (u.kind === 'collector') {
      const b = new PaintedBatch();
      b.add('box', dark, 0, 0, 0, 1.66, 0.075, 1.29);
      for (const x of [-0.64, 0.64]) b.add('box', white, x, -0.11, 0, 0.08, 0.22, 1.15);
      for (let i = -6; i <= 6; i++) {
        const x = i * 0.118;
        b.add('round', 0x154859, x, 0.08, 0.11, 0.094, 0.97, 0.094, 0, Math.PI / 2);
        b.add('box', 0x80c1cc, x - 0.017, 0.128, 0.11, 0.015, 0.01, 0.91);
      }
      b.add('box', orange, 0, 0.09, 0.59, 1.62, 0.13, 0.09);
      b.add('round', white, 0, 0.16, -0.47, 0.34, 1.58, 0.34, 0, 0, Math.PI / 2);
      for (const x of [-0.71, 0.71])
        b.add('round', orange, x, 0.16, -0.47, 0.36, 0.064, 0.36, 0, 0, Math.PI / 2);
      mount(root, '真空管集热器', b);
      body('集热板', 0, 0, 1.7, 0.29, 1.33);
      body('换热筒', 0.2, -0.47, 1.6, 0.28, 0.35);
    } else if (u.kind === 'solar') {
      const b = new PaintedBatch();
      b.add('box', white, 0, 0, 0, 1.69, 0.095, 1.32);
      for (let i = -3; i <= 3; i++)
        for (let j = -2; j <= 2; j++)
          b.add('box', (i + j) % 2 ? 0x284f7a : 0x355c8e, i * 0.231, 0.055, j * 0.249, 0.214, 0.035, 0.236);
      for (const i of [-1, 1]) b.add('box', dark, i * 0.63, -0.11, 0, 0.092, 0.2, 1.13);

      mount(root, '屋顶光伏', b);
      body('光伏板', -0.045, 0, 1.7, 0.245, 1.33);
    } else {
      const b = new PaintedBatch(),
        r = new PaintedBatch();
      b.add('round', dark, 0, 0.13, 0, 0.48, 0.38, 0.48);
      b.add('round', white, 0, 0.94, 0, 0.114, 1.79, 0.114);
      for (const h of [0.4, 1.55]) b.add('round', orange, 0, h, 0, 0.129, 0.185, 0.129);
      b.add('box', dark, 0, 1.82, 0, 0.31, 0.26, 0.46);
      r.add('round', orange, 0, 0, 0, 0.26, 0.23, 0.26, 0, Math.PI / 2);
      for (let i = 0; i < 3; i++) {
        const a = (i * 2 * Math.PI) / 3;
        for (const [rad, len, col] of [
          [0.424, 0.69, white],
          [0.815, 0.098, orange],
        ])
          r.add('box', col, -Math.sin(a) * rad, Math.cos(a) * rad, 0, 0.116, len, 0.045, 0, 0.18, a);
      }

      mount(root, '微风发电', b);
      rotor = mount(root, '风轮', r);
      rotor.position.set(0, 1.82, 0.31);
      body('基座', 0.13, 0, 0.48, 0.38, 0.48);
      body('立柱', 0.99, 0, 0.17, 1.74, 0.17);
      // Fixed safety envelope for the moving blades.
      body('风轮', 1.82, 0.28, 1.77, 1.77, 0.28);
    }
    const paints = root.children.map((o) => (o as T.Mesh).material as T.MeshStandardMaterial);
    paints.forEach((m) => materials.add(m));
    let lastColor: number | undefined;
    updates.push((dt, wind) => {
      const active =
        (u.kind === 'collector' ? s.rain?.bath?.thermal?.on : s.rain?.plant?.[u.kind]) && health(u) > 0;
      if (rotor && active) rotor.rotation.z -= dt * wind * 6;
      const color=!health(u)?0xca714a:active?0xffffff:0x869399;
      if(color===lastColor)return;
      lastColor=color;
      for (const m of paints) m.color.setHex(color);
    });
  }
  function update(dt: number, wind: number) {
    const list = s.rain?.plant?.units;
    if (list !== last) {
      clear();
      last = list;
      list?.forEach(build);
    }
    for (const f of updates) f(dt, wind);
  }
  return Object.assign(update, {
    dispose(live: boolean) {
      clear(live);
      group.removeFromParent();
    },
  });
}
