import * as THREE from 'three';
import { ironMaterial, workLights } from './MineMaterials';
import { deckY, ramp } from './MineTerrain';

const steel = 0x383d3e, edge = 0x626764, brass = 0x9d7530;
const up = new THREE.Vector3(0, 1, 0);
const exitSigns = [
  { y: -2.42, z: -18.76 },
  { y: -4.11, z: -24.65 },
];

interface Member {
  position: THREE.Vector3;
  scale: THREE.Vector3;
  color: number;
  rotation?: THREE.Quaternion;
}

function box(x: number, y: number, z: number, w: number, h: number, d: number,
             color: number, rotation?: THREE.Quaternion): Member {
  return { position: new THREE.Vector3(x, y, z), scale: new THREE.Vector3(w, h, d), color, rotation };
}

function beam(from: THREE.Vector3, to: THREE.Vector3, width: number, color: number, depth = width): Member {
  const delta = new THREE.Vector3().subVectors(to, from);
  return {
    position: from.clone().lerp(to, .5),
    scale: new THREE.Vector3(width, delta.length(), depth),
    rotation: new THREE.Quaternion().setFromUnitVectors(up, delta.normalize()),
    color,
  };
}

function assemble(name: string, pieces: Member[], material: THREE.Material) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), material, pieces.length);
  mesh.name = name;
  const transform = new THREE.Matrix4(), identity = new THREE.Quaternion(), tint = new THREE.Color();
  pieces.forEach(({ position, rotation, scale, color }, i) => {
    mesh.setMatrixAt(i, transform.compose(position, rotation ?? identity, scale));
    mesh.setColorAt(i, tint.setHex(color));
  });
  mesh.computeBoundingSphere();
  return mesh;
}

function addExitSign(group: THREE.Group, x: number, y: number, z: number) {
  const paint = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 1.05, .32) });
  const board = new THREE.Mesh(new THREE.BoxGeometry(.82, .44, .09), new THREE.MeshBasicMaterial({ color: 0x291b15 }));
  board.position.set(x, y, z);
  board.name = '避难出口方向标';
  const arrows: Member[] = [];
  // The two faces give opposite directions of travel.
  for (const side of [-1, 1]) {
    const point = (dx: number, dy: number) => new THREE.Vector3(x + dx, y + dy, z + side * .049);
    arrows.push(
      beam(point(-.2, -.105 * side), point(0, .1 * side), .05, 0xffffff, .019),
      beam(point(.2, -.105 * side), point(0, .1 * side), .05, 0xffffff, .019),
      beam(point(-.08, -.13 * side), point(.08, -.13 * side), .021, 0xffffff, .019)
    );
  }
  group.add(board, assemble('琥珀色出口箭头', arrows, paint));
}

function deck(frame: Member[], lights: Member[]) {
  const paint = [0x424849, 0x505453, 0x3b4141, 0x4c5150];
  for (let i = 0; i < 68; i++) {
    const z = ramp.start - (i + .5) * ramp.run / 68;
    frame.push(box(ramp.center, deckY(z) + .014, z, 3.45, .045, .279, paint[i % 4], ramp.rotation));
    if (i % 5 === 2) {
      for (const x of ramp.rails) frame.push(box(x, deckY(z) + .041, z, .145, .025, .219, brass, ramp.rotation));
    }
  }

  for (const x of ramp.rails) {
    for (const [height, width, color] of [[1.04, .083, edge], [.54, .047, steel], [-.19, .16, steel]]) {
      frame.push(box(x, deckY(ramp.mid) + height, ramp.mid, width, width, ramp.length, color, ramp.rotation));
    }
    for (let i = 0; i <= 11; i++) {
      const z = ramp.start - i * 2, y = deckY(z);
      frame.push(box(x, y + .53, z, .075, 1.12, .085, steel), box(x, y + .045, z, .19, .07, .18, edge));
      if (i === 0 || i === 11) continue;
      const side = Math.sign(x - ramp.center);
      frame.push(
        beam(new THREE.Vector3(x, y - .15, z), new THREE.Vector3(x + side * .86, y - 1.38, z + .42), .1, steel),
        box(x, y - .7, z, .1, 1.25, .1, steel),
        box(x, y + .83, z, .12, .05, .14, edge)
      );
      lights.push(box(x, y + .89, z, .1, .072, .106, 0xffb948));
    }
  }
}

