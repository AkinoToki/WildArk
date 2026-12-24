import { links, pathToStack } from '../sim/pipePlan';
import { readCell } from '../sim/floorWater';
import * as T from 'three';
import { flow, grates } from '../sim/plumbing';
import type { StudioHouse } from '../sim/studio';
import { PaintedBatch } from './PaintedBatch';

export function indoorDrain(room: T.Group, s: StudioHouse, level: number) {
  function build() {
    const b = new PaintedBatch();
    const sites = grates(s).filter((g) => g.level === level);
    for (const { x, z } of sites) {
      b.add('box', 0xb0ab93, x, 0.047, z, 0.41, 0.012, 0.41);
      b.add('box', 0x13222c, x, 0.055, z, 0.36, 0.009, 0.36);
      for (let i = -2; i <= 2; i++) b.add('box', 0x799099, x + i * 0.066, 0.061, z, 0.031, 0.009, 0.31);
      b.add('box', 0x59ede1, x, 0.064, z + 0.176, 0.19, 0.01, 0.017);
      for (const dx of [-0.18, 0.18]) b.add('box', 0xe3ad53, x + dx, 0.06, z, 0.023, 0.012, 0.15);
    }
    const net = s.rain?.pipes;
    let pipes = false;
    if (net?.manual[level])
      for (const [key, part] of Object.entries(net.tiles)) {
        const p = readCell(s.design, key);
        if (!p || p.level !== level) continue;
        pipes = true;
        const color = pathToStack(s.design, net, key) ? 0x40c7bb : 0xf89953;
        for (const n of links(s.design, net, key)) {
          const dx = n.x - p.x,
            dz = n.z - p.z;
          b.add('box', color, p.x + dx / 4, 0.052, p.z + dz / 4, dx ? 0.27 : 0.095, 0.045, dz ? 0.27 : 0.095);
        }
        b.add('round', color, p.x, 0.066, p.z, 0.15, 0.075, 0.15);
        if (part === 'stack') b.add('hex', 0xffc16c, p.x, 0.095, p.z, 0.23, 0.085, 0.23);
        if (part === 'filter') b.add('box', 0xe4cf96, p.x, 0.09, p.z, 0.18, 0.067, 0.18);
        if (part === 'closed' || part === 'valve')
          b.add('box', part === 'closed' ? 0xcc4532 : 0x6effac, p.x, 0.115, p.z, 0.22, 0.045, 0.065);
      }
    const grid =
      sites.length || pipes
        ? new T.Mesh(
            b.bake(),
            new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.35 }),
          )
        : undefined;
    if (grid) {
      grid.name = '回水地漏';
      room.add(grid);
    }
    return grid;
  }
  let grid = build(),
    lastNet = s.rain?.pipes,
    previous = s.rain?.outlets;
  // A single line batch for falling droplets, and expanding rings at impact.
  const count = 32,
    vertices = new T.BufferAttribute(new Float32Array(count * 2 * (8 + 16) * 3), 3);
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', vertices);
  const spray = new T.LineSegments(
    geo,
    new T.LineBasicMaterial({ color: 0xb8f5ff, transparent: true, opacity: 0.83, depthWrite: false }),
  );
  spray.name = '楼板渗水';
  spray.frustumCulled = false;
  spray.renderOrder = 5;
  if (!level && s.design.floors > 1) room.add(spray);
  return (t: number) => {
    if (previous !== s.rain?.outlets || lastNet !== s.rain?.pipes) {
      lastNet = s.rain?.pipes;
      previous = s.rain?.outlets;
      if (grid) {
        room.remove(grid);
        grid.geometry.dispose();
        grid.material.dispose();
      }
      grid = build();
    }
    const route = s.rain?.branches?.[level];
    if (grid) {
      grid.visible =
        !!lastNet?.manual[level] ||
        (!!route && route !== 'off') ||
        !!previous?.some((k) => k.startsWith(level + ':'));
      grid.material.color.setHex(route === 'out' ? 0xffbf83 : route === 'tank' ? 0xb8fcff : 0x777777);
    }
    if (!spray.parent) return;
    let n = 0;
    const drops = flow(s)?.drops ?? [];
    for (let i = 0; i < Math.min(count, drops.length); i++) {
      const p = drops[i];
      for (let j = 0; j < 8; j++) {
        const f = (t * 1.45 + j * 0.371 + i * 0.62) % 1;
        const x = p.x + 0.11 * Math.cos(j * 8),
          z = p.z + 0.09 * Math.sin(j * 3.7);
        const y = 0.07 + 2.71 * (1 - f * f);
        vertices.setXYZ(n++, x, y, z);
        vertices.setXYZ(n++, x, y + 0.027 + f * 0.13, z);
      }
      const radius = 0.055 + 0.26 * ((t * 1.7 + i * 0.36) % 1);
      for (let j = 0; j < 16; j++)
        for (const a of [(j * Math.PI) / 8, ((j + 1) * Math.PI) / 8])
          vertices.setXYZ(n++, p.x + Math.sin(a) * radius, 0.066, p.z + Math.cos(a) * radius);
    }
    spray.visible = n > 0;
    geo.setDrawRange(0, n);
    vertices.needsUpdate = !!n;
  };
}
