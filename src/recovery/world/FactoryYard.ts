import * as THREE from 'three';
import type { PhysicsWorld } from '../../physics/PhysicsWorld';
import { finishSurface } from '../../visuals/SurfaceFinish';
import {
  FACTORY_CONFIG,
  isCellInBounds,
  type FactoryState,
  type MachineKind,
  type RotationStep,
} from '../sim/factory';
import { traceFactory } from '../sim/factoryNetwork';
import { addFactorySign } from './YardFinish';
import { WORLD_CONFIG } from '../sim/types';

const ORIGIN = WORLD_CONFIG.yard.factoryOrigin;
const { gridWidth: WIDTH, gridHeight: HEIGHT } = FACTORY_CONFIG;
const FLOOR = ORIGIN.y + 0.025;
const GRID_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), -FLOOR);
export const FACTORY_TERMINAL = {
  x: ORIGIN.x + WIDTH + 0.7, y: ORIGIN.y, z: ORIGIN.z + HEIGHT - 1.2,
};

export interface FactoryCell {
  gx: number;
  gz: number;
}

interface FactoryCursor extends FactoryCell {
  color: number;
  kind?: MachineKind;
  rot?: RotationStep;
  occupied: boolean;
}

// 0° faces north (-Z). Placed machines and the editor ghost use the same transform.
const ARROW_Y: Partial<Record<MachineKind, number>> = {
  drill: 1.91, mill: 1.91, wash: 1.91, furnace: 2.06, belt: 0.63,
};
const arrow = new THREE.Shape()
  .moveTo(-0.075, -0.32).lineTo(0.075, -0.32).lineTo(0.075, 0.09)
  .lineTo(0.21, 0.09).lineTo(0, 0.37).lineTo(-0.21, 0.09).lineTo(-0.075, 0.09);
const ARROW = new THREE.ShapeGeometry(arrow).rotateX(-Math.PI / 2);

function releaseMachine(group: THREE.Group, preserve?: THREE.Material): void {
  group.removeFromParent();
  const materials = new Set<THREE.Material>();
  group.traverse((part) => {
    if (part instanceof THREE.Mesh) {
      part.geometry.dispose();
      if (part.material !== preserve) materials.add(part.material);
    }
  });
  for (const material of materials) material.dispose();
}

function mat(
  color: number,
  roughness: number,
  metalness: number,
  emissive = 0x000000,
  emissiveIntensity = 0
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive,
    emissiveIntensity,
  });
}

interface MachineMeshHandle {
  group: THREE.Group;
  ledMat: THREE.MeshStandardMaterial;
  rotor?: THREE.Object3D;
  parcel?: THREE.Object3D;
  fillBar?: THREE.Mesh;
}

/**
 * 3D 12x12 m S2 Industrial Expansion Pad at x ∈ [38, 50], z ∈ [-12, 0], y = 0.
 * Dynamically renders placed S2 machines (drill, mill, washer, furnace, pump, brickPress,
 * tailBin, outBin, belts) with real status LEDs, spinning augers, and moving belt parcels.
 */