function crossBridgeAndRibs(frame: Member[]) {
  // A transverse maintenance bridge crosses the shaft above the main ramp.
  frame.push(box(53, -.04, -13.35, 6.35, .24, 1.08, steel), box(53, .105, -13.35, 6.28, .055, .95, edge));
  for (const z of [-13.83, -12.88]) {
    frame.push(box(53, .96, z, 6.25, .081, .08, edge));
    for (const x of [50.04, 51.5, 53, 54.5, 55.96]) frame.push(box(x, .53, z, .069, .9, .075, steel));
  }

  for (const z of [-16.2, -18.76, -21.6, -24.65]) {
    const crown = Math.min(-1.06, deckY(z) + 4.64);
    const arch = (angle: number) => new THREE.Vector3(
      53 + 3.08 * Math.cos(angle), crown - 1.42 * (1 - Math.sin(angle)), z
    );
    for (let i = 0; i < 10; i++) {
      frame.push(beam(arch(i * Math.PI / 10), arch((i + 1) * Math.PI / 10), .115, edge, .17));
    }
    for (const x of [49.94, 56.06]) {
      frame.push(box(x, (crown - 1.38 + deckY(z)) / 2, z, .14, crown - 1.38 - deckY(z), .2, steel));
    }
  }
  for (const { y, z } of exitSigns) {
    frame.push(box(55.68, y, z, 1.02, .09, .072, steel), box(55.38, y - .67, z, .054, 1.37, .068, edge));
  }
}

function suspendedLamps(frame: Member[], lights: Member[], iron: THREE.Material) {
  const path = new THREE.CurvePath<THREE.Vector3>();
  const anchor = (z: number) => new THREE.Vector3(51.02, z > -15.8 ? .03 : Math.min(-1.18, deckY(z) + 4.34), z);
  const anchors = [-7, -11.9, -15.8, -19.4, -22.5, -26.1].map(anchor);
  for (let i = 1; i < anchors.length; i++) {
    const a = anchors[i - 1], b = anchors[i], sag = a.clone().lerp(b, .5);
    sag.y -= .78;
    path.add(new THREE.QuadraticBezierCurve3(a, sag, b));
  }
  const cable = new THREE.Mesh(new THREE.TubeGeometry(path, 54, .034, 5, false), iron);
  cable.name = '弧垂电缆';
  for (const { x, y, z } of workLights) {
    frame.push(box(x, y + .115, z, .48, .145, .5, steel), box(x, y + .035, z, .5, .07, .52, edge));
    lights.push(box(x, y - .077, z, .46, .13, .46, 0xffd398));
    const bracket = Math.max(y + .5, anchor(z).y + .08);
    frame.push(beam(new THREE.Vector3(49.91, bracket, z), new THREE.Vector3(x + .24, bracket, z), .11, steel));
    for (const offset of [-.18, .18]) {
      const bottom = y + .18;
      const links = Math.ceil((bracket - bottom) / .09);
      for (let i = 0; i < links; i++) {
        const height = THREE.MathUtils.lerp(bottom, bracket, (i + .5) / links);
        frame.push(box(x + offset, height, z, i % 2 ? .045 : .022, .099, i % 2 ? .022 : .045, edge));
      }
    }
  }
  return cable;
}

export function addMineBridge(group: THREE.Group): void {
  const iron = ironMaterial(), frame: Member[] = [], lights: Member[] = [];
  deck(frame, lights);
  crossBridgeAndRibs(frame);
  group.add(suspendedLamps(frame, lights, iron));
  group.add(assemble('钢制暗河步道和检修桥', frame, iron));
  group.add(assemble('琥珀色笼式工作灯', lights,
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.9, 1.55, .76) })));
  for (const { y, z } of exitSigns) addExitSign(group, 55.36, y, z);
}
