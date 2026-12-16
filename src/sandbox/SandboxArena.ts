import * as THREE from 'three';
import { canCombatUnitAct } from '../arts/ChemistryEngine';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';
import type { ProceduralMaterialSet } from '../visuals/ProceduralMaterials';

export interface CompassLandmark {
  id: string;
  label: string;
  shortCode: string;
  color: string;
  position: THREE.Vector3;
}

export class SandboxArena {
  public readonly landmarks: CompassLandmark[] = [
    { id: 'golf', label: '源石高尔夫靶场', shortCode: 'Z-01', color: '#ff5b3a', position: new THREE.Vector3(0, 1, -20) },
    { id: 'lake', label: '寒湖浮冰渡口', shortCode: 'Z-02', color: '#38bdf8', position: new THREE.Vector3(-26, 1, -2) },
    { id: 'slope', label: '冰道保龄球斜坡', shortCode: 'Z-03', color: '#facc15', position: new THREE.Vector3(24, 2, -10) },
    { id: 'tower', label: '罗德岛观测哨塔', shortCode: 'Z-04', color: '#34d399', position: new THREE.Vector3(28, 6, -30) },
    { id: 'combat', label: '弹反实战演练区', shortCode: 'Z-05', color: '#f43f5e', position: new THREE.Vector3(-18, 1, 24) },
    { id: 'sky', label: '浮空残骸·谐振核', shortCode: 'SKY', color: '#a78bfa', position: new THREE.Vector3(0, 14, -6) },
  ];

  private scene: THREE.Scene;
  private physics: PhysicsWorld;
  private mats: ProceduralMaterialSet;
  private decorGroup = new THREE.Group();

  private turretPos = new THREE.Vector3(-26, 2.2, 26);
  private turretBody?: SandboxBody;
  private turretEyeMat?: THREE.MeshStandardMaterial;
  private turretTimer = 0;

  private resonanceCorePos = new THREE.Vector3(0, 15.2, -6);
  private resonanceCoreMesh?: THREE.Mesh;
  private spNodes: { pos: THREE.Vector3; mesh: THREE.Mesh }[] = [];

  constructor(scene: THREE.Scene, physics: PhysicsWorld, mats: ProceduralMaterialSet) {
    this.scene = scene;
    this.physics = physics;
    this.mats = mats;
    this.scene.add(this.decorGroup);
  }

  public rebuild(): void {
    this.physics.clearDynamicWorld();
    while (this.decorGroup.children.length > 0) {
      this.decorGroup.remove(this.decorGroup.children[0]);
    }
    this.spNodes = [];
    this.turretBody = undefined;
    this.turretEyeMat = undefined;
    this.turretTimer = 0;

    this.buildBaseMeadowAndWindingRoad();
    this.buildZone1GolfAndBlast();
    this.buildZone2FrostLakeIsland();
    this.buildZone3IceBowlingSlope();
    this.buildZone4OutpostTowerAndWindmill();
    this.buildZone5CombatAndTurret();
    this.buildSkyAerieAndSpNodes();
  }

