import * as THREE from 'three';
import { finishSurface } from './SurfaceFinish';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { castSlab, coat, outpostCladding, outpostGrowth, paintPatch } from './OutpostFinish';
import type { ProceduralMaterialSet } from './ProceduralMaterials';

type XYZ = [number, number, number];
const halfPi = Math.PI / 2;
const up = new THREE.Vector3(0, 1, 0);

// Bake local transforms once. Each material costs one draw per independently moving assembly.
class Assembly {
  private readonly parts = new Map<THREE.Material, THREE.BufferGeometry[]>();

  part(mat: THREE.Material, geo: THREE.BufferGeometry, at: XYZ, rx = 0, ry = 0, rz = 0): void {
    if (rx) geo.rotateX(rx);
    if (ry) geo.rotateY(ry);
    if (rz) geo.rotateZ(rz);
    geo.translate(...at);
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat)!.push(geo);
  }

  box(mat: THREE.Material, size: XYZ, at: XYZ, ry = 0): void {
    this.part(mat, new THREE.BoxGeometry(...size), at, 0, ry);
  }

  beam(mat: THREE.Material, width: number, a: XYZ, b: XYZ): void {
    const v = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
    const center = v.clone().multiplyScalar(0.5).add(new THREE.Vector3(...a));
    const geo = new THREE.BoxGeometry(width, v.length(), width);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, v.normalize()));
    this.part(mat, geo, center.toArray());
  }

  ring(mat: THREE.Material, radius: number, thickness: number, at: XYZ, tilt = halfPi): void {
    this.part(mat, new THREE.TorusGeometry(radius, thickness, 6, 24), at, tilt);
  }

  build(): THREE.Group {
    const group = new THREE.Group();
    for (const [mat, parts] of this.parts) {
      const batch = new THREE.Mesh(mergeGeometries(parts), mat);
      batch.castShadow = batch.receiveShadow = mat instanceof THREE.MeshStandardMaterial && !mat.emissive.getHex();
      group.add(batch);
    }
    return group;
  }
}

function canvasTexture(w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function stencil(id: string, label: string, accent = '#facc15'): THREE.MeshLambertMaterial {
  const map = canvasTexture(512, 128, ctx => {
    ctx.fillStyle = '#18181b';
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 172, 128);
    ctx.fillRect(470, 0, 10, 128);
    ctx.fillRect(490, 0, 22, 128);
    ctx.fillStyle = '#18181b';
    ctx.font = '900 92px sans-serif';
    ctx.fillText(id, 20, 97, 132);
    ctx.fillStyle = '#e7ecf2';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('RHODES   /   FIELD', 196, 42);
    ctx.font = 'bold 45px sans-serif';
    ctx.fillText(label, 194, 99, 245);
  });
  return new THREE.MeshLambertMaterial({ map });
}

