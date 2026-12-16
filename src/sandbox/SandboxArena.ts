import * as THREE from 'three';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';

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
    { id: 'tower', label: '绝壁藤索风车塔', shortCode: 'Z-04', color: '#34d399', position: new THREE.Vector3(28, 6, -30) },
    { id: 'combat', label: '弹反实战演练区', shortCode: 'Z-05', color: '#f43f5e', position: new THREE.Vector3(-18, 1, 24) },
    { id: 'sky', label: '浮空残骸·谐振核', shortCode: 'SKY', color: '#a78bfa', position: new THREE.Vector3(0, 14, -6) },
  ];

  private scene: THREE.Scene;
  private physics: PhysicsWorld;
  private decorGroup = new THREE.Group();
  private turretPos = new THREE.Vector3(-26, 2.2, 26);
  private turretTimer = 0;
  private resonanceCorePos = new THREE.Vector3(0, 15.2, -6);
  private resonanceCoreMesh?: THREE.Mesh;
  private spNodes: { pos: THREE.Vector3; mesh: THREE.Mesh }[] = [];

  constructor(scene: THREE.Scene, physics: PhysicsWorld) {
    this.scene = scene;
    this.physics = physics;
    this.scene.add(this.decorGroup);
  }

  public rebuild(): void {
    this.physics.clearDynamicWorld();
    while (this.decorGroup.children.length > 0) {
      this.decorGroup.remove(this.decorGroup.children[0]);
    }
    this.spNodes = [];
    this.turretTimer = 0;

    this.buildBaseTerrainAndLake();
    this.buildZone1GolfAndBlast();
    this.buildZone2FrostLakeIsland();
    this.buildZone3IceBowlingSlope();
    this.buildZone4CliffWindmillTower();
    this.buildZone5CombatAndTurret();
    this.buildSkyIslandAndSpNodes();
  }

  private addOutlineBox(
    w: number,
    h: number,
    d: number,
    colorHex: number,
    edgeHex = 0x18181b,
    roughness = 0.65
  ): THREE.Group {
    const g = new THREE.Group();
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({ color: colorHex, roughness })
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);

    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(w + 0.02, h + 0.02, d + 0.02)),
      new THREE.LineBasicMaterial({ color: edgeHex, transparent: true, opacity: 0.45 })
    );
    g.add(edges);
    return g;
  }

  private buildBaseTerrainAndLake(): void {
    // Crisp bright architectural sandbox ground (100m x 100m)
    const groundMat = new THREE.MeshStandardMaterial({ color: 0xe6eaef, roughness: 0.85 });
    const groundMesh = new THREE.Mesh(new THREE.BoxGeometry(100, 1, 100), groundMat);
    groundMesh.receiveShadow = true;
    this.physics.addStaticBox(
      new THREE.Vector3(0, -0.5, 0),
      new THREE.Vector3(50, 0.5, 50),
      groundMesh,
      'PRTS 实验场地表',
      []
    );

    // Subtle graphic Rhodes Island floor grid lines
    const grid = new THREE.GridHelper(96, 24, 0x94a3b8, 0xcbd5e1);
    grid.position.y = 0.02;
    this.decorGroup.add(grid);

    // Perimeter low concrete tactical walls with hazard yellow accents
    const wallSpecs: [number, number, number, number, number][] = [
      [0, 1.5, -49, 50, 1],
      [0, 1.5, 49, 50, 1],
      [-49, 1.5, 0, 1, 50],
      [49, 1.5, 0, 1, 50],
    ];
    for (const [x, y, z, hx, hz] of wallSpecs) {
      const m = this.addOutlineBox(hx * 2, 3, hz * 2, 0x334155, 0x0f172a, 0.7);
      this.physics.addStaticBox(new THREE.Vector3(x, y, z), new THREE.Vector3(hx, 1.5, hz), m, '外围隔离墙', ['ClimbableWall']);
    }

    // Spawn Rhodes Island helipad marking
    const padRing = new THREE.Mesh(
      new THREE.RingGeometry(3.2, 3.8, 32),
      new THREE.MeshBasicMaterial({ color: 0x0ea5e9, side: THREE.DoubleSide })
    );
    padRing.rotation.x = -Math.PI / 2;
    padRing.position.set(0, 0.04, 22);
    this.decorGroup.add(padRing);

    // Translucent bright cyan Frost Lake (West Zone)
    const w = this.physics.waterBounds;
    const lw = w.maxX - w.minX;
    const ld = w.maxZ - w.minZ;
    const waterMesh = new THREE.Mesh(
      new THREE.BoxGeometry(lw, 0.3, ld),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0369a1,
        emissiveIntensity: 0.2,
        transparent: true,
        opacity: 0.68,
        roughness: 0.12,
      })
    );
    waterMesh.position.set((w.minX + w.maxX) / 2, w.surfaceY - 0.12, (w.minZ + w.maxZ) / 2);
    this.decorGroup.add(waterMesh);
  }

  private buildZone1GolfAndBlast(): void {
    // Zone 1 Floor Accent Strip (Thermal Orange)
    this.addZonePlate(0, -18, 22, 18, 0xffedd5, 0xff5b3a);

    // Rolling Boulders for Stasis Golf!
    for (const bx of [-5, 0, 5]) {
      const mesh = new THREE.Mesh(
        new THREE.DodecahedronGeometry(1.05, 0),
        new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.78 })
      );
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
    const crystalCoords = [
      [-3.5, -18],
      [-1.0, -19.2],
      [1.8, -18.5],
      [4.2, -17.5],
      [0, -24.5],
    ];
    for (const [cx, cz] of crystalCoords) {
      this.spawnVolatileCrystal(new THREE.Vector3(cx, 0.9, cz));
    }

    // Brittle Crystal Wall blocking a target cluster (break with Golf Boulder OR Chain Blast!)
    const wallMesh = this.addOutlineBox(7.0, 3.8, 1.2, 0xf97316, 0x431407, 0.4);
    this.physics.addStaticBox(
      new THREE.Vector3(0, 1.9, -27),
      new THREE.Vector3(3.5, 1.9, 0.6),
      wallMesh,
      '脆性结晶岩墙',
      ['BrittleRock']
    );

    // Dry Grass Clusters (Ignite for Updraft Glider Takeoff!)
    for (const [gx, gz] of [
      [-7.5, -12],
      [7.5, -12],
      [12, -24],
    ]) {
      this.spawnDryGrass(new THREE.Vector3(gx, 0.45, gz));
    }

    // Targets behind brittle wall
    this.spawnDummy(new THREE.Vector3(-2, 1.1, -31), '活性源石虫靶机', false);
    this.spawnDummy(new THREE.Vector3(2, 1.1, -31), '活性源石虫靶机', false);
  }

  private buildZone2FrostLakeIsland(): void {
    // Central island in the lake
    const islandMesh = this.addOutlineBox(7, 1.6, 7, 0xf1f5f9, 0x0f172a);
    this.physics.addStaticBox(
      new THREE.Vector3(-26, 0.8, -2),
      new THREE.Vector3(3.5, 0.8, 3.5),
      islandMesh,
      '寒湖中心岛',
      []
    );

    // Heavy Shield Dummy on island (push into lake or freeze + shatter!)
    this.spawnDummy(new THREE.Vector3(-26, 2.7, -2), '重装盾卫靶机', true);

    // Buoyant wooden crates floating in the lake
    for (const [cx, cz] of [
      [-18, -4],
      [-18, 2],
      [-32, 4],
    ]) {
      const box = this.addOutlineBox(1.5, 1.5, 1.5, 0xd97706, 0x451a03);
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

    // Angled Concrete Bowling Ramp (Coat with Cryo T1 ice slide and push crates!)
    const rampAngle = -0.24; // tilts downward toward +Z
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), rampAngle);
    const rampMesh = this.addOutlineBox(10, 0.8, 18, 0xcbd5e1, 0x1e293b);
    this.physics.addStaticBox(
      new THREE.Vector3(24, 2.2, -12),
      new THREE.Vector3(5, 0.4, 9),
      rampMesh,
      '冰道斜坡',
      [],
      q
    );

    // Top platform
    const topMesh = this.addOutlineBox(10, 4.4, 6, 0xe2e8f0, 0x1e293b);
    this.physics.addStaticBox(
      new THREE.Vector3(24, 2.2, -23.5),
      new THREE.Vector3(5, 2.2, 3),
      topMesh,
      '斜坡高台',
      ['ClimbableWall']
    );

    // Heavy Bowling Cubes + Volatile Crystal perched near top of slope
    for (const ox of [21.5, 24, 26.5]) {
      const cube = this.addOutlineBox(1.6, 1.6, 1.6, 0x475569, 0x0f172a);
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

    // Bowling pin targets at bottom of slope!
    this.spawnDummy(new THREE.Vector3(22, 1.1, 3), '活性源石虫靶机', false);
    this.spawnDummy(new THREE.Vector3(24, 1.1, 5), '重装盾卫靶机', true);
    this.spawnDummy(new THREE.Vector3(26, 1.1, 3), '活性源石虫靶机', false);
    this.spawnVolatileCrystal(new THREE.Vector3(24, 0.9, 1.2));
  }

  private buildZone4CliffWindmillTower(): void {
    this.addZonePlate(28, -32, 20, 16, 0xdcfce7, 0x34d399);

    // Tall 10m Climbable Observation Tower (Test Bio Vine Ladder OR Dual Wall Repulsion Jump!)
    const towerMesh = this.addOutlineBox(7, 10, 7, 0xf8fafc, 0x18181b);
    this.physics.addStaticBox(
      new THREE.Vector3(31, 5, -34),
      new THREE.Vector3(3.5, 5, 3.5),
      towerMesh,
      '罗德岛观测绝壁塔',
      ['ClimbableWall']
    );

    // Companion facing wall 5.5m away for Canyon Wall-Jump Repulsion experiments!
    const wall2 = this.addOutlineBox(2, 9, 7, 0x334155, 0x0f172a);
    this.physics.addStaticBox(
      new THREE.Vector3(22.5, 4.5, -34),
      new THREE.Vector3(1, 4.5, 3.5),
      wall2,
      '峡谷对壁',
      ['ClimbableWall']
    );

    // Spinning Mechanical Windmill (Bio T2 jams it, Thermal frees it!)
    const millGroup = new THREE.Group();
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.6, 0.6, 0.8, 12),
      new THREE.MeshStandardMaterial({ color: 0x1e293b })
    );
    hub.rotation.x = Math.PI / 2;
    millGroup.add(hub);
    for (let i = 0; i < 4; i++) {
      const blade = this.addOutlineBox(0.7, 3.6, 0.2, 0xfacc15, 0x18181b);
      blade.rotation.z = (i * Math.PI) / 2;
      blade.position.set(Math.cos((i * Math.PI) / 2 + Math.PI / 2) * 1.9, Math.sin((i * Math.PI) / 2 + Math.PI / 2) * 1.9, 0);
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

    // Scorched Turf Patch (Use Bio T1 to regrow!)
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

    // Pair of movable rocks + explosive crystal ready for Bio-Tether (4 + RMB hold LMB)
    const rockA = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.95, 0),
      new THREE.MeshStandardMaterial({ color: 0x475569 })
    );
    this.physics.addDynamicSphere(new THREE.Vector3(17, 1.1, -27), 0.95, rockA, '藤索测试石 A', ['MovableBody'], 4.2, 2);
    this.spawnVolatileCrystal(new THREE.Vector3(19.5, 0.9, -27));
  }

  private buildZone5CombatAndTurret(): void {
    this.addZonePlate(-18, 24, 20, 16, 0xffe4e6, 0xf43f5e);

    // Autonomous Practice Turret (Fires slow energy orbs for Repulsion Reflection & Tactical Reflex Dodge!)
    const base = this.addOutlineBox(2.2, 2.2, 2.2, 0x1e293b, 0xf43f5e);
    this.physics.addStaticBox(
      new THREE.Vector3(this.turretPos.x, 1.1, this.turretPos.z),
      new THREE.Vector3(1.1, 1.1, 1.1),
      base,
      '失控法术炮台',
      ['CombatUnit', 'Conductive']
    );

    // Practice Combat Dummies
    this.spawnDummy(new THREE.Vector3(-14, 1.1, 21), '活性源石虫靶机', false);
    this.spawnDummy(new THREE.Vector3(-12, 1.1, 26), '重装盾卫靶机', true);
    this.spawnDryGrass(new THREE.Vector3(-16, 0.45, 29));
  }

  private buildSkyIslandAndSpNodes(): void {
    // Floating Sky Aerie Island at y=14m (Test R-Key Arts Skimmer Flight or Thermal Updraft + Glide!)
    const skyGroup = new THREE.Group();
    const topDeck = this.addOutlineBox(11, 1.2, 11, 0xf8fafc, 0x38bdf8);
    skyGroup.add(topDeck);
    const underRock = new THREE.Mesh(
      new THREE.ConeGeometry(6.2, 4.5, 6),
      new THREE.MeshStandardMaterial({ color: 0x4c1d95, roughness: 0.7 })
    );
    underRock.rotation.x = Math.PI;
    underRock.position.y = -2.8;
    skyGroup.add(underRock);

    this.physics.addStaticBox(
      new THREE.Vector3(0, 13.4, -6),
      new THREE.Vector3(5.5, 0.6, 5.5),
      skyGroup,
      '反重力浮空残骸',
      []
    );

    // Collectible PRTS Resonance Core on top of Sky Island (Halves T2 SP cost 12 -> 6!)
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.95, 0),
      new THREE.MeshStandardMaterial({
        color: 0xa78bfa,
        emissive: 0x7c3aed,
        emissiveIntensity: 0.9,
      })
    );
    core.position.copy(this.resonanceCorePos);
    this.decorGroup.add(core);
    this.resonanceCoreMesh = core;

    // 4 Glowing Originium SP Refill Nodes around the arena
    const refillSpots: [number, number, number][] = [
      [-6, 0.9, 18],
      [6, 0.9, 18],
      [14, 0.9, -15],
      [-14, 0.9, 12],
    ];
    for (const [rx, ry, rz] of refillSpots) {
      const m = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.6, 0),
        new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          emissive: 0x0ea5e9,
          emissiveIntensity: 0.8,
        })
      );
      m.position.set(rx, ry, rz);
      this.decorGroup.add(m);
      this.spNodes.push({ pos: new THREE.Vector3(rx, ry, rz), mesh: m });
    }
  }

  private addZonePlate(x: number, z: number, w: number, d: number, fillHex: number, borderHex: number): void {
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({ color: fillHex, transparent: true, opacity: 0.55 })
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
        emissiveIntensity: 0.65,
        roughness: 0.25,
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
    for (let i = 0; i < 5; i++) {
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.15, 5), mat);
      blade.position.set((Math.random() - 0.5) * 1.3, 0.2, (Math.random() - 0.5) * 1.3);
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
    const bodyColor = armored ? 0x334155 : 0xf43f5e;
    const h = armored ? 2.1 : 1.35;
    const w = armored ? 1.25 : 0.95;

    const torso = this.addOutlineBox(w, h, w, bodyColor, 0x0f172a);
    g.add(torso);

    if (armored) {
      const shield = this.addOutlineBox(1.4, 1.6, 0.24, 0xfacc15, 0x18181b);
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
    // Animate SP refill crystals
    for (const node of this.spNodes) {
      node.mesh.rotation.y += 1.8 * dt;
      if (node.pos.distanceTo(playerPos) < 2.2) {
        onTouchSpNode();
      }
    }

    // Animate & collect Sky Island PRTS Resonance Core
    if (this.resonanceCoreMesh && this.resonanceCoreMesh.visible) {
      this.resonanceCoreMesh.rotation.y += 1.4 * dt;
      this.resonanceCoreMesh.rotation.x += 0.8 * dt;
      if (this.resonanceCorePos.distanceTo(playerPos) < 2.6) {
        this.resonanceCoreMesh.visible = false;
        onCollectResonanceCore();
      }
    }

    // Practice Turret fires slow energy orbs when player is in Combat Arena (Zone 5)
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