  private addCraftedBox(
    w: number,
    h: number,
    d: number,
    material: THREE.Material,
    edgeHex = 0x18181b,
    edgeOpacity = 0.32
  ): THREE.Group {
    const g = new THREE.Group();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);

    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(w + 0.02, h + 0.02, d + 0.02)),
      new THREE.LineBasicMaterial({ color: edgeHex, transparent: true, opacity: edgeOpacity })
    );
    g.add(edges);
    return g;
  }

  private buildBaseMeadowAndWindingRoad(): void {
    // Lush sunlit Terra highland meadow ground (100m x 100m)
    const groundMesh = new THREE.Mesh(new THREE.BoxGeometry(100, 1, 100), this.mats.meadowGround);
    groundMesh.receiveShadow = true;
    this.physics.addStaticBox(
      new THREE.Vector3(0, -0.5, 0),
      new THREE.Vector3(50, 0.5, 50),
      groundMesh,
      '泰拉高原草坡',
      []
    );

    // Winding pale Rhodes Island stone/concrete road from foreground spawn up to Zone 1
    for (let z = 25; z >= -20; z -= 1.8) {
      const x = Math.sin(z * 0.09) * 3.8;
      const dx = Math.cos(z * 0.09) * 3.8 * 0.09;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.06, 2.2), this.mats.stonePath);
      slab.position.set(x, 0.02, z);
      slab.rotation.y = Math.atan2(dx, 1);
      slab.receiveShadow = true;
      this.decorGroup.add(slab);
    }

    // Perimeter low concrete embankment walls with hazard yellow accent caps
    const wallSpecs: [number, number, number, number, number][] = [
      [0, 1.4, -49, 50, 1],
      [0, 1.4, 49, 50, 1],
      [-49, 1.4, 0, 1, 50],
      [49, 1.4, 0, 1, 50],
    ];
    for (const [x, y, z, hx, hz] of wallSpecs) {
      const m = this.addCraftedBox(hx * 2, 2.8, hz * 2, this.mats.concreteDark, 0x0f172a, 0.4);
      this.physics.addStaticBox(new THREE.Vector3(x, y, z), new THREE.Vector3(hx, 1.4, hz), m, '外围隔离堤', ['ClimbableWall']);
    }

    // Spawn Rhodes Island Helipad Deck (concrete slab + cyan ring + warm night corner beacons)
    const padSlab = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 5.0, 0.14, 24), this.mats.concretePanel);
    padSlab.position.set(0, 0.05, 22);
    padSlab.receiveShadow = true;
    this.decorGroup.add(padSlab);

    const padRing = new THREE.Mesh(
      new THREE.RingGeometry(3.2, 3.8, 32),
      new THREE.MeshBasicMaterial({ color: 0x0ea5e9, side: THREE.DoubleSide })
    );
    padRing.rotation.x = -Math.PI / 2;
    padRing.position.set(0, 0.13, 22);
    this.decorGroup.add(padRing);

    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.45, 0.32), this.mats.nightWindowWarm);
      lamp.position.set(Math.cos(a) * 4.4, 0.25, 22 + Math.sin(a) * 4.4);
      this.decorGroup.add(lamp);
    }

    // Concrete retaining rim around the Western Frost Lake (InteractiveWater renders the animated water)
    const w = this.physics.waterBounds;
    const lw = w.maxX - w.minX;
    const ld = w.maxZ - w.minZ;
    const cx = (w.minX + w.maxX) / 2;
    const cz = (w.minZ + w.maxZ) / 2;
    const rimSpecs: [number, number, number, number][] = [
      [cx, w.minZ - 0.4, lw + 1.2, 0.8],
      [cx, w.maxZ + 0.4, lw + 1.2, 0.8],
      [w.minX - 0.4, cz, 0.8, ld],
      [w.maxX + 0.4, cz, 0.8, ld],
    ];
    for (const [rx, rz, rw, rd] of rimSpecs) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.36, rd), this.mats.concretePanel);
      curb.position.set(rx, 0.14, rz);
      curb.receiveShadow = true;
      this.decorGroup.add(curb);
    }
  }

  private buildZone1GolfAndBlast(): void {
    this.addZonePlate(0, -18, 22, 18, 0xffedd5, 0xff5b3a);

    // Rolling textured Boulders for Stasis Golf
    for (const bx of [-5, 0, 5]) {
      const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 0), this.mats.boulderRock);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.physics.addDynamicSphere(
        new THREE.Vector3(bx, 1.2, -10),
        1.05,
        mesh,
        '沙盒巨石',
        ['MovableBody'],
        5.5,
        3
      );
    }

    // Volatile Originium Crystals (Chain Blast!)
    for (const [cx, cz] of [
      [-3.5, -18],
      [-1.0, -19.2],
      [1.8, -18.5],
      [4.2, -17.5],
      [0, -24.5],
    ]) {
      this.spawnVolatileCrystal(new THREE.Vector3(cx, 0.9, cz));
    }

    // Fractured Brittle Crystal Wall
    const wallMesh = this.addCraftedBox(7.0, 3.8, 1.2, this.mats.brittleRock, 0x431407, 0.55);
    this.physics.addStaticBox(
      new THREE.Vector3(0, 1.9, -27),
      new THREE.Vector3(3.5, 1.9, 0.6),
      wallMesh,
      '脆性结晶岩墙',
      ['BrittleRock']
    );

    // Dry Grass Clusters (Ignite for Updraft Glider Takeoff)
    for (const [gx, gz] of [
      [-7.5, -12],
      [7.5, -12],
      [12, -24],
    ]) {
      this.spawnDryGrass(new THREE.Vector3(gx, 0.45, gz));
    }

    this.spawnDummy(new THREE.Vector3(-2, 1.1, -31), '活性源石虫靶机', false);
    this.spawnDummy(new THREE.Vector3(2, 1.1, -31), '活性源石虫靶机', false);
  }

  private buildZone2FrostLakeIsland(): void {
    // Central island with warm timber dock + concrete base + glowing night lantern
    const islandGroup = this.addCraftedBox(7, 1.6, 7, this.mats.concretePanel, 0x0f172a, 0.4);
    const woodDeck = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.16, 6.4), this.mats.warmWood);
    woodDeck.position.y = 0.86;
    woodDeck.receiveShadow = true;
    islandGroup.add(woodDeck);

    const lanternPole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.4, 6), this.mats.rivetedIron);
    lanternPole.position.set(-2.6, 2.0, -2.6);
    islandGroup.add(lanternPole);
    const lanternHead = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.42), this.mats.nightWindowWarm);
    lanternHead.position.set(-2.6, 3.1, -2.6);
    islandGroup.add(lanternHead);

    this.physics.addStaticBox(
      new THREE.Vector3(-26, 0.8, -2),
      new THREE.Vector3(3.5, 0.8, 3.5),
      islandGroup,
      '寒湖中心岛',
      []
    );

    this.spawnDummy(new THREE.Vector3(-26, 2.8, -2), '重装盾卫靶机', true);

    // Buoyant warm-wood plank crates floating in the interactive lake
    for (const [cx, cz] of [
      [-18, -4],
      [-18, 2],
      [-32, 4],
    ]) {
      const box = this.addCraftedBox(1.5, 1.5, 1.5, this.mats.warmWood, 0x451a03, 0.5);
      this.physics.addDynamicBox(
        new THREE.Vector3(cx, 1.0, cz),
        new THREE.Vector3(0.75, 0.75, 0.75),
        box,
        '浮力木箱',
        ['MovableBody', 'Buoyant', 'Flammable'],
        2.2,
        1
      );
    }
  }

  private buildZone3IceBowlingSlope(): void {
    this.addZonePlate(24, -4, 16, 26, 0xfef9c3, 0xfacc15);

    // Architectural concrete ramp with industrial hazard trim
    const rampAngle = -0.24;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), rampAngle);
    const rampMesh = this.addCraftedBox(10, 0.8, 18, this.mats.concretePanel, 0x1e293b, 0.45);
    const hazardLip = new THREE.Mesh(new THREE.BoxGeometry(10.05, 0.25, 0.9), this.mats.hazardYellow);
    hazardLip.position.set(0, 0.32, 8.5);
    rampMesh.add(hazardLip);

    this.physics.addStaticBox(
      new THREE.Vector3(24, 2.2, -12),
      new THREE.Vector3(5, 0.4, 9),
      rampMesh,
      '冰道斜坡',
      [],
      q
    );

    const topMesh = this.addCraftedBox(10, 4.4, 6, this.mats.rivetedIron, 0x0f172a, 0.45);
    this.physics.addStaticBox(
      new THREE.Vector3(24, 2.2, -23.5),
      new THREE.Vector3(5, 2.2, 3),
      topMesh,
      '斜坡高台',
      ['ClimbableWall']
    );

    // Heavy riveted iron crates perched at top
    for (const ox of [21.5, 24, 26.5]) {
      const cube = this.addCraftedBox(1.6, 1.6, 1.6, this.mats.rivetedIron, 0x0f172a, 0.55);
      this.physics.addDynamicBox(
        new THREE.Vector3(ox, 5.4, -21.5),
        new THREE.Vector3(0.8, 0.8, 0.8),
        cube,
        '重型源石箱',
        ['MovableBody'],
        5.0,
        3
      );
    }
    this.spawnVolatileCrystal(new THREE.Vector3(24, 5.2, -19.2));

    this.spawnDummy(new THREE.Vector3(22, 1.1, 3), '活性源石虫靶机', false);
    this.spawnDummy(new THREE.Vector3(24, 1.1, 5), '重装盾卫靶机', true);
    this.spawnDummy(new THREE.Vector3(26, 1.1, 3), '活性源石虫靶机', false);
    this.spawnVolatileCrystal(new THREE.Vector3(24, 0.9, 1.2));
  }

  /**
   * Hero Architectural Landmark: Asymmetric Rhodes Island Outpost Tower
   * featuring riveted iron plates, oxidized copper pipes, cantilevered timber deck,
   * glowing night porthole windows, smoking rooftop chimney, and geared windmill.
   */
  private buildZone4OutpostTowerAndWindmill(): void {
    this.addZonePlate(28, -32, 20, 16, 0xdcfce7, 0x34d399);

    const towerGroup = this.addCraftedBox(7, 10, 7, this.mats.concretePanel, 0x18181b, 0.42);

    // Lower riveted iron armor plating
    const ironSkirt = new THREE.Mesh(new THREE.BoxGeometry(7.3, 3.4, 7.3), this.mats.rivetedIron);
    ironSkirt.position.y = -3.3;
    ironSkirt.castShadow = true;
    towerGroup.add(ironSkirt);

    // Cantilevered warm-timber observation cabin on upper right side (Howl-inspired asymmetry!)
    const cabin = this.addCraftedBox(3.4, 2.8, 3.8, this.mats.warmWood, 0x3d210e, 0.45);
    cabin.position.set(-4.3, 2.4, 0.6);
    towerGroup.add(cabin);

    // Oxidized copper steam/originium conduits running up the facade
    for (const px of [-2.4, -1.7, 2.6]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 9.2, 8), this.mats.oxidizedCopper);
      pipe.position.set(px, 0.2, 3.62);
      pipe.castShadow = true;
      towerGroup.add(pipe);
    }

    // Glowing Night Porthole & Cabin Windows (automatically warm-lit at Dusk/Night!)
    const winPositions: [number, number, number][] = [
      [0, 1.4, 3.55],
      [1.6, 1.4, 3.55],
      [0, 3.4, 3.55],
      [-4.3, 2.5, 2.55],
      [-6.05, 2.5, 0.6],
    ];
    for (const [wx, wy, wz] of winPositions) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.05, 0.16), this.mats.rivetedIron);
      frame.position.set(wx, wy, wz);
      towerGroup.add(frame);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.76, 0.2), this.mats.nightWindowWarm);
      glass.position.set(wx, wy, wz);
      towerGroup.add(glass);
    }

    // Rooftop riveted vent chimney (aligned with FoliageField smoke emitter at (33.2, 12.6, -32.2))
    const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.58, 2.6, 10), this.mats.rivetedIron);
    chimney.position.set(2.2, 6.2, 1.8);
    chimney.castShadow = true;
    towerGroup.add(chimney);
    const chimneyRim = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.09, 6, 12), this.mats.oxidizedCopper);
    chimneyRim.rotation.x = Math.PI / 2;
    chimneyRim.position.set(2.2, 7.5, 1.8);
    towerGroup.add(chimneyRim);

    // Rooftop Rhodes Beacon Antenna
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 3.8, 6), this.mats.rivetedIron);
    mast.position.set(-1.5, 6.8, -1.2);
    towerGroup.add(mast);
    const beaconTip = new THREE.Mesh(new THREE.OctahedronGeometry(0.35, 0), this.mats.rhodesBeaconCyan);
    beaconTip.position.set(-1.5, 8.8, -1.2);
    towerGroup.add(beaconTip);

    this.physics.addStaticBox(
      new THREE.Vector3(31, 5, -34),
      new THREE.Vector3(3.5, 5, 3.5),
      towerGroup,
      '罗德岛观测哨塔',
      ['ClimbableWall']
    );

    // Companion riveted canyon wall for wall-jump repulsion experiments
    const wall2 = this.addCraftedBox(2, 9, 7, this.mats.rivetedIron, 0x0f172a, 0.45);
    this.physics.addStaticBox(
      new THREE.Vector3(22.5, 4.5, -34),
      new THREE.Vector3(1, 4.5, 3.5),
      wall2,
      '峡谷对壁',
      ['ClimbableWall']
    );

    // Detailed Mechanical Windmill (copper hub + timber/hazard blades)
    const millGroup = new THREE.Group();
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.72, 0.9, 12), this.mats.oxidizedCopper);
    hub.rotation.x = Math.PI / 2;
    millGroup.add(hub);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const blade = this.addCraftedBox(0.72, 3.7, 0.18, this.mats.warmWood, 0x18181b, 0.4);
      blade.rotation.z = a;
      blade.position.set(Math.cos(a + Math.PI / 2) * 1.95, Math.sin(a + Math.PI / 2) * 1.95, 0);
      millGroup.add(blade);
    }
    const millSb = this.physics.addStaticBox(
      new THREE.Vector3(22.5, 5.2, -29.8),
      new THREE.Vector3(3.2, 3.2, 0.5),
      millGroup,
      '古代运转风车',
      ['Mechanical']
    );
    millSb.isWindmill = true;
    millSb.windmillAngle = 0;

    // Scorched Turf Patch (Regrow with Bio T1)
    const scorchMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 2.8, 0.22, 16),
      new THREE.MeshStandardMaterial({ color: 0x3f3f46, roughness: 0.95 })
    );
    this.physics.addStaticBox(
      new THREE.Vector3(26, 0.11, -24),
      new THREE.Vector3(2.5, 0.12, 2.5),
      scorchMesh,
      '焦土地表',
      ['Scorched']
    );

    // Pair of movable rocks + volatile crystal for Bio-Tether experiments
    const rockA = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), this.mats.boulderRock);
    rockA.castShadow = true;
    this.physics.addDynamicSphere(new THREE.Vector3(17, 1.1, -27), 0.95, rockA, '藤索测试石 A', ['MovableBody'], 4.2, 2);
    this.spawnVolatileCrystal(new THREE.Vector3(19.5, 0.9, -27));
  }

  private buildZone5CombatAndTurret(): void {
    this.addZonePlate(-18, 24, 20, 16, 0xffe4e6, 0xf43f5e);

    // Detailed Riveted Autonomous Turret — save SandboxBody ref so dead/frozen turret NEVER fires!
    const turretGroup = this.addCraftedBox(2.2, 2.2, 2.2, this.mats.rivetedIron, 0xf43f5e, 0.65);
    const hazardRing = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.35, 2.35), this.mats.hazardYellow);
    hazardRing.position.y = -0.7;
    turretGroup.add(hazardRing);

    this.turretEyeMat = new THREE.MeshStandardMaterial({
      color: 0xff2a55,
      emissive: 0xff1e42,
      emissiveIntensity: 1.2,
    });
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.48, 12, 10), this.turretEyeMat);
    eye.position.set(0.6, 0.55, -0.6);
    turretGroup.add(eye);

    this.turretBody = this.physics.addStaticBox(
      new THREE.Vector3(this.turretPos.x, 1.1, this.turretPos.z),
      new THREE.Vector3(1.1, 1.1, 1.1),
      turretGroup,
      '失控法术炮台',
      ['CombatUnit', 'Conductive']
    );

    this.spawnDummy(new THREE.Vector3(-14, 1.1, 21), '活性源石虫靶机', false);
    this.spawnDummy(new THREE.Vector3(-12, 1.1, 26), '重装盾卫靶机', true);
    this.spawnDryGrass(new THREE.Vector3(-16, 0.45, 29));
  }

  private buildSkyAerieAndSpNodes(): void {
    // High-detail Asymmetric Floating Rhodes/Rhine Research Hull (Sky Aerie at y=14m)
    const skyGroup = new THREE.Group();
    const topDeck = this.addCraftedBox(11, 1.2, 11, this.mats.concretePanel, 0x38bdf8, 0.45);
    skyGroup.add(topDeck);

    const timberWalk = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.18, 4.2), this.mats.warmWood);
    timberWalk.position.set(0, 0.68, 2.5);
    skyGroup.add(timberWalk);

    // Layered riveted under-hull + copper rings + glowing thrusters
    const underHull = new THREE.Mesh(new THREE.ConeGeometry(6.0, 4.6, 6), this.mats.rivetedIron);
    underHull.rotation.x = Math.PI;
    underHull.position.y = -2.85;
    underHull.castShadow = true;
    skyGroup.add(underHull);

    const copperRing = new THREE.Mesh(new THREE.TorusGeometry(4.4, 0.24, 8, 20), this.mats.oxidizedCopper);
    copperRing.rotation.x = Math.PI / 2;
    copperRing.position.y = -1.2;
    skyGroup.add(copperRing);

    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const thruster = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.35, 1.2, 8), this.mats.rhodesBeaconCyan);
      thruster.position.set(Math.cos(a) * 4.2, -1.5, Math.sin(a) * 4.2);
      skyGroup.add(thruster);
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.45, 0.2), this.mats.nightWindowWarm);
      win.position.set(Math.cos(a) * 5.2, 0.0, Math.sin(a) * 5.2);
      win.rotation.y = -a + Math.PI / 2;
      skyGroup.add(win);
    }

    this.physics.addStaticBox(
      new THREE.Vector3(0, 13.4, -6),
      new THREE.Vector3(5.5, 0.6, 5.5),
      skyGroup,
      '反重力浮空残骸',
      []
    );

    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.95, 0),
      new THREE.MeshStandardMaterial({
        color: 0xa78bfa,
        emissive: 0x7c3aed,
        emissiveIntensity: 1.1,
        metalness: 0.35,
        roughness: 0.15,
      })
    );
    core.position.copy(this.resonanceCorePos);
    this.decorGroup.add(core);
    this.resonanceCoreMesh = core;

    // 4 Glowing Originium SP Refill Nodes
    for (const [rx, ry, rz] of [
      [-6, 0.9, 18],
      [6, 0.9, 18],
      [14, 0.9, -15],
      [-14, 0.9, 12],
    ]) {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.6, 0), this.mats.rhodesBeaconCyan);
      m.position.set(rx, ry, rz);
      this.decorGroup.add(m);
      this.spNodes.push({ pos: new THREE.Vector3(rx, ry, rz), mesh: m });
    }
  }

  private addZonePlate(x: number, z: number, w: number, d: number, fillHex: number, borderHex: number): void {
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({ color: fillHex, transparent: true, opacity: 0.32 })
    );
    plate.rotation.x = -Math.PI / 2;
    plate.position.set(x, 0.03, z);
    this.decorGroup.add(plate);

    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.PlaneGeometry(w, d)),
      new THREE.LineBasicMaterial({ color: borderHex })
    );
    edges.rotation.x = -Math.PI / 2;
    edges.position.set(x, 0.05, z);
    this.decorGroup.add(edges);
  }

  private spawnVolatileCrystal(pos: THREE.Vector3): SandboxBody {
    const mesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.88, 0),
      new THREE.MeshStandardMaterial({
        color: 0xff5b3a,
        emissive: 0xdc2626,
        emissiveIntensity: 0.72,
        roughness: 0.22,
        metalness: 0.25,
      })
    );
    mesh.castShadow = true;
    return this.physics.addDynamicSphere(
      pos,
      0.85,
      mesh,
      '活性爆裂源石簇',
      ['MovableBody', 'Flammable', 'VolatileOriginium'],
      2.0,
      1
    );
  }

  private spawnDryGrass(pos: THREE.Vector3): SandboxBody {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.9 });
    for (let i = 0; i < 6; i++) {
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.2, 5), mat);
      blade.position.set((Math.random() - 0.5) * 1.35, 0.2, (Math.random() - 0.5) * 1.35);
      blade.rotation.z = (Math.random() - 0.5) * 0.35;
      g.add(blade);
    }
    return this.physics.addStaticBox(
      pos,
      new THREE.Vector3(1.1, 0.55, 1.1),
      g,
      '枯草荆棘簇',
      ['Flammable', 'Regrowable']
    );
  }

  private spawnDummy(pos: THREE.Vector3, label: string, armored: boolean): SandboxBody {
    const g = new THREE.Group();
    const h = armored ? 2.1 : 1.35;
    const w = armored ? 1.25 : 0.95;

    const mat = armored
      ? this.mats.rivetedIron
      : new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.48, metalness: 0.15 });
    const torso = this.addCraftedBox(w, h, w, mat, 0x0f172a, 0.5);
    g.add(torso);

    if (armored) {
      const shield = this.addCraftedBox(1.4, 1.6, 0.24, this.mats.hazardYellow, 0x18181b, 0.55);
      shield.position.set(0, 0, 0.72);
      g.add(shield);
    }

    const traits = armored
      ? (['CombatUnit', 'MovableBody', 'Armored'] as const)
      : (['CombatUnit', 'MovableBody'] as const);
    return this.physics.addDynamicBox(
      pos,
      new THREE.Vector3(w / 2, h / 2, w / 2),
      g,
      label,
      [...traits],
      armored ? 6.5 : 1.8,
      armored ? 4 : 1
    );
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    onCollectResonanceCore: () => void,
    onTouchSpNode: () => void
  ): void {
    for (const node of this.spNodes) {
      node.mesh.rotation.y += 1.8 * dt;
      if (node.pos.distanceTo(playerPos) < 2.2) {
        onTouchSpNode();
      }
    }

    if (this.resonanceCoreMesh && this.resonanceCoreMesh.visible) {
      this.resonanceCoreMesh.rotation.y += 1.4 * dt;
      this.resonanceCoreMesh.rotation.x += 0.8 * dt;
      if (this.resonanceCorePos.distanceTo(playerPos) < 2.6) {
        this.resonanceCoreMesh.visible = false;
        onCollectResonanceCore();
      }
    }

    // FIX: Strictly gate turret firing on canCombatUnitAct(turretBody.state) so
    // destroyed, zero-HP, frozen, stasis, bound, or jammed turrets NEVER keep attacking!
    const turretActive = canCombatUnitAct(this.turretBody?.state);
    if (this.turretEyeMat) {
      this.turretEyeMat.emissiveIntensity = turretActive ? 1.2 : 0.08;
    }
    if (!turretActive) {
      this.turretTimer = 0;
      return;
    }

    const distToTurret = this.turretPos.distanceTo(playerPos);
    if (distToTurret < 26 && distToTurret > 4) {
      this.turretTimer += dt;
      if (this.turretTimer >= 2.7) {
        this.turretTimer = 0;
        const aimDir = playerPos
          .clone()
          .add(new THREE.Vector3(0, 1.0, 0))
          .sub(this.turretPos)
          .normalize();
        this.physics.spawnEnemyProjectile(
          this.turretPos.clone().addScaledVector(aimDir, 1.6),
          aimDir.multiplyScalar(11.5)
        );
      }
    }
  }
}