export class FactoryYard {
  private readonly root = new THREE.Group();
  private readonly machineGroup = new THREE.Group();
  private readonly handles = new Map<string, MachineMeshHandle>();
  private readonly cellByMesh = new Map<THREE.Object3D, FactoryCell>();
  private readonly editor = new THREE.Group();
  private readonly terminal = new THREE.Group();
  private readonly cursor = new THREE.Group();
  private readonly cursorTint = new THREE.MeshBasicMaterial({
    transparent: true, opacity: 0.4, depthWrite: false, toneMapped: false,
  });
  private readonly outline = new THREE.LineBasicMaterial({
    depthTest: false, depthWrite: false, toneMapped: false,
  });
  private readonly ghostTint = new THREE.MeshBasicMaterial({
    transparent: true, opacity: 0.46, depthWrite: false, toneMapped: false,
  });
  private readonly heading = new THREE.Mesh(ARROW, new THREE.MeshBasicMaterial({
    depthWrite: false, depthTest: false, toneMapped: false,
  }));
  private readonly directions = new THREE.InstancedMesh(
    ARROW, new THREE.MeshBasicMaterial({ toneMapped: false }), WIDTH * HEIGHT,
  );
  private readonly pipes = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 0.09, 0.13),
    new THREE.MeshStandardMaterial({ metalness: 0.24, roughness: 0.55 }),
    WIDTH * HEIGHT,
  );
  private readonly intersection = new THREE.Vector3();
  private ghost?: THREE.Group;
  private lastSignature = '';

  constructor(private readonly physics: PhysicsWorld) {
    this.root.name = 'recovery_s2_factory_yard';
    this.editor.visible = this.cursor.visible = false;
    const grid = new THREE.GridHelper(WIDTH, WIDTH, 0xcaf8ff, 0x9ae1e4);
    grid.position.set(ORIGIN.x + WIDTH / 2, FLOOR + 0.007, ORIGIN.z + HEIGHT / 2);
    grid.scale.z = HEIGHT / WIDTH;
    grid.material.transparent = true;
    grid.material.opacity = 0.59;
    grid.material.depthWrite = false;
    const tile = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), this.cursorTint);
    tile.rotation.x = -Math.PI / 2;
    const border = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-0.48, 0, -0.48), new THREE.Vector3(-0.48, 0, 0.48),
        new THREE.Vector3(0.48, 0, 0.48), new THREE.Vector3(0.48, 0, -0.48),
      ]),
      this.outline,
    );
    border.renderOrder = 8;
    this.heading.renderOrder = 9;
    this.cursor.add(tile, border, this.heading);
    this.directions.count = 0;
    this.directions.frustumCulled = false;
    this.editor.add(grid, this.directions, this.cursor);
    this.buildPad();
    this.pipes.count = 0;
    this.pipes.frustumCulled = false;
    this.root.add(this.machineGroup, this.editor, this.terminal, this.pipes);
  }

  private buildPad(): void {
    const origin = ORIGIN;
    const padMat = mat(0x636c73, 0.92, 0.08);
    finishSurface(padMat, 'concrete');
    const hazardMat = mat(0xeab308, 0.45, 0.2);
    const terminalMat = mat(0x272d33, 0.65, 0.45);
    const screenMat = mat(0x38bdf8, 0.2, 0.1, 0x0ea5e9, 0.85);

    // 12x12 m Concrete Expansion Slab + Perimeter Frame
    const slab = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH + 0.2, HEIGHT + 0.2), padMat);
    slab.rotation.x = -Math.PI / 2;
    slab.position.set(origin.x + WIDTH / 2, FLOOR - 0.007, origin.z + HEIGHT / 2);
    slab.receiveShadow = true;
    this.root.add(slab);

    // Subtle 1m build grid lines
    const grid = new THREE.GridHelper(WIDTH, WIDTH, 0x94a3b8, 0x475569);
    grid.position.set(origin.x + WIDTH / 2, FLOOR, origin.z + HEIGHT / 2);
    grid.scale.z = HEIGHT / WIDTH;
    this.root.add(grid);

    // Yellow hazard border bars on North & South
    for (const dz of [0, HEIGHT]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(WIDTH + 0.2, 0.04, 0.14), hazardMat);
      bar.position.set(origin.x + WIDTH / 2, FLOOR, origin.z + dz);
      this.root.add(bar);
    }

    // Keep the terminal entirely outside the grid so all 144 cells are usable.
    const term = this.terminal;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.35, 0.48), terminalMat);
    post.position.y = 0.675;
    post.castShadow = true;
    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.36, 0.08), screenMat);
    screen.position.set(0, 1.08, 0.24);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.1, 0.54), hazardMat);
    cap.position.y = 1.38;
    term.add(post, screen, cap);
    addFactorySign(term);
    term.position.copy(FACTORY_TERMINAL);
  }

  public mount(factory: FactoryState): void {
    const { x, y, z } = FACTORY_TERMINAL;
    this.physics.addStaticBox(
      new THREE.Vector3(x, y + 0.72, z),
      new THREE.Vector3(0.38, 0.72, 0.3),
      new THREE.Group(),
      'S2 自动化调度终端'
    );

    this.physics.scene.add(this.root);
    this.update(factory, 0, 0);
  }

  private syncMachines(factory: FactoryState): void {
    const sig = factory.machines
      .map((m) => `${m.id}:${m.kind}:${m.gx},${m.gz}:${m.rot}`)
      .join('|');
    if (sig === this.lastSignature) return;
    this.lastSignature = sig;

    const kinds = new Map(factory.machines.map((m) => [m.id, m.kind]));
    for (const [id, handle] of this.handles) {
      if (kinds.get(id) === handle.group.name) continue;
      this.handles.delete(id);
      this.cellByMesh.delete(handle.group);
      releaseMachine(handle.group);
    }

    // Follow the simulation's actual pairings, including gaps in custom layouts.
    const network = traceFactory(factory);
    const lineById = new Map<string, number>();
    network.groups.forEach((line, i) => {
      for (const m of line.members) lineById.set(m.id, i);
    });
    const transform = new THREE.Object3D();
    const tint = new THREE.Color();
    let arrowCount = 0;
    for (const m of factory.machines) {
      let handle = this.handles.get(m.id);
      if (!handle) {
        handle = this.buildMachineMesh(m.kind);
        this.machineGroup.add(handle.group);
        this.handles.set(m.id, handle);
      }
      const { group } = handle;
      group.position.set(ORIGIN.x + m.gx + 0.5, ORIGIN.y, ORIGIN.z + m.gz + 0.5);
      group.rotation.y = -THREE.MathUtils.degToRad(m.rot);
      this.cellByMesh.set(group, { gx: m.gx, gz: m.gz });
      const height = ARROW_Y[m.kind];
      if (height === undefined) continue;
      transform.position.copy(group.position);
      transform.position.y += height;
      transform.rotation.y = group.rotation.y;
      transform.scale.setScalar(0.82);
      transform.updateMatrix();
      this.directions.setMatrixAt(arrowCount, transform.matrix);
      const line = lineById.get(m.id);
      this.directions.setColorAt(arrowCount++, tint.setHex(
        line === undefined ? 0xffbabd : line % 2 === 0 ? 0x82ffde : 0xffd589,
      ));
    }
    this.directions.count = arrowCount;
    this.directions.instanceMatrix.needsUpdate = true;
    if (this.directions.instanceColor) this.directions.instanceColor.needsUpdate = true;
    // One draw call for all exposed pipe runs. Water is blue, tailings amber.
    let pipeCount = 0;
    transform.scale.set(1, 1, 1);
    for (const m of factory.machines) {
      const peers = m.kind === 'wash' ? [network.water.get(m), network.tails.get(m)]
        : m.kind === 'tailBin' ? [network.presses.get(m)] : [];
      for (const peer of peers) {
        if (!peer) continue;
        const dx = peer.gx - m.gx;
        const dz = peer.gz - m.gz;
        transform.position.set(ORIGIN.x + m.gx + 0.5 + dx / 2, FLOOR + 0.08, ORIGIN.z + m.gz + 0.5 + dz / 2);
        transform.rotation.y = dx ? 0 : Math.PI / 2;
        transform.scale.x = Math.abs(dx || dz);
        transform.updateMatrix();
        this.pipes.setMatrixAt(pipeCount, transform.matrix);
        this.pipes.setColorAt(pipeCount++, tint.setHex(peer.kind === 'waterPump' ? 0x22bfe4 : 0xe2a248));
      }
    }
    this.pipes.count = pipeCount;
    this.pipes.instanceMatrix.needsUpdate = true;
    if (this.pipes.instanceColor) this.pipes.instanceColor.needsUpdate = true;
    this.machineGroup.updateWorldMatrix(true, true);
  }

  public setEditorActive(active: boolean): void {
    this.editor.visible = active;
    this.terminal.visible = !active;
    if (!active) this.setEditorCursor(null);
  }

  /** Use the floor to place behind tall devices, their full silhouette to select them. */
  public pickEditorCell(raycaster: THREE.Raycaster, pickMesh: boolean): FactoryCell | null {
    if (pickMesh) {
      const hit = raycaster.intersectObjects(this.machineGroup.children, true)[0];
      const parent = hit?.object.parent;
      const cell = parent && this.cellByMesh.get(parent);
      if (cell) return cell;
    }
    const hit = raycaster.ray.intersectPlane(GRID_PLANE, this.intersection);
    if (!hit) return null;
    const gx = Math.floor(hit.x - ORIGIN.x);
    const gz = Math.floor(hit.z - ORIGIN.z);
    return isCellInBounds(gx, gz) ? { gx, gz } : null;
  }

  public setEditorCursor(cell: FactoryCursor | null): void {
    this.cursor.visible = !!cell;
    if (!cell) return;
    const { gx, gz, color, kind, rot } = cell;
    this.cursor.position.set(ORIGIN.x + gx + 0.5, FLOOR + 0.014, ORIGIN.z + gz + 0.5);
    this.cursorTint.color.setHex(color);
    this.cursorTint.depthTest = !cell.occupied;
    this.cursorTint.opacity = cell.occupied ? 0.24 : 0.48;
    this.outline.color.setHex(color);
    this.heading.visible = rot !== undefined;
    this.heading.rotation.y = -THREE.MathUtils.degToRad(rot ?? 0);
    this.heading.position.y = kind === 'belt' ? 0.65 : 2.04;
    this.heading.material.color.setHex(color);
    this.ghostTint.color.setHex(color);
    if (kind && this.ghost?.name !== kind) {
      if (this.ghost) releaseMachine(this.ghost, this.ghostTint);
      const { group } = this.buildMachineMesh(kind);
      group.traverse((part) => {
        if (part instanceof THREE.Mesh) {
          part.material.dispose();
          part.material = this.ghostTint;
        }
      });
      this.cursor.add(group);
      this.ghost = group;
    }
    if (this.ghost) {
      this.ghost.visible = !!kind;
      this.ghost.rotation.y = this.heading.rotation.y;
    }
  }

  private buildMachineMesh(kind: MachineKind): MachineMeshHandle {
    const group = new THREE.Group();
    group.name = kind;
    const baseMat = mat(0x283038, 0.7, 0.45);
    const panelMat = mat(0xd3dadf, 0.55, 0.25);
    const hazardMat = mat(0xeab308, 0.42, 0.2);
    const ledMat = mat(0x38bdf8, 0.2, 0.1, 0x38bdf8, 0.85);

    let rotor: THREE.Object3D | undefined;
    let parcel: THREE.Object3D | undefined;
    let fillBar: THREE.Mesh | undefined;

    if (kind === 'belt') {
      const bed = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.24, 0.98), baseMat);
      bed.position.y = 0.28;
      const track = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.05, 0.96), mat(0x1f2937, 0.85, 0.15));
      track.position.y = 0.42;
      parcel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.24), mat(0xb4533c, 0.55, 0.3));
      parcel.position.set(0, 0.52, 0);
      group.add(bed, track, parcel);
    } else if (kind === 'drill') {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.34, 0.92), hazardMat);
      frame.position.y = 1.33;
      for (const x of [-0.38, 0.38]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.2, 0.4), baseMat);
        post.position.set(x, 0.6, 0);
        group.add(post);
      }
      rotor = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.95, 6), panelMat);
      rotor.rotation.x = Math.PI;
      rotor.position.y = 0.55;
      group.add(frame, rotor);
    } else if (kind === 'mill') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.94, 1.15, 0.94), baseMat);
      body.position.y = 0.575;
      const hopper = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.36, 0.78), panelMat);
      hopper.position.y = 1.3;
      rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.7, 8), hazardMat);
      rotor.rotation.z = Math.PI / 2;
      rotor.position.y = 1.05;
      group.add(body, hopper, rotor);
    } else if (kind === 'wash') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.94, 1.15, 0.94), mat(0x2d4e5e, 0.52, 0.35));
      body.position.y = 0.575;
      const tank = new THREE.Mesh(
        new THREE.CylinderGeometry(0.36, 0.36, 0.65, 12),
        mat(0x38bdf8, 0.2, 0.15, 0x0284c7, 0.45)
      );
      tank.position.y = 1.45;
      group.add(body, tank);
    } else if (kind === 'furnace') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.94, 1.35, 0.94), baseMat);
      body.position.y = 0.675;
      const core = new THREE.Mesh(
        new THREE.BoxGeometry(0.54, 0.48, 0.98),
        mat(0xf97316, 0.3, 0.1, 0xf97316, 0.85)
      );
      core.position.y = 0.75;
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.65, 10), panelMat);
      stack.position.y = 1.65;
      group.add(body, core, stack);
    } else if (kind === 'waterPump') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.85, 0.86), panelMat);
      body.position.y = 0.425;
      rotor = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.1, 0.14), mat(0x0ea5e9, 0.3, 0.4));
      rotor.position.y = 0.95;
      group.add(body, rotor);
    } else if (kind === 'brickPress') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.1, 0.92), baseMat);
      body.position.y = 0.55;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.32, 0.76), hazardMat);
      head.position.y = 1.26;
      group.add(body, head);
    } else if (kind === 'tailBin') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.0, 0.9), mat(0x57534e, 0.85, 0.15));
      body.position.y = 0.5;
      fillBar = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.88, 0.12),
        mat(0xf43f5e, 0.3, 0.1, 0xf43f5e, 0.6)
      );
      fillBar.position.set(0, 0.5, 0.46);
      group.add(body, fillBar);
    } else {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.05, 0.92), panelMat);
      body.position.y = 0.525;
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.18, 0.96), hazardMat);
      band.position.y = 0.9;
      group.add(body, band);
    }

    const size = kind === 'belt' ? 0.11 : 0.22;
    const led = new THREE.Mesh(new THREE.BoxGeometry(size, 0.12, size), ledMat);
    led.position.set(kind === 'belt' ? 0.31 : 0, kind === 'belt' ? 0.43 : 1.78, 0);
    group.add(led);

    return { group, ledMat, rotor, parcel, fillBar };
  }

  public update(factory: FactoryState, dt: number, time: number): void {
    this.syncMachines(factory);

    for (const m of factory.machines) {
      const h = this.handles.get(m.id);
      if (!h) continue;

      const fault =
        m.status === 'TAILINGS_FULL' ||
        m.status === 'POWER_SHED' ||
        m.status === 'NO_WATER' ||
        m.status === 'DISCONNECTED' ||
        m.status === 'SEAM_DEPLETED' ||
        m.status === 'OUTPUT_FULL';
      const hex = m.status === 'DISABLED' ? 0x8697ac : fault ? 0xf43f5e : m.status === 'RUNNING' ? 0x4ade80 : 0xfacc15;
      h.ledMat.color.setHex(hex);
      h.ledMat.emissive.setHex(hex);

      if (h.rotor && m.status === 'RUNNING') {
        h.rotor.rotation.y += dt * 6.5;
      }
      if (h.parcel) {
        const active = m.status === 'RUNNING';
        h.parcel.visible = active;
        if (active) {
          h.parcel.position.z = 0.5 - ((time * 1.1) % 1);
        }
      }
      if (h.fillBar && m.kind === 'tailBin') {
        const ratio = THREE.MathUtils.clamp((m.stock?.tailings ?? 0) / factory.tailBinCap, 0.02, 1);
        h.fillBar.scale.y = ratio;
        h.fillBar.position.y = 0.08 + 0.44 * ratio;
      }
    }
  }
}
