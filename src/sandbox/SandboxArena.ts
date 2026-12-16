import { buildClimbingRuins } from './ClimbingRuins';
import { buildMeadow } from '../visuals/HighlandTerrain';
import * as THREE from 'three';
import { IndustrialLandmarks } from '../visuals/IndustrialLandmarks';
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
  private readonly industry: IndustrialLandmarks;
  private turretTimer = 0;

  private resonanceCorePos = new THREE.Vector3(0, 15.2, -6);
  private resonanceCoreMesh?: THREE.Mesh;
  private spNodes: { pos: THREE.Vector3; mesh: THREE.Mesh }[] = [];

  constructor(scene: THREE.Scene, physics: PhysicsWorld, mats: ProceduralMaterialSet) {
    this.scene = scene;
    this.physics = physics;
    this.mats = mats;
    this.industry = new IndustrialLandmarks(mats);
    this.scene.add(this.decorGroup);
  }

  public rebuild(): void {
    this.physics.clearDynamicWorld();
    while (this.decorGroup.children.length > 0) {
      this.decorGroup.remove(this.decorGroup.children[0]);
    }
    this.spNodes = [];
    this.turretBody = undefined;
    this.turretTimer = 0;

    this.buildBaseMeadowAndWindingRoad();
    this.buildZone1GolfAndBlast();
    this.buildZone2FrostLakeIsland();
    this.buildZone3IceBowlingSlope();
    this.buildZone4OutpostTowerAndWindmill();
    this.buildZone5CombatAndTurret();
    this.buildSkyAerieAndSpNodes();
    buildClimbingRuins(this.physics, this.mats);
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
    buildMeadow(this.physics, this.mats);

    // The two outer shelves begin flush with these perimeter walls.
    const wallSpecs: [number, number, number, number, number][] = [
      [0, 1.4, -49, 50, 1],
      [0, 1.4, 49, 50, 1],
      [-49, 1.4, 0, 1, 50],
      [49, 1.4, 0, 1, 50],
    ];
    for (const [x, y, z, hx, hz] of wallSpecs) {
      const geo = new THREE.BoxGeometry(hx * 2, 2.8, hz * 2);
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 10);
      const stone = this.mats.concretePanel.clone();
      stone.color.setHex(0x95a296);
      const m = new THREE.Mesh(geo, stone);
      m.receiveShadow = true;
      this.physics.addStaticBox(new THREE.Vector3(x, y, z), new THREE.Vector3(hx, 1.4, hz), m, '外围隔离堤', ['ClimbableWall']);
    }

    // Spawn Rhodes Island Helipad Deck (concrete slab + cyan ring + warm night corner beacons)
    const padSlab = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 5.0, 0.08, 40), this.mats.concretePanel);
    padSlab.position.set(0, -0.028, 22);
    padSlab.receiveShadow = true;
    this.decorGroup.add(padSlab);

    const padRing = new THREE.Mesh(
      new THREE.RingGeometry(3.52, 3.76, 64),
      new THREE.MeshLambertMaterial({ color: 0x0ea5e9, emissive: 0x06354c })
    );
    padRing.rotation.x = -Math.PI / 2;
    padRing.position.set(0, 0.022, 22);
    padRing.receiveShadow = true;
    this.decorGroup.add(padRing);
    const ticks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.mats.rivetedIron, 48);
    const tick = new THREE.Object3D();
    for (let i = 0; i < ticks.count; i++) {
      const a = i * Math.PI / 24;
      tick.rotation.y = a;
      tick.position.set(4.08 * Math.sin(a), .017, 22 + 4.08 * Math.cos(a));
      tick.scale.set(i % 6 ? .045 : .24, .01, i % 6 ? .15 : .42);
      tick.updateMatrix();
      ticks.setMatrixAt(i, tick.matrix);
    }
    this.decorGroup.add(ticks);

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
      const curb = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.2, rd), this.mats.concreteDark);
      curb.position.set(rx, 0.10, rz);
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
        new THREE.Vector3(bx, 1.05, -10),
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

    this.spawnDummy(new THREE.Vector3(-2, 0, -31), '活性源石虫靶机', false);
    this.spawnDummy(new THREE.Vector3(2, 0, -31), '活性源石虫靶机', false);
  }

  private buildZone2FrostLakeIsland(): void {
    // Central island with warm timber dock + concrete base + glowing night lantern
    const islandGroup = this.addCraftedBox(7, 1.6, 7, this.mats.concretePanel, 0x0f172a, 0.4);
    const woodDeck = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.16, 6.4), this.mats.warmWood);
    woodDeck.position.y = 0.724;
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

    this.spawnDummy(new THREE.Vector3(-26, 1.6, -2), '重装盾卫靶机', true);

    // Buoyant warm-wood plank crates floating in the interactive lake
    for (const [cx, cz] of [
      [-18, -4],
      [-18, 2],
      [-32, 4],
    ]) {
      const box = this.addCraftedBox(1.5, 1.5, 1.5, this.mats.warmWood, 0x451a03, 0.5);
      // Recessed planks and strapped corners follow the floating body's rotation.
      const straps = new THREE.InstancedMesh(new THREE.BoxGeometry(), this.mats.rivetedIron, 12);
      const strap = new THREE.Object3D();
      let edge = 0;
      for (const axis of ['x','y','z'] as const) for (const u of [-.68,.68]) for (const v of [-.68,.68]) {
        strap.scale.setScalar(.157);
        strap.scale[axis] = 1.515;
        strap.position.set(axis === 'x' ? 0 : u, axis === 'y' ? 0 : axis === 'x' ? u : v, axis === 'z' ? 0 : v);
        strap.updateMatrix();
        straps.setMatrixAt(edge++, strap.matrix);
      }
      box.add(straps);
      this.physics.addDynamicBox(
        new THREE.Vector3(cx, 0.75, cz),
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

    // Rotate the top face downhill along +Z. Locate the shared mesh/collider
    // center from the platform lip so both ends meet their support exactly.
    const deckHeight = 4.4;
    const lipZ = -20.5;
    const run = 18;
    const thickness = 0.8;
    const rampAngle = Math.asin(deckHeight / run);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), rampAngle);
    const center = new THREE.Vector3(0, -thickness / 2, run / 2).applyQuaternion(q)
      .add(new THREE.Vector3(24, deckHeight, lipZ));
    const rampMesh = this.addCraftedBox(10, thickness, run, this.mats.concretePanel, 0x1e293b, 0.45);
    const hazardLip = new THREE.Mesh(new THREE.BoxGeometry(10, 0.014, 0.62), this.mats.hazardYellow);
    hazardLip.position.set(0, thickness / 2, -run / 2 + 0.33);
    rampMesh.add(hazardLip, this.industry.ramp);

    this.physics.addStaticBox(
      center,
      new THREE.Vector3(5, thickness / 2, run / 2),
      rampMesh,
      '冰道斜坡',
      [],
      q
    );

    const topMesh = this.addCraftedBox(10, deckHeight, 6, this.mats.rivetedIron, 0x0f172a, 0.45);
    topMesh.add(this.industry.platform);
    this.physics.addStaticBox(
      new THREE.Vector3(24, deckHeight / 2, lipZ - 3),
      new THREE.Vector3(5, deckHeight / 2, 3),
      topMesh,
      '斜坡高台',
      ['ClimbableWall']
    );

    // Heavy riveted iron crates perched at top
    for (const ox of [21.5, 24, 26.5]) {
      const cube = this.addCraftedBox(1.6, 1.6, 1.6, this.mats.rivetedIron, 0x0f172a, 0.55);
      this.physics.addDynamicBox(
        new THREE.Vector3(ox, deckHeight + 0.8, -21.5),
        new THREE.Vector3(0.8, 0.8, 0.8),
        cube,
        '重型源石箱',
        ['MovableBody'],
        5.0,
        3
      );
    }
    const crystalZ = -19.2;
    const surfaceY = deckHeight - (crystalZ - lipZ) * Math.tan(rampAngle);
    // The crystal's 0.85 m sphere needs vertical clearance measured along the incline normal.
    this.spawnVolatileCrystal(new THREE.Vector3(24, surfaceY + 0.85 / Math.cos(rampAngle), crystalZ));

    this.spawnDummy(new THREE.Vector3(22, 0, 3), '活性源石虫靶机', false);
    this.spawnDummy(new THREE.Vector3(24, 0, 5), '重装盾卫靶机', true);
    this.spawnDummy(new THREE.Vector3(26, 0, 3), '活性源石虫靶机', false);
    this.spawnVolatileCrystal(new THREE.Vector3(24, 0.9, 1.2));
  }

  /**
   * Hero Architectural Landmark: Asymmetric Rhodes Island Outpost Tower
   * featuring riveted iron plates, oxidized copper pipes, cantilevered timber deck,
   * glowing night porthole windows, smoking rooftop chimney, and geared windmill.
   */
  private buildZone4OutpostTowerAndWindmill(): void {
    this.addZonePlate(28, -32, 20, 16, 0xdcfce7, 0x34d399);

    this.physics.addStaticBox(
      new THREE.Vector3(31, 5, -34),
      new THREE.Vector3(3.5, 5, 3.5),
      this.industry.tower,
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
    const millSb = this.physics.addStaticBox(
      new THREE.Vector3(22.5, 5.2, -29.8),
      new THREE.Vector3(3.2, 3.2, 0.5),
      this.industry.mill,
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
    this.turretBody = this.physics.addStaticBox(
      new THREE.Vector3(this.turretPos.x, 1.1, this.turretPos.z),
      new THREE.Vector3(1.1, 1.1, 1.1),
      this.industry.turret,
      '失控法术炮台',
      ['CombatUnit', 'Conductive']
    );

    this.industry.reset(this.turretBody.state.hp);
    this.spawnDummy(new THREE.Vector3(-14, 0, 21), '活性源石虫靶机', false);
    this.spawnDummy(new THREE.Vector3(-12, 0, 26), '重装盾卫靶机', true);
    this.spawnDryGrass(new THREE.Vector3(-16, 0.45, 29));
  }

  private buildSkyAerieAndSpNodes(): void {
    // High-detail Asymmetric Floating Rhodes/Rhine Research Hull (Sky Aerie at y=14m)
    this.physics.addStaticBox(
      new THREE.Vector3(0, 13.4, -6),
      new THREE.Vector3(5.5, 0.6, 5.5),
      this.industry.sky,
      '反重力浮空残骸',
      []
    );

    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.95, 0),
      new THREE.MeshStandardMaterial({
        color: 0xa78bfa,
        emissive: 0x7c3aed,
        emissiveIntensity: 2.45,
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
      new THREE.MeshLambertMaterial({ color: fillHex, transparent: true, depthWrite: false, opacity: 0.13 })
    );
    plate.rotation.x = -Math.PI / 2;
    plate.position.set(x, 0.008, z);
    plate.receiveShadow = true;
    this.decorGroup.add(plate);

    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.PlaneGeometry(w, d)),
      new THREE.LineBasicMaterial({ color: borderHex, transparent: true, opacity: .42, depthWrite: false })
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
        emissiveIntensity: 1.95,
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
    // Golden seed heads mark the replenishable fuel clumps. One continuous
    // vertex-coloured mesh lets the chemistry system tint each clump separately.
    const blades: number[] = [], tints: number[] = [];
    for (let i = 0; i < 157; i++) {
      const a = i*2.39996, r = Math.sqrt(i/157);
      const x = Math.cos(a)*r*.75, z = Math.sin(a)*r*.75;
      const h = 1.03 - r*.46 + Math.sin(i*7.3)*.21;
      const w = .066+.023*Math.sin(i*4.7);
      const dx = w*Math.sin(i*.71), dz = w*Math.cos(i*.71);
      const toe = -.45, shoulder = toe+h*.62;
      const l = [x-dx,toe,z-dz], b = [x+dx,toe,z+dz];
      const u = [x*1.12-dx*.64,shoulder,z*1.12-dz*.64];
      const v = [x*1.12+dx*.64,shoulder,z*1.12+dz*.64];
      const tip = [x*1.37+.075,toe+h,z*1.37-.03];
      blades.push(...l,...b,...u,...u,...b,...v,...u,...v,...tip);
      const shade = [.22,.13,.028], sun = [.94,.59 + .12*Math.cos(a),.082];
      tints.push(...shade,...shade,...sun,...sun,...shade,...sun,...sun,...sun,1,.88,.32);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(blades,3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(tints,3));
    geometry.computeVertexNormals();
    const g = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
      side: THREE.DoubleSide, vertexColors: true, roughness: .92,
    }));
    g.castShadow = g.receiveShadow = true;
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
    // The title doesn't advance Rapier. Start each dummy at its support plane.
    pos.y += h / 2;

    const mat = armored
      ? this.mats.rivetedIron.clone()
      : new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.48, metalness: 0.15 });
    const torso = this.addCraftedBox(w, h, w, mat, 0x0f172a, 0.5);
    g.add(torso);

    if (armored) {
      const shield = this.addCraftedBox(1.4, 1.6, 0.24, this.mats.hazardYellow.clone(), 0x18181b, 0.55);
      shield.position.set(0, 0, 0.72);
      g.add(shield);
    }

    const traits = armored
      ? (['CombatUnit', 'MovableBody', 'Armored'] as const)
      : (['CombatUnit', 'MovableBody'] as const);
    const dummy = this.physics.addDynamicBox(
      pos,
      new THREE.Vector3(w / 2, h / 2, w / 2),
      g,
      label,
      [...traits],
      armored ? 6.5 : 1.8,
      armored ? 4 : 1
    );
    // Physics tints all children during status effects. Keep this local to one dummy.
    dummy.baseColor.copy(mat.color);
    return dummy;
  }

  public updateDecor(dt: number, titleVisible = false): void {
    this.industry.animate(dt, titleVisible);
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
    this.industry.updateTurret(dt, this.turretBody?.state.hp ?? 0, turretActive, this.turretTimer / 2.7);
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
