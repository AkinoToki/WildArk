import * as THREE from 'three';
import type { PhysicsWorld } from '../../physics/PhysicsWorld';
import type { FactoryState, MachineKind, PlacedMachine } from '../sim/factory';
import { WORLD_CONFIG } from '../sim/types';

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
  private lastSignature = '';

  constructor(private readonly physics: PhysicsWorld) {
    this.root.name = 'recovery_s2_factory_yard';
    this.root.add(this.machineGroup);
  }

  public mount(factory: FactoryState): void {
    this.physics.scene.remove(this.root);
    this.root.clear();
    this.machineGroup.clear();
    this.handles.clear();
    this.lastSignature = '';

    const origin = WORLD_CONFIG.yard.factoryOrigin;
    const padMat = mat(0x636c73, 0.92, 0.08);
    const hazardMat = mat(0xeab308, 0.45, 0.2);
    const terminalMat = mat(0x272d33, 0.65, 0.45);
    const screenMat = mat(0x38bdf8, 0.2, 0.1, 0x0ea5e9, 0.85);

    // 12x12 m Concrete Expansion Slab + Perimeter Frame
    const slab = new THREE.Mesh(new THREE.PlaneGeometry(12.2, 12.2), padMat);
    slab.rotation.x = -Math.PI / 2;
    slab.position.set(origin.x + 6, 0.018, origin.z + 6);
    slab.receiveShadow = true;
    this.root.add(slab);

    // Subtle 1m build grid lines
    const grid = new THREE.GridHelper(12, 12, 0x94a3b8, 0x475569);
    grid.position.set(origin.x + 6, 0.025, origin.z + 6);
    this.root.add(grid);

    // Yellow hazard border bars on North & South
    for (const dz of [0, 12]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.04, 0.14), hazardMat);
      bar.position.set(origin.x + 6, 0.024, origin.z + dz);
      this.root.add(bar);
    }

    // S2 Factory Control Terminal at the SE corner (48.8, 0, -1.2)
    const term = new THREE.Group();
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.35, 0.48), terminalMat);
    post.position.y = 0.675;
    post.castShadow = true;
    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.36, 0.08), screenMat);
    screen.position.set(0, 1.08, 0.24);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.1, 0.54), hazardMat);
    cap.position.y = 1.38;
    term.add(post, screen, cap);
    term.position.set(origin.x + 10.8, 0, origin.z + 10.8);
    this.root.add(term);
    this.physics.addStaticBox(
      new THREE.Vector3(origin.x + 10.8, 0.72, origin.z + 10.8),
      new THREE.Vector3(0.38, 0.72, 0.3),
      new THREE.Group(),
      'S2 自动化调度终端'
    );

    this.root.add(this.machineGroup);
    this.physics.scene.add(this.root);
    this.syncMachines(factory);
  }

  private syncMachines(factory: FactoryState): void {
    const sig = factory.machines
      .map((m) => `${m.id}:${m.kind}:${m.gx},${m.gz}:${m.rot}`)
      .join('|');
    if (sig === this.lastSignature) return;
    this.lastSignature = sig;

    this.machineGroup.clear();
    this.handles.clear();

    const origin = WORLD_CONFIG.yard.factoryOrigin;
    for (const m of factory.machines) {
      const handle = this.buildMachineMesh(m.kind);
      handle.group.position.set(origin.x + m.gx + 0.5, 0, origin.z + m.gz + 0.5);
      handle.group.rotation.y = -(m.rot * Math.PI) / 180;
      this.machineGroup.add(handle.group);
      this.handles.set(m.id, handle);
    }
  }

  private buildMachineMesh(kind: MachineKind): MachineMeshHandle {
    const group = new THREE.Group();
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
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.5, 0.92), hazardMat);
      frame.position.y = 0.75;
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

    if (kind !== 'belt') {
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.22), ledMat);
      led.position.y = 1.78;
      group.add(led);
    }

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
        m.status === 'OUTPUT_FULL';
      const hex = fault ? 0xf43f5e : m.status === 'RUNNING' ? 0x4ade80 : 0xfacc15;
      h.ledMat.color.setHex(hex);
      h.ledMat.emissive.setHex(hex);

      if (h.rotor && m.status === 'RUNNING') {
        h.rotor.rotation.y += dt * 6.5;
      }
      if (h.parcel) {
        const active = factory.diagnosis.code === 'NOMINAL' || factory.allocatedW > 0;
        h.parcel.visible = active;
        if (active) {
          h.parcel.position.z = ((time * 1.1) % 1) - 0.5;
        }
      }
      if (h.fillBar && m.kind === 'tailBin') {
        const ratio = Math.max(0.02, factory.buffers.tailings / Math.max(1, factory.tailBinCap));
        h.fillBar.scale.y = ratio;
        h.fillBar.position.y = 0.08 + 0.44 * ratio;
      }
    }
  }
}