/** Cached props are reattached when Rapier rebuilds its bodies on Backspace. */
export class IndustrialLandmarks {
  readonly ramp: THREE.Group;
  readonly platform: THREE.Group;
  readonly tower: THREE.Group;
  readonly mill: THREE.Group;
  readonly sky: THREE.Group;
  readonly turret: THREE.Group;
  private readonly rotor = new THREE.Group();
  private readonly stabilizer = new THREE.Group();
  private readonly fallTime = { value: 0 };
  private readonly yellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.48 });
  private readonly glass: THREE.MeshStandardMaterial;
  private readonly lens = new THREE.MeshStandardMaterial({ color: 0xfa3553, emissive: 0xff1e42 });
  private readonly casingPalette = new Map<THREE.MeshStandardMaterial, THREE.Color>();
  private readonly reticle = new THREE.Group();
  private lastHp = Infinity;
  private impact = 0;

  constructor(private readonly mats: ProceduralMaterialSet) {
    this.glass = mats.nightWindowWarm.clone();
    this.glass.color.setHex(0x638296);
    this.glass.roughness = 0.28;
    this.glass.metalness = 0.18;
    this.glass.map = canvasTexture(96, 64, ctx => {
      const sky = ctx.createLinearGradient(0, 0, 0, 64);
      sky.addColorStop(0, '#c9deec');
      sky.addColorStop(0.54, '#97b0c6');
      sky.addColorStop(0.57, '#70879e');
      sky.addColorStop(1, '#426582');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, 96, 64);
      ctx.fillStyle = '#b8cdd840';
      ctx.beginPath();
      ctx.moveTo(19, 0);
      ctx.lineTo(66, 0);
      ctx.lineTo(96, 51);
      ctx.lineTo(96, 64);
      ctx.lineTo(67, 64);
      ctx.closePath();
      ctx.fill();
    });
    this.glass.emissive.setHex(0xffde9c);
    this.glass.emissiveMap = canvasTexture(64, 64, ctx => {
      const g = ctx.createRadialGradient(31, 22, 0, 32, 32, 43);
      g.addColorStop(0, '#fff0c5');
      g.addColorStop(0.45, '#e9a261');
      g.addColorStop(1, '#7d482a');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
    });
    const lane = this.buildLane();
    this.ramp = lane.ramp;
    this.platform = lane.platform;
    this.tower = this.buildOutpost();
    this.mill = this.buildMill();
    this.sky = this.buildAerie();
    this.turret = this.buildTurret();
  }

  private buildLane(): { ramp: THREE.Group; platform: THREE.Group } {
    const { rivetedIron: steel, hazardYellow, rhodesBeaconCyan: blue } = this.mats;
    const lane = new Assembly();
    const high = new Assembly();
    const plate = stencil('03', 'SLIDE');
    // Rails are local to the existing inclined body so the walking surface is unchanged.
    for (const side of [-1, 1]) {
      const x = side * 4.96;
      for (let i = -4; i <= 4; i++) {
        lane.box(steel, [0.15, 1.12, 0.16], [x, 0.86, 2 * i]);
        lane.box(blue, [0.16, 0.12, 0.17], [x, 1.18, 2 * i]);
      }
      lane.box(this.yellow, [0.12, 0.12, 16.2], [x, 1.42, 0]);
      lane.box(steel, [0.1, 0.1, 16.2], [x, 0.86, 0]);
      lane.box(hazardYellow, [0.39, 0.014, 17.6], [4.53 * side, 0.404, 0]);
      lane.part(plate, new THREE.PlaneGeometry(3.8, 0.95), [x + side * 0.1, 0.85, 0], 0, side * halfPi);
      high.part(plate, new THREE.PlaneGeometry(4.6, 1.15), [side * 5.01, 0.55, 0], 0, side * halfPi);
    }
    high.part(plate, new THREE.PlaneGeometry(5.8, 1.45), [0, 0.8, -3.01], 0, Math.PI);
    lane.part(plate, new THREE.PlaneGeometry(4.4, 1.1), [0, 0.414, 5.9], -halfPi);
    return { ramp: lane.build(), platform: high.build() };
  }

  private buildOutpost(): THREE.Group {
    const { rivetedIron: steel, rhodesBeaconCyan: blue } = this.mats;
    const copper = this.mats.oxidizedCopper.clone();
    copper.color.setRGB(1.14, 1.07, 1.02);
    copper.metalness = 0.33;
    const t = new Assembly();
    const cladding = outpostCladding();
    const ivory = 0xeee4d0;
    const coldConcrete = 0xa5aba7;
    const chalk = 0xf2eada;
    const fadedBlue = 0x647f8d;
    const blueGray = 0x455c6a;
    const shadow = 0x283845;
    const yellow = 0xcda34d;
    const darkGlass = this.glass.clone();
    darkGlass.emissive.setHex(0);
    const panel = (tint: number, size: XYZ, at: XYZ, yaw = 0) =>
      t.part(cladding, coat(new THREE.BoxGeometry(...size), tint), at, 0, yaw);

    panel(ivory, [6.96, 9.39, 6.96], [0, -0.305, 0]);
    panel(blueGray, [7.04, 0.76, 7.04], [0, -4.58, 0]);
    panel(coldConcrete, [7.06, 0.15, 7.06], [0, -4.12, 0]);
    panel(chalk, [0.92, 7.36, 0.13], [2.99, 0.62, 3.49]);
    panel(coldConcrete, [1.16, 7.97, 0.1], [-2.81, 0.62, 3.48]);
    panel(fadedBlue, [6.08, 1.56, 0.086], [-0.38, 0.73, 3.48]);
    panel(fadedBlue, [4.8, 1.92, 0.08], [3.48, -2.53, -0.85], halfPi);
    panel(blueGray, [3.04, 2.53, 0.083], [3.48, 0.71, -1.35], halfPi);
    panel(chalk, [6.98, 0.42, 7.01], [0, 4.49, 0.02]);
    panel(shadow, [7.07, 0.11, 7.08], [0, 4.73, 0.05]);

    // The front and east roof edges show the broken depth of the concrete plate.
    const roof = castSlab([
      [-3.74, -3.71], [3.72, -3.71], [3.72, 1.73], [3.55, 2.03],
      [3.41, 2.35], [3.55, 2.69], [3.73, 2.76], [3.73, 3.08],
      [3.44, 3.26], [3.24, 3.5], [2.86, 3.4], [2.64, 3.78],
      [-3.74, 3.78],
    ], 0.31);
    t.part(cladding, coat(roof, chalk), [0, 4.70, 0]);
    panel(fadedBlue, [2.16, 0.32, 0.22], [-2.45, 4.79, -3.36]);

    const peeled = paintPatch([
      [-0.91, -0.4], [-0.66, -0.38], [-0.63, -0.48], [-0.39, -0.46],
      [-0.23, -0.33], [0.04, -0.49], [0.23, -0.43], [0.4, -0.25], [0.77, -0.21],
      [0.89, 0.12], [0.64, 0.19], [0.58, 0.31], [0.37, 0.27], [0.12, 0.38],
      [-0.15, 0.23], [-0.4, 0.28], [-0.54, 0.12], [-0.83, 0.05],
    ]);
    t.part(cladding, coat(peeled.clone().scale(1.24, 0.73, 1), 0x8d9a93), [-1.83, 0.39, 3.529]);
    t.part(cladding, coat(peeled, 0x9caba7), [3.521, -2.62, 0.22], 0, halfPi);
    const fieldMark = new THREE.MeshLambertMaterial({
      transparent: true, depthWrite: false,
      map: canvasTexture(320, 128, ctx => {
        ctx.fillStyle = '#a57d36';
        ctx.fillRect(14, 15, 18, 97);
        ctx.fillStyle = '#263b4a';
        ctx.font = '900 88px sans-serif';
        ctx.fillText('04', 46, 103);
        ctx.font = 'bold 24px sans-serif';
        ctx.fillText('SURVEY', 172, 74);
      }),
    });
    t.part(fieldMark, new THREE.PlaneGeometry(2.56, 1.024), [0.9, -0.72, 3.505]);
    t.part(fieldMark, new THREE.PlaneGeometry(1.93, 0.772), [3.541, -0.91, 1.21], 0, halfPi);

    const windowBand = (origin: XYZ, yaw: number, width: number, height: number, count: number, lit: number) => {
      const at = (x: number, y: number, z: number): XYZ => [
        origin[0] + x * Math.cos(yaw) + z * Math.sin(yaw),
        origin[1] + y,
        origin[2] - x * Math.sin(yaw) + z * Math.cos(yaw),
      ];
      panel(shadow, [width + 0.18, height + 0.19, 0.10], at(0, 0, 0.055), yaw);
      panel(fadedBlue, [width + 0.32, 0.15, 0.25], at(0, -height / 2 - 0.1, 0.08), yaw);
      panel(coldConcrete, [width + 0.26, 0.13, 0.21], at(0, height / 2 + 0.09, 0.08), yaw);
      const section = width / count;
      for (let i = 0; i < count; i++) {
        t.part(i === lit ? this.glass : darkGlass,
          new THREE.PlaneGeometry(section - 0.064, height), at((i + 0.5) * section - width / 2, 0, 0.115), 0, yaw);
      }
    };
    windowBand([0.44, 2.69, 3.48], 0, 4.14, 1.63, 4, 1);
    windowBand([3.48, 2.6, -0.92], halfPi, 4.06, 1.45, 4, 2);
    windowBand([0.32, 2.46, -3.48], Math.PI, 4.54, 1.43, 4, 0);
    panel(shadow, [2.91, 0.64, 0.086], [0.88, -2.87, 3.5]);
    for (const y of [-3.06, -2.92, -2.78]) panel(blueGray, [2.75, 0.047, 0.105], [0.88, y, 3.55]);

    // The raised side room sits on one intact corbel and a repaired steel brace.
    panel(fadedBlue, [2.9, 2.73, 3.61], [-4.78, 2.36, 0.37]);
    panel(blueGray, [2.94, 0.57, 3.64], [-4.78, 1.31, 0.37]);
    panel(chalk, [3.22, 0.28, 3.94], [-4.86, 3.84, 0.37]);
    windowBand([-4.67, 2.65, 2.177], 0, 2.56, 1.25, 3, 1);
    windowBand([-6.231, 2.65, 0.31], -halfPi, 3.05, 1.25, 3, 0);
    windowBand([-4.73, 2.65, -1.439], Math.PI, 2.54, 1.25, 3, -1);

    const catwalk = castSlab([
      [-6.7, -1.78], [-3.45, -1.78], [-3.45, 3.78], [-5.4, 3.78],
      [-5.67, 3.58], [-5.98, 3.61], [-6.11, 3.38], [-6.57, 3.23], [-6.7, 2.91],
    ], 0.31);
    t.part(cladding, coat(catwalk, coldConcrete), [0, 0.68, 0]);
    panel(chalk, [0.46, 0.47, 4.71], [-3.63, 0.64, 0.68]);
    t.beam(steel, 0.24, [-3.49, -1.54, -1.12], [-6.48, 0.69, -1.12]);
    t.beam(steel, 0.24, [-3.49, -1.54, 2.65], [-6.48, 0.69, 2.65]);
    for (const z of [-1.56, -0.18, 1.17, 2.71]) panel(blueGray, [0.095, 0.89, 0.095], [-6.58, 1.42, z]);
    for (const x of [-5.24, -4.38, -3.55]) panel(blueGray, [0.095, 0.89, 0.095], [x, 1.42, 3.66]);
    panel(blueGray, [0.086, 0.074, 4.38], [-6.58, 1.42, 0.57]);
    panel(yellow, [0.088, 0.088, 4.38], [-6.58, 1.84, 0.57]);
    panel(blueGray, [1.83, 0.074, 0.086], [-4.4, 1.42, 3.66]);
    panel(yellow, [1.83, 0.088, 0.088], [-4.4, 1.84, 3.66]);

    // Front risers remain visible against the pier. The shorter service return runs under the catwalk.
    for (const [x, y] of [[-2.8, 3.42], [-2.24, 1.88]]) {
      t.part(copper, new THREE.CylinderGeometry(0.146, 0.146, y + 4.8, 10), [x, (y - 4.8) / 2, 3.76]);
      t.part(copper, new THREE.TorusGeometry(0.32, 0.146, 7, 8, halfPi), [x, y, 3.44], 0, -halfPi);
      for (const k of [-4.45, -1.56, 0.18, y - 0.2]) {
        t.part(steel, new THREE.CylinderGeometry(0.194, 0.194, 0.12, 10), [x, k, 3.76]);
      }
    }
    t.part(copper, new THREE.CylinderGeometry(0.12, 0.12, 0.44, 8), [-2.8, -2.53, 3.93], halfPi);
    t.ring(copper, 0.31, 0.053, [-2.8, -2.53, 4.15], 0);
    panel(yellow, [0.57, 0.052, 0.06], [-2.8, -2.53, 4.15]);
    panel(yellow, [0.052, 0.57, 0.06], [-2.8, -2.53, 4.15]);
    t.part(copper, new THREE.CylinderGeometry(0.125, 0.125, 2.36, 10), [-3.61, -0.26, 2.5]);
    t.part(copper, new THREE.TorusGeometry(0.32, 0.125, 7, 8, halfPi), [-3.61, -1.44, 2.82], Math.PI, -halfPi);

    // Chimney lip matches the smoke emitter (33.2, 12.6, -32.2).
    t.part(steel, new THREE.CylinderGeometry(0.47, 0.77, 2.57, 14, 1, true), [2.2, 6.27, 1.8]);
    for (let i = 0; i < 4; i++) t.ring(copper, 0.74 - i * 0.09, 0.094, [2.2, 5.21 + i * 0.78, 1.8]);
    t.part(steel, new THREE.CylinderGeometry(0.64, 0.85, 1.1, 12), [-1.5, 5.54, -1.2]);
    t.part(copper, new THREE.CylinderGeometry(0.08, 0.16, 4, 8), [-1.5, 6.96, -1.2]);
    t.part(blue, new THREE.SphereGeometry(0.22, 10, 6), [-1.5, 9, -1.2]);
    const cups = new Assembly();
    for (let i = 0; i < 3; i++) {
      const angle = i * Math.PI * 2 / 3;
      const at: XYZ = [1.42 * Math.sin(angle), 0, 1.42 * Math.cos(angle)];
      cups.beam(steel, 0.09, [0, 0, 0], at);
      cups.part(this.yellow, new THREE.SphereGeometry(0.33, 8, 6, 0, Math.PI), at, 0, angle + halfPi);
    }
    this.rotor.add(cups.build());
    this.rotor.position.set(-1.5, 8.25, -1.2);
    return t.build().add(this.rotor, outpostGrowth([
      { lip: [1.34, 5.01, 3.75], strip: [2.59, 0.81], yaw: 0, fall: 1.68 },
      { lip: [3.72, 5.01, -1.07], strip: [2.32, 0.61], yaw: halfPi, fall: 1.89 },
      { lip: [-5.28, 3.98, 2.33], strip: [1.89, 0.36], yaw: 0, fall: 1.08 },
      { lip: [-6.66, 0.99, 1.13], strip: [2.62, 0.61], yaw: -halfPi, fall: 1.07 },
    ]));
  }

  private buildMill(): THREE.Group {
    const m = new Assembly();
    const { oxidizedCopper: copper, concretePanel: white, rivetedIron: steel, warmWood: timber } = this.mats;
    m.part(copper, new THREE.CylinderGeometry(0.65, 0.72, 0.9, 12), [0, 0, 0], halfPi);
    m.ring(steel, 1.04, 0.085, [0, 0, -0.21], 0);
    m.part(this.yellow, new THREE.CylinderGeometry(0.32, 0.38, 0.14, 8), [0, 0, 0.47], halfPi);
    for (let i = 0; i < 4; i++) {
      const a = i * halfPi;
      const blade = (mat: THREE.Material, w: number, h: number, y: number, z: number, offset = 0) => {
        m.part(mat, new THREE.BoxGeometry(w, h, 0.12), [
          offset * Math.cos(a) - y * Math.sin(a), y * Math.cos(a) + offset * Math.sin(a), z,
        ], 0, 0, a);
      };
      blade(timber, 0.23, 3.63, 1.92, -0.1);
      blade(white, 0.93, 2.62, 2.44, 0.04, 0.24);
      blade(this.yellow, 0.96, 0.41, 3.43, 0.12, 0.24);
      blade(steel, 0.09, 3.16, 2.16, 0.13, -0.2);
    }
    return m.build();
  }

  private buildAerie(): THREE.Group {
    const hull = new Assembly();
    const { warmWood: wood, rivetedIron: steel, oxidizedCopper: copper, concretePanel: white } = this.mats;
    const plasma = this.mats.rhodesBeaconCyan.clone();
    plasma.emissiveIntensity = 2.35;
    hull.box(white, [11, 1.2, 11], [0, 0, 0]);
    hull.box(wood, [8.5, 0.03, 4.2], [0, 0.606, 2.5]);
    hull.box(steel, [10.8, 0.53, 10.8], [0, -0.85, 0]);
    hull.part(steel, new THREE.CylinderGeometry(5, 1.45, 3.45, 8), [0, -2.72, 0]);
    hull.ring(copper, 4.64, 0.24, [0, -1.39, 0]);
    hull.ring(copper, 1.6, 0.2, [0, -4.23, 0]);
    hull.part(plasma, new THREE.CylinderGeometry(1.3, 0.26, 1.4, 8), [0, -5, 0]);
    hull.part(stencil('07', 'AERIE', '#38bdf8'), new THREE.PlaneGeometry(3.8, 0.95), [0, 0, 5.51]);

    // Four outboard pods hang clear of the hull.
    for (const x of [-4.42, 4.42]) {
      for (const z of [-4.42, 4.42]) {
        hull.part(steel, new THREE.CylinderGeometry(0.88, 0.62, 1.6, 10), [x, -1.9, z]);
        hull.part(white, new THREE.CylinderGeometry(0.78, 0.7, 0.49, 10), [x, -2.05, z]);
        hull.ring(copper, 0.78, 0.14, [x, -1.62, z]);
        hull.ring(this.yellow, 0.64, 0.1, [x, -2.52, z]);
        hull.part(plasma, new THREE.CylinderGeometry(0.56, 0.22, 0.94, 10), [x, -3.13, z]);
      }
      for (const z of [-5.52, 5.52]) {
        hull.box(steel, [2.2, 0.8, 0.15], [x * 0.83, 0, z]);
        for (const d of [-0.66, 0, 0.66]) hull.box(this.mats.nightWindowWarm, [0.55, 0.45, 0.18], [x * 0.83 + d, 0, z]);
      }
    }

    // Suspended service deck and cable derrick.
    hull.box(wood, [1.56, 0.18, 7.7], [6.15, -0.5, -0.8]);
    for (let i = 0; i <= 5; i++) {
      const z = -4.5 + i * 1.48;
      hull.box(steel, [0.1, 1.13, 0.1], [6.84, 0.13, z]);
      hull.beam(steel, 0.15, [4.5, -1.64, z], [6.83, -0.57, z]);
    }
    hull.box(this.yellow, [0.1, 0.1, 7.54], [6.84, 0.68, -0.8]);
    hull.box(steel, [0.56, 5.8, 0.61], [5.54, 2.29, -2.3]);
    hull.box(this.yellow, [5.5, 0.42, 0.4], [7.22, 4.67, -2.3]);
    hull.beam(steel, 0.18, [5.54, 1, -2.3], [8.52, 4.58, -2.3]);
    hull.box(steel, [0.079, 3.85, 0.079], [9.55, 2.77, -2.3]);
    hull.ring(copper, 0.32, 0.084, [9.55, 0.54, -2.3], 0);
    hull.box(plasma, [0.31, 0.43, 0.31], [5.54, 5.34, -2.3]);

    // Offset monitoring pod, with its sill cantilevered over the overflow pipe.
    hull.part(steel, new THREE.CylinderGeometry(1.34, 1.04, 3.5, 10), [-5.88, 0.84, 2.4]);
    hull.part(white, new THREE.CylinderGeometry(1.4, 1.22, 1.28, 10), [-5.88, 0.86, 2.4]);
    hull.part(copper, new THREE.CylinderGeometry(0.52, 1.55, 0.72, 10), [-5.88, 2.76, 2.4]);
    for (let i = 0; i < 10; i++) {
      const a = (i + 0.5) * Math.PI / 5;
      hull.box(this.mats.nightWindowWarm, [0.57, 0.49, 0.09],
        [-5.88 + 1.25 * Math.sin(a), 1.94, 2.4 + 1.25 * Math.cos(a)], a);
    }
    hull.box(steel, [1.22, 0.68, 1.07], [-5.81, -0.77, 2.4]);
    hull.ring(copper, 0.42, 0.1, [-6, -1.16, 2.4]);

    const wheel = new Assembly();
    wheel.ring(copper, 3.78, 0.14, [0, 0, 0]);
    wheel.ring(plasma, 3.95, 0.061, [0, 0, 0]);
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      const at = (r: number, y: number): XYZ => [r * Math.sin(a), y, r * Math.cos(a)];
      wheel.box(steel, [0.64, 0.52, 0.87], at(3.78, 0), a);
      wheel.box(plasma, [0.43, 0.32, 0.49], at(4, -0.14), a);
      wheel.beam(steel, 0.12, at(1.94, 0), at(3.74, 0));
    }
    this.stabilizer.add(wheel.build());
    this.stabilizer.position.y = -3.53;
    return hull.build().add(this.stabilizer, this.makeCascade());
  }

  /** A single stream of billboard droplets stretches with gravity, then fans into drifting mist. */
  private makeCascade(): THREE.Mesh {
    const geo = new THREE.InstancedBufferGeometry();
    const plane = new THREE.PlaneGeometry(1, 1);
    geo.setIndex(plane.index);
    geo.setAttribute('position', plane.attributes.position);
    geo.setAttribute('uv', plane.attributes.uv);
    geo.instanceCount = 150;
    const seeds = new Float32Array(geo.instanceCount * 3);
    for (let i = 0; i < geo.instanceCount; i++) {
      const angle = i * 2.39996;
      seeds.set([i / geo.instanceCount, Math.sin(angle), Math.cos(angle)], 3 * i);
    }
    geo.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 3));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -4.5, 0), 7);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { time: this.fallTime },
      vertexShader: `
        attribute vec3 seed;
        uniform float time;
        varying vec2 coord;
        varying float opacity;
        void main() {
          float t = fract(seed.x + time * 0.61);
          float mist = smoothstep(0.46, 0.99, t);
          float r = (0.19 + mist * 1.13) * (0.77 + 0.23 * sin(seed.x * 19.0));
          vec3 center = vec3(seed.y * r - 0.84 * t + mist * 1.3, -1.8 * t - 7.8 * t * t, seed.z * r);
          vec4 p = modelViewMatrix * vec4(center, 1.0);
          p.xy += position.xy * mix(vec2(0.17, 0.64 + t), vec2(1.63), mist);
          gl_Position = projectionMatrix * p;
          coord = uv * 2.0 - 1.0;
          opacity = mix(0.53, 0.16, mist) * (1.0 - smoothstep(0.66, 1.0, t));
          // Fade large nearby sprays before their source leaves the frame.
          float edge = abs(gl_Position.x) / max(.01, gl_Position.w);
          opacity *= 1. - smoothstep(.77, .96, edge);
        }
      `,
      fragmentShader: `
        varying vec2 coord;
        varying float opacity;
        void main() {
          float soft = 1.0 - smoothstep(0.06, 1.0, dot(coord, coord));
          gl_FragColor = vec4(0.41, 0.86, 1.0, soft * opacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    const cascade = new THREE.Mesh(geo, mat);
    cascade.position.set(-6, -1.12, 2.4);
    return cascade;
  }

  private buildTurret(): THREE.Group {
    const body = new Assembly();
    // Physics applies status tints recursively, so this combat unit must own its paint.
    const steel = this.mats.rivetedIron.clone();
    const white = this.mats.concretePanel.clone();
    finishSurface(steel, 'steel');
    finishSurface(white, 'concrete');
    const caution = this.mats.hazardYellow.clone();
    for (const mat of [steel, white, caution, this.lens]) this.casingPalette.set(mat, mat.color.clone());
    const number = stencil('05', 'ECHO', '#fa6477');
    body.box(steel, [2.2, 2.2, 2.2], [0, 0, 0]);
    body.box(caution, [2.32, 0.29, 2.32], [0, -0.71, 0]);
    for (const sign of [-1, 1]) {
      body.box(white, [2.03, 1.31, 0.12], [0, 0.27, sign * 1.14]);
      body.part(number, new THREE.PlaneGeometry(1.84, 0.46), [0, 0.44, sign * 1.21], 0, sign < 0 ? Math.PI : 0);
      for (let i = 0; i < 5; i++) body.box(steel, [0.12, 0.22, 0.1], [i * 0.27 - 0.54, -0.13, sign * 1.2]);
    }
    // Face the playfield (+X) with the lens outside the casing.
    body.part(white, new THREE.CylinderGeometry(0.79, 0.85, 0.2, 12), [1.13, 0.24, 0], 0, 0, -halfPi);
    body.part(steel, new THREE.CylinderGeometry(0.66, 0.66, 0.14, 12), [1.22, 0.24, 0], 0, 0, -halfPi);
    body.part(this.lens, new THREE.SphereGeometry(0.41, 16, 10).scale(0.52, 1, 1), [1.28, 0.24, 0]);
    const dial = new Assembly();
    for (let i = 0; i < 4; i++) {
      dial.part(this.lens, new THREE.TorusGeometry(0.555, 0.043, 5, 8, 1.13), [0, 0, 0], 0, 0, halfPi * i);
    }
    this.reticle.add(dial.build());
    this.reticle.position.set(1.32, 0.24, 0);
    this.reticle.rotation.y = halfPi;
    return body.build().add(this.reticle);
  }

  reset(hp: number): void {
    this.lastHp = hp;
    this.impact = 0;
    for (const [mat, color] of this.casingPalette) mat.color.copy(color);
    this.lens.emissive.setHex(0xff1e42);
    this.lens.emissiveIntensity = 1.2;
    this.reticle.visible = true;
    this.mill.rotation.z = 0;
  }

  animate(dt: number, title: boolean): void {
    this.glass.emissiveIntensity = Math.max(0, this.mats.nightWindowWarm.emissiveIntensity - 0.066) * 1.24;
    this.rotor.rotation.y += dt * 2.2;
    this.stabilizer.rotation.y += dt * 0.74;
    this.fallTime.value += dt;
    // Rapier drives the mill once play begins.
    if (title) this.mill.rotation.z += dt * 0.45;
  }

  updateTurret(dt: number, hp: number, active: boolean, charge: number): void {
    this.impact = !active ? 0 : hp < this.lastHp ? 1 : Math.max(0, this.impact - dt * 6.5);
    this.lastHp = hp;
    this.reticle.visible = active;
    if (active) {
      // PhysicsWorld sets a common base tint on all child meshes after status effects.
      for (const [mat, color] of this.casingPalette) mat.color.copy(color);
      this.reticle.rotation.z += dt * (0.74 + charge * charge * 6);
    }
    this.lens.emissive.setRGB(1, 0.014 + this.impact * 0.85, 0.064 + this.impact * 0.52);
    this.lens.emissiveIntensity = active ? 0.64 + charge * charge * 2.24 + this.impact : 0.04;
  }
}
