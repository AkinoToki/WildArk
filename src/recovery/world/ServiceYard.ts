import * as THREE from 'three';
import type { PhysicsWorld, SandboxBody } from '../../physics/PhysicsWorld';
import { finishSurface } from '../../visuals/SurfaceFinish';
import { addBenchFinish, disposeYardParts } from './YardFinish';
import { WORLD_CONFIG, type RecoverySnapshot } from '../sim/types';

function stdMat(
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

/**
 * 3D Industrial Service Yard (检修院) built over the flat apron at x ∈ [49.0, 57.2], z ∈ [0.2, 14.4].
 * Visual palette follows Plan §9.3: light-grey panels, charcoal bases, hazard-yellow guards,
 * oxidized copper piping, and crisp cyan gauges. Zero extra point lights.
 */
export class ServiceYard {
  private readonly root = new THREE.Group();
  private readonly obstacles: SandboxBody[] = [];

  // Dynamic visual handles driven exclusively by real sim state
  private benchCoreMat!: THREE.MeshStandardMaterial;
  private benchLedMat!: THREE.MeshStandardMaterial;
  private benchProgressFill!: THREE.Mesh;

  private batteryFill!: THREE.Mesh;
  private batteryLedMat!: THREE.MeshStandardMaterial;
  private crankArm!: THREE.Group;
  private crankSpinVel = 0;

  private tankWaterMesh!: THREE.Mesh;

  private kitSlots: THREE.Mesh[] = [];
  private pumpImpeller!: THREE.Group;
  private pumpValveHandle!: THREE.Mesh;
  private pumpLedMat!: THREE.MeshStandardMaterial;

  private pipeCouplingA!: THREE.Mesh;
  private pipeCouplingB!: THREE.Mesh;
  private pipeWaterMesh!: THREE.Mesh;
  private pipeWaterMat!: THREE.MeshStandardMaterial;
  private cableMat!: THREE.MeshStandardMaterial;

  private soilMat!: THREE.MeshStandardMaterial;
  private gaugeWaterMesh!: THREE.Mesh;
  private sprouts: THREE.Group[] = [];
  private blooms: THREE.Group[] = [];

  private recoveryBeaconMat!: THREE.MeshStandardMaterial;

  constructor(private readonly physics: PhysicsWorld) {
    this.root.name = 'recovery_service_yard';
  }

  private addObstacle(position: THREE.Vector3, half: THREE.Vector3, label: string): void {
    this.obstacles.push(this.physics.addStaticBox(position, half, new THREE.Group(), label));
  }

  public mount(): void {
    this.dispose();
    this.kitSlots = [];
    this.sprouts = [];
    this.blooms = [];

    const yCfg = WORLD_CONFIG.yard;

    const panelMat = stdMat(0xd6dce0, 0.58, 0.25);
    const baseMat = stdMat(0x272d33, 0.72, 0.45);
    const hazardMat = stdMat(0xeab308, 0.42, 0.22);
    const copperMat = stdMat(0x4c8a7d, 0.46, 0.62);
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      roughness: 0.12,
      metalness: 0.1,
      transparent: true,
      opacity: 0.34,
    });

    // 1. Concrete Yard Slab + Yellow Perimeter Trim (visual only, flush on y=0 ground)
    const slab = new THREE.Mesh(
      new THREE.PlaneGeometry(8.4, 14.6),
      stdMat(0x7c8489, 0.9, 0.08)
    );
    finishSurface(slab.material, 'concrete');
    finishSurface(panelMat, 'steel');
    slab.rotation.x = -Math.PI / 2;
    slab.position.set(53.1, 0.014, 7.2);
    slab.receiveShadow = true;
    this.root.add(slab);

    const trimN = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.03, 0.16), hazardMat);
    trimN.position.set(53.1, 0.02, 0.0);
    const trimS = trimN.clone();
    trimS.position.set(53.1, 0.02, 14.4);
    this.root.add(trimN, trimS);

    // 2. Composite Service Bench (复合检修台)
    const benchGroup = new THREE.Group();
    const benchBase = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.9, 1.3), baseMat);
    benchBase.position.y = 0.45;
    benchBase.castShadow = benchBase.receiveShadow = true;
    const benchTop = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.16, 1.4), panelMat);
    benchTop.position.y = 0.98;
    benchTop.castShadow = benchTop.receiveShadow = true;
    const furnaceHood = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.05, 1.1), panelMat);
    furnaceHood.position.set(-0.45, 1.55, 0);
    furnaceHood.castShadow = true;
    this.benchCoreMat = stdMat(0x1f2937, 0.4, 0.2, 0xf97316, 0);
    const furnaceCore = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.52, 0.16), this.benchCoreMat);
    furnaceCore.position.set(-0.45, 1.45, 0.56);
    const pressFrame = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.95, 0.78), hazardMat);
    pressFrame.position.set(0.55, 1.5, 0);
    pressFrame.castShadow = true;
    this.benchLedMat = stdMat(0x38bdf8, 0.25, 0.1, 0x38bdf8, 0.6);
    const benchLed = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.14), this.benchLedMat);
    benchLed.position.set(0.55, 2.06, 0.36);

    // Live 3D progress bar mounted above bench
    const progBg = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.14, 0.08), baseMat);
    progBg.position.set(0, 2.34, 0.48);
    this.benchProgressFill = new THREE.Mesh(
      new THREE.BoxGeometry(1.62, 0.09, 0.1),
      stdMat(0x38bdf8, 0.2, 0.1, 0x38bdf8, 0.9)
    );
    this.benchProgressFill.position.set(0, 2.34, 0.49);
    this.benchProgressFill.scale.x = 0.001;

    benchGroup.add(benchBase, benchTop, furnaceHood, furnaceCore, pressFrame, benchLed, progBg, this.benchProgressFill);
    this.addObstacle(
      new THREE.Vector3(yCfg.bench.x, 1.05, yCfg.bench.z),
      new THREE.Vector3(1.1, 1.05, 0.72),
      '复合检修台'
    );
    benchGroup.position.set(yCfg.bench.x, 0, yCfg.bench.z);
    addBenchFinish(benchGroup);
    this.root.add(benchGroup);

    // 3. Battery Box & Hand Crank (电池箱与手摇充电柄)
    const batGroup = new THREE.Group();
    const batBody = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.45, 1.1), baseMat);
    batBody.position.y = 0.725;
    batBody.castShadow = batBody.receiveShadow = true;
    const batGuard = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.2, 1.16), hazardMat);
    batGuard.position.y = 1.48;
    const batGaugeBg = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.05, 0.08), stdMat(0x0f172a, 0.5, 0.2));
    batGaugeBg.position.set(-0.32, 0.78, 0.56);
    this.batteryFill = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.98, 0.1),
      stdMat(0x22d3ee, 0.2, 0.1, 0x22d3ee, 0.85)
    );
    this.batteryFill.position.set(-0.32, 0.78, 0.57);
    this.batteryLedMat = stdMat(0x4ade80, 0.2, 0.1, 0x4ade80, 0.8);
    const batLed = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.08), this.batteryLedMat);
    batLed.position.set(0.32, 1.24, 0.56);

    // Animated hand-crank assembly on the south/front face
    this.crankArm = new THREE.Group();
    this.crankArm.position.set(0.32, 0.78, 0.58);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.16, 12), panelMat);
    hub.rotation.x = Math.PI / 2;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.08), hazardMat);
    arm.position.y = 0.18;
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.26, 10), baseMat);
    grip.rotation.x = Math.PI / 2;
    grip.position.set(0, 0.36, 0.14);
    this.crankArm.add(hub, arm, grip);

    batGroup.add(batBody, batGuard, batGaugeBg, this.batteryFill, batLed, this.crankArm);
    batGroup.position.set(yCfg.battery.x, 0, yCfg.battery.z);
    this.root.add(batGroup);
    this.addObstacle(
      new THREE.Vector3(yCfg.battery.x, 0.8, yCfg.battery.z),
      new THREE.Vector3(0.72, 0.8, 0.6),
      '检修电池箱'
    );

    // 4. Atmospheric Service Water Tank (常压检修水箱 30,000 mL)
    const tankGroup = new THREE.Group();
    const tankPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.88, 0.3, 18), baseMat);
    tankPedestal.position.y = 0.15;
    const tankShell = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.74, 2.0, 18), glassMat);
    tankShell.position.y = 1.3;
    const tankCap = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.16, 18), panelMat);
    tankCap.position.y = 2.34;
    this.tankWaterMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.66, 0.66, 1.85, 16),
      stdMat(0x0ea5e9, 0.15, 0.1, 0x0284c7, 0.35)
    );
    this.tankWaterMesh.position.y = 1.25;
    tankGroup.add(tankPedestal, tankShell, tankCap, this.tankWaterMesh);
    tankGroup.position.set(yCfg.tank.x, 0, yCfg.tank.z);
    this.root.add(tankGroup);
    this.addObstacle(
      new THREE.Vector3(yCfg.tank.x, 1.2, yCfg.tank.z),
      new THREE.Vector3(0.85, 1.2, 0.85),
      '常压检修水箱'
    );

    // 5. Electric Water Pump (待修水泵)
    const pumpGroup = new THREE.Group();
    const pumpPlinth = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.4, 1.2), baseMat);
    pumpPlinth.position.y = 0.2;
    pumpPlinth.castShadow = pumpPlinth.receiveShadow = true;
    const pumpBody = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.85, 0.9), panelMat);
    pumpBody.position.y = 0.82;
    pumpBody.castShadow = true;

    // Two visible pump-kit mounting slots
    for (const sx of [-0.32, 0.32]) {
      const recess = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.18), baseMat);
      recess.position.set(sx, 0.88, 0.44);
      const kitMesh = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.24), hazardMat);
      kitMesh.position.set(sx, 0.88, 0.48);
      kitMesh.visible = false;
      this.kitSlots.push(kitMesh);
      pumpGroup.add(recess, kitMesh);
    }

    // Rotating impeller wheel on top
    this.pumpImpeller = new THREE.Group();
    this.pumpImpeller.position.set(0, 1.38, 0);
    const hubCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.2, 12), copperMat);
    const bladeA = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.08, 0.12), panelMat);
    const bladeB = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.64), panelMat);
    this.pumpImpeller.add(hubCyl, bladeA, bladeB);

    // Valve wheel on west side facing water intake
    this.pumpValveHandle = new THREE.Mesh(
      new THREE.TorusGeometry(0.22, 0.045, 8, 16),
      stdMat(0xef4444, 0.35, 0.35)
    );
    this.pumpValveHandle.position.set(-0.68, 0.95, 0);
    this.pumpValveHandle.rotation.y = Math.PI / 2;

    this.pumpLedMat = stdMat(0xf59e0b, 0.2, 0.1, 0xf59e0b, 0.8);
    const pumpLed = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.12), this.pumpLedMat);
    pumpLed.position.set(0, 1.32, 0.44);

    // Intake pipe from tank to pump
    const intakePipe = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.6, 12), copperMat);
    intakePipe.rotation.z = Math.PI / 2;
    intakePipe.position.set(-1.15, 0.62, 0);

    pumpGroup.add(pumpPlinth, pumpBody, this.pumpImpeller, this.pumpValveHandle, pumpLed, intakePipe);
    pumpGroup.position.set(yCfg.pump.x, 0, yCfg.pump.z);
    this.root.add(pumpGroup);
    this.addObstacle(
      new THREE.Vector3(yCfg.pump.x, 0.72, yCfg.pump.z),
      new THREE.Vector3(0.78, 0.72, 0.65),
      '检修水泵'
    );

    // 6. Prefabricated Transparent Pipe + Disconnectable Union (Pump z=5.8 -> Seedbed z=12.2)
    const pipeLen = yCfg.seedbed.z - yCfg.pump.z - 1.3; // ~5.1m
    const pipeMidZ = (yCfg.pump.z + yCfg.seedbed.z) / 2;
    const glassPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, pipeLen, 14), glassMat);
    glassPipe.rotation.x = Math.PI / 2;
    glassPipe.position.set(yCfg.pump.x, 0.58, pipeMidZ);

    this.pipeWaterMat = stdMat(0x38bdf8, 0.12, 0.1, 0x0ea5e9, 0.75);
    this.pipeWaterMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, pipeLen - 0.12, 12),
      this.pipeWaterMat
    );
    this.pipeWaterMesh.rotation.x = Math.PI / 2;
    this.pipeWaterMesh.position.set(yCfg.pump.x, 0.58, pipeMidZ);
    this.pipeWaterMesh.visible = false;

    // Disconnectable union collars at pipeUnion position
    const collarGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.26, 14);
    this.pipeCouplingA = new THREE.Mesh(collarGeo, copperMat);
    this.pipeCouplingA.rotation.x = Math.PI / 2;
    this.pipeCouplingA.position.set(yCfg.pipeUnion.x, 0.58, yCfg.pipeUnion.z - 0.16);
    this.pipeCouplingB = new THREE.Mesh(collarGeo, hazardMat);
    this.pipeCouplingB.rotation.x = Math.PI / 2;
    this.pipeCouplingB.position.set(yCfg.pipeUnion.x, 0.58, yCfg.pipeUnion.z + 0.16);

    // Pipe supports
    for (const sz of [yCfg.pump.z + 1.5, yCfg.seedbed.z - 1.5]) {
      const stand = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.54, 0.2), baseMat);
      stand.position.set(yCfg.pump.x, 0.27, sz);
      this.root.add(stand);
    }
    this.root.add(glassPipe, this.pipeWaterMesh, this.pipeCouplingA, this.pipeCouplingB);

    // Power cables (Battery -> Bench, Battery -> Pump)
    this.cableMat = stdMat(0x0ea5e9, 0.35, 0.2, 0x0ea5e9, 0.65);
    const cableBench = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.06, Math.abs(yCfg.battery.z - yCfg.bench.z)),
      this.cableMat
    );
    cableBench.position.set(yCfg.battery.x, 0.04, (yCfg.battery.z + yCfg.bench.z) / 2);
    const cablePump = new THREE.Mesh(
      new THREE.BoxGeometry(Math.abs(yCfg.battery.x - yCfg.pump.x), 0.06, 0.1),
      this.cableMat
    );
    cablePump.position.set((yCfg.battery.x + yCfg.pump.x) / 2, 0.04, yCfg.battery.z);
    this.root.add(cableBench, cablePump);

    // 7. Graduated Seedbed (带刻度苗床 0-10 L)
    const bedGroup = new THREE.Group();
    const bedFrame = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.36, 2.4), baseMat);
    bedFrame.position.y = 0.18;
    bedFrame.castShadow = bedFrame.receiveShadow = true;
    this.soilMat = stdMat(0x8c8276, 0.96, 0.02); // dry parched soil at 0 mL
    const soil = new THREE.Mesh(new THREE.BoxGeometry(3.12, 0.12, 2.12), this.soilMat);
    soil.position.y = 0.34;
    soil.receiveShadow = true;

    // Vertical graduated water gauge ruler (0 - 10 L)
    const gaugePost = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.5, 0.12), panelMat);
    gaugePost.position.set(1.58, 0.9, -0.95);
    const gaugeBg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.22, 0.14), baseMat);
    gaugeBg.position.set(1.58, 0.9, -0.94);
    this.gaugeWaterMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 1.18, 0.16),
      stdMat(0x38bdf8, 0.2, 0.1, 0x38bdf8, 0.85)
    );
    this.gaugeWaterMesh.position.set(1.58, 0.32, -0.93);
    this.gaugeWaterMesh.scale.y = 0.001;

    // Target 10 L tick notch in hazard yellow
    const targetMark = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.18), hazardMat);
    targetMark.position.set(1.58, 1.49, -0.93);

    // Staged sprouts & golden marigold blooms (appear strictly as real waterMl grows)
    const stemMat = stdMat(0x22c55e, 0.7, 0.05);
    const petalMat = stdMat(0xfacc15, 0.45, 0.08, 0xf59e0b, 0.32);
    for (let gx = -1; gx <= 1; gx++) {
      for (let gz = -0.55; gz <= 0.56; gz += 0.55) {
        const sprout = new THREE.Group();
        sprout.position.set(gx * 0.88, 0.4, gz);
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.28, 6), stemMat);
        stem.position.y = 0.14;
        const leafL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.08), stemMat);
        leafL.position.set(-0.08, 0.2, 0);
        leafL.rotation.z = 0.4;
        const leafR = leafL.clone();
        leafR.position.x = 0.08;
        leafR.rotation.z = -0.4;
        sprout.add(stem, leafL, leafR);
        sprout.visible = false;
        this.sprouts.push(sprout);
        bedGroup.add(sprout);

        const bloom = new THREE.Group();
        bloom.position.set(gx * 0.88, 0.72, gz);
        const flower = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14, 0), petalMat);
        bloom.add(flower);
        bloom.visible = false;
        this.blooms.push(bloom);
        bedGroup.add(bloom);
      }
    }

    bedGroup.add(bedFrame, soil, gaugePost, gaugeBg, this.gaugeWaterMesh, targetMark);
    bedGroup.position.set(yCfg.seedbed.x, 0, yCfg.seedbed.z);
    this.root.add(bedGroup);
    this.addObstacle(
      new THREE.Vector3(yCfg.seedbed.x, 0.2, yCfg.seedbed.z),
      new THREE.Vector3(1.7, 0.2, 1.2),
      '检修院苗床'
    );

    // 8. Recovery Box (找回箱)
    const boxGroup = new THREE.Group();
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.65, 0.85), baseMat);
    crate.position.y = 0.325;
    crate.castShadow = true;
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.12, 0.9), hazardMat);
    lid.position.y = 0.68;
    this.recoveryBeaconMat = stdMat(0x64748b, 0.3, 0.2, 0xfacc15, 0);
    const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 0.26), this.recoveryBeaconMat);
    beacon.position.y = 0.78;
    boxGroup.add(crate, lid, beacon);
    boxGroup.position.set(yCfg.recoveryBox.x, 0, yCfg.recoveryBox.z);
    this.root.add(boxGroup);
    this.addObstacle(
      new THREE.Vector3(yCfg.recoveryBox.x, 0.38, yCfg.recoveryBox.z),
      new THREE.Vector3(0.45, 0.38, 0.45),
      '检修找回箱'
    );

    this.physics.scene.add(this.root);
  }

  public pulseCrank(): void {
    this.crankSpinVel = 9.0;
  }

  public update(state: RecoverySnapshot, dt: number, time: number, lastPumpedMl: number): void {
    // 1. Bench visuals
    const job = state.bench.activeJob;
    if (job && state.bench.lastReason === 'RUNNING') {
      const ratio = Math.max(0.02, job.ticksDone / job.ticksTotal);
      this.benchProgressFill.scale.x = ratio;
      this.benchProgressFill.position.x = -0.81 * (1 - ratio);
      const isKit = job.recipeId === 'kit';
      this.benchCoreMat.emissive.setHex(isKit ? 0x38bdf8 : 0xf97316);
      this.benchCoreMat.emissiveIntensity = 0.9 + 0.3 * Math.sin(time * 8);
      this.benchLedMat.color.setHex(0x4ade80);
      this.benchLedMat.emissive.setHex(0x4ade80);
    } else if (job) {
      const ratio = Math.max(0.02, job.ticksDone / job.ticksTotal);
      this.benchProgressFill.scale.x = ratio;
      this.benchProgressFill.position.x = -0.81 * (1 - ratio);
      this.benchCoreMat.emissiveIntensity = 0.15;
      this.benchLedMat.color.setHex(0xf43f5e);
      this.benchLedMat.emissive.setHex(0xf43f5e);
    } else {
      this.benchProgressFill.scale.x = 0.001;
      this.benchCoreMat.emissiveIntensity = 0;
      const blocked =
        state.bench.lastReason === 'OUTPUT_FULL' ||
        state.bench.lastReason === 'NO_ENERGY' ||
        state.bench.lastReason === 'MISSING_INPUT';
      const hex = blocked ? 0xf43f5e : 0x38bdf8;
      this.benchLedMat.color.setHex(hex);
      this.benchLedMat.emissive.setHex(hex);
    }

    // 2. Battery gauge & crank rotation
    const chargeRatio = Math.max(0.01, state.battery.energyJ / state.battery.capJ);
    this.batteryFill.scale.y = chargeRatio;
    this.batteryFill.position.y = 0.29 + 0.49 * chargeRatio;
    const batHex = !state.battery.switchOn
      ? 0x64748b
      : chargeRatio < 0.12
      ? 0xf43f5e
      : 0x4ade80;
    this.batteryLedMat.color.setHex(batHex);
    this.batteryLedMat.emissive.setHex(batHex);
    this.cableMat.emissiveIntensity =
      state.battery.switchOn && state.battery.energyJ > 0 ? 0.65 : 0.04;

    if (this.crankSpinVel > 0.01) {
      this.crankArm.rotation.z -= this.crankSpinVel * dt;
      this.crankSpinVel = Math.max(0, this.crankSpinVel - 10 * dt);
    }

    // 3. Water tank level (real volume ratio)
    const tankRatio = Math.max(0.001, state.tank.waterMl / state.tank.capacityMl);
    this.tankWaterMesh.visible = state.tank.waterMl > 0;
    this.tankWaterMesh.scale.y = tankRatio;
    this.tankWaterMesh.position.y = 0.32 + 0.925 * tankRatio;

    // 4. Pump kits, valve angle, impeller spin, and LED status
    this.kitSlots.forEach((slot, i) => {
      slot.visible = i < state.pump.installedKits;
    });
    this.pumpValveHandle.rotation.x = state.pump.valveOpen ? Math.PI / 2 : 0;
    const pumping = lastPumpedMl > 0 || state.pump.lastReason === 'RUNNING';
    if (pumping && state.seedbed.waterMl < state.seedbed.capacityMl) {
      this.pumpImpeller.rotation.y += dt * 7.5;
    }
    const pumpHex =
      state.rewards.firstIrrigation || state.pump.lastReason === 'RUNNING'
        ? 0x4ade80
        : state.pump.installedKits < state.pump.requiredKits
        ? 0xf59e0b
        : 0xf43f5e;
    this.pumpLedMat.color.setHex(pumpHex);
    this.pumpLedMat.emissive.setHex(pumpHex);

    // 5. Pipe connection physical separation & real water flow indicator
    const yCfg = WORLD_CONFIG.yard;
    const sep = state.pump.pipeConnected ? 0.16 : 0.56;
    this.pipeCouplingA.position.z = yCfg.pipeUnion.z - sep;
    this.pipeCouplingB.position.z = yCfg.pipeUnion.z + sep;
    const realFlow = state.pump.pipeConnected && (lastPumpedMl > 0 || (state.pump.lastReason === 'RUNNING' && state.tank.waterMl > 0));
    this.pipeWaterMesh.visible = realFlow;
    if (realFlow) {
      this.pipeWaterMat.emissiveIntensity = 0.65 + 0.25 * Math.sin(time * 10);
    }

    // 6. Seedbed dry -> wet soil transition, water ruler, and staged sprouts/marigolds
    const waterRatio = Math.min(1, state.seedbed.waterMl / state.seedbed.capacityMl);
    this.soilMat.color.setRGB(
      THREE.MathUtils.lerp(0.55, 0.2, waterRatio),
      THREE.MathUtils.lerp(0.51, 0.15, waterRatio),
      THREE.MathUtils.lerp(0.46, 0.11, waterRatio)
    );
    const gScale = Math.max(0.001, waterRatio);
    this.gaugeWaterMesh.scale.y = gScale;
    this.gaugeWaterMesh.position.y = 0.31 + 0.59 * gScale;

    for (const sprout of this.sprouts) {
      sprout.visible = state.seedbed.stage >= 1;
      if (sprout.visible) {
        const s = state.seedbed.stage === 1 ? 0.55 : state.seedbed.stage === 2 ? 0.85 : 1.05;
        sprout.scale.setScalar(s);
      }
    }
    for (const bloom of this.blooms) {
      bloom.visible = state.seedbed.stage >= 3;
    }

    // 7. Recovery Box beacon
    const hasRecovered = state.pendingDrops.some((d) => d.inRecoveryBox && d.qty > 0);
    this.recoveryBeaconMat.emissiveIntensity = hasRecovered ? 0.8 + 0.3 * Math.sin(time * 5) : 0;
  }

  public dispose(): void {
    for (const obstacle of this.obstacles) {
      if (this.physics.bodies.includes(obstacle)) this.physics.retireBody(obstacle);
    }
    this.obstacles.length = 0;
    this.root.removeFromParent();
    disposeYardParts(this.root);
    this.root.clear();
  }
}
