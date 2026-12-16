import * as THREE from 'three';

type Point = [number, number, number];

/**
 * One static batch per compass side. All dimensions are metres in a local
 * north-facing frame. The solid forms start on or behind the 2.8 m wall cap.
 * Only the paper-thin hanging ivy projects in front of the collision plane.
 */
export function createRuinBelt(lamps: THREE.MeshStandardMaterial): THREE.Group {
  const ruins = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.shadowSide = THREE.BackSide;
  let seed = 7201;
  const roll = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const slate = [0x627071, 0x666a65, 0x727871, 0x566060, 0x797a72];
  const grass = [0xa9bc55, 0xb4c45c, 0x849d46, 0x8fa84c];
  const concrete = 0xc3c2b0, iron = 0x393e41, rust = 0x93603c;
  const positions: number[] = [], colors: number[] = [];
  const color = new THREE.Color();
  function tri(a: Point, b: Point, c: Point, hex: number, shade = 1): void {
    positions.push(...a, ...b, ...c);
    color.setHex(hex).multiplyScalar(shade);
    for (let i = 0; i < 3; i++) colors.push(color.r, color.g, color.b);
  }
  function quad(a: Point, b: Point, c: Point, d: Point, hex: number, shade = 1): void {
    tri(a, b, c, hex, shade);
    tri(a, c, d, hex, shade);
  }
  function beam(a: Point, b: Point, height: number, depth: number, hex: number): void {
    const [x, y, z] = a, [u, v, w] = b;
    const dy = (y - v) * 0.5 / Math.hypot(u - x, v - y);
    const dx = (u - x) * 0.5 / Math.hypot(u - x, v - y);
    const p = (s: number, side: number, back: number): Point => [
      (s ? u : x) + dy * side * height,
      (s ? v : y) + dx * side * height,
      (s ? w : z) + back * depth / 2,
    ];
    const fr = [p(0, -1, 1), p(1, -1, 1), p(1, 1, 1), p(0, 1, 1)];
    const ba = [p(0, -1, -1), p(1, -1, -1), p(1, 1, -1), p(0, 1, -1)];
    quad(fr[0], fr[1], fr[2], fr[3], hex);
    quad(ba[3], ba[2], ba[1], ba[0], hex);
    for (let i = 0; i < 4; ++i) {
      const j = (i + 1) % 4;
      quad(fr[j], fr[i], ba[i], ba[j], hex, i === 0 ? 0.56 : 0.92);
    }
  }
  // Irregular flattened canopies and heather growing on sheltered ledges.
  function crown(x: number, y: number, z: number, r: number, hex: number): void {
    const rim: Point[] = [];
    for (let j = 0; j < 7; j++) {
      const a = j * Math.PI * 2 / 7, d = r * (0.73 + 0.34 * roll());
      rim.push([x + d * Math.cos(a), y + (0.14 - roll() * 0.28) * r, z + d * Math.sin(a) * 0.69]);
    }
    for (let j = 0; j < 7; j++) {
      const n = (j + 1) % 7;
      tri(rim[j], [x, y + 0.42 * r, z], rim[n], hex, 0.92 + 0.18 * roll());
      tri(rim[n], [x, y - 0.31 * r, z], rim[j], hex, 0.39);
    }
  }
  function pine(x: number, y: number, z: number, h: number): void {
    const lean = (roll() - 0.5) * h * 0.63;
    const at = (u: number, v: number): Point => [x + v * lean + u * h, y + h * v, z];
    beam(at(0, -0.11), at(0, 0.95), h * 0.055, h * 0.05, 0x453e31);
    for (const side of [-1, 1]) {
      const p = at(side * 0.38, 0.69 + side * 0.09);
      beam(at(0, 0.28), p, h * 0.044, h * 0.04, 0x453e31);
      crown(...p, h * 0.38, 0x548448);
    }
    crown(...at(0.02, 0.96), h * 0.54, 0x649346);
    crown(...at(0.1, 1.14), h * 0.31, 0x7ca643);
  }
  // Tapering curtains with pointed leaflets at the break.
  function ivy(x: number, y: number, z: number, width: number, drop: number): void {
    for (let i = 0; i < 5; i++) {
      const u = x + width * (i / 4 - 0.5);
      const l = drop * (0.28 + 0.72 * roll());
      const w = width * (0.076 + roll() * 0.094);
      const leaf = i % 2 ? 0x7c9e3d : 0x517634;
      const k = z + 0.009 * i;
      const a: Point = [u - 0.52 * w, y - 0.71 * l, k];
      const b: Point = [u + 0.62 * w, y - 0.57 * l, k];
      quad([u - w, y, k - 0.48], [u + w, y, k - 0.48], [u + w, y, k], [u - w, y, k], leaf);
      quad([u - w, y, k], [u + w, y, k], b, a, leaf);
      tri(a, b, [u - 0.23 * w, y - l, k], leaf, 0.84);
      tri([u, y - 0.66 * l, k + 0.014], [u + 1.04 * w, y - 0.51 * l, k + 0.062], [u + 0.56 * w, y - 0.79 * l, k + 0.044], 0xa1bc54);
    }
  }
  // Split rock columns: shaded foot, angular faces and a shallow grass shelf.
  function crag(x: number, z: number, top: number, r: number, stone: number): void {
    const lean = (roll() - 0.5) * r * 0.52;
    const phase = roll();
    const moss = grass[Math.floor(roll() * grass.length)];
    const base: Point[] = [], rim: Point[] = [], cap: Point[] = [];
    const bevel = Math.min(0.44, 0.12 * r);
    for (let i = 0; i < 7; ++i) {
      const angle = phase + i * Math.PI * 2 / 7;
      const radius = r * (0.75 + roll() * 0.28);
      const dx = radius * Math.cos(angle), dz = radius * Math.sin(angle) * 0.78;
      const h = top + 0.19 * dx + 0.14 * dz + roll() * bevel;
      base.push([x + 1.16 * dx, 1.9, z + dz * 1.12]);
      rim.push([x + dx + lean, h - bevel, z + dz]);
      cap.push([x + dx * 0.95 + lean, h, z + dz * 0.94]);
    }
    for (let i = 0; i < 7; ++i) {
      const j = (i + 1) % 7;
      const light = 0.73 + 0.39 * roll();
      tri(base[i], rim[i], rim[j], stone, light);
      tri(base[i], rim[j], base[j], stone, light * 0.69);
      quad(rim[i], cap[i], cap[j], rim[j], moss, 0.63);
      tri(cap[i], [x + lean, top + bevel, z], cap[j], moss, 0.86 + 0.19 * roll());
    }
    if (r > 2.6 && roll() > 0.44) {
      crown(x + lean, top + bevel * 1.33, z + 0.29 * r, r * 0.63, moss);
      crown(x + lean - 0.58 * r, top + 0.5 * bevel, z + 0.33 * r, 0.34 * r, 0x819838);
      if (r > 3.7 && roll() > 0.55) pine(x + lean, top + bevel, z, 2.55 + roll() * 2.8);
    }
  }

  // Stepped columns, tallest at the centre of each outcrop.
  function ridge(x: number, span: number, height: number): void {
    for (let i = 0; i < 18; ++i) {
      const t = roll() * 2 - 1;
      const rear = i < 8;
      const size = rear ? 3.6 + roll() * 3.3 : 1.8 + roll() * 2.5;
      const h = height * (1 - Math.abs(t) * 0.78) * (rear ? 0.72 + 0.40 * roll() : 0.22 + 0.35 * roll());
      crag(x + span * t, rear ? -58 - roll() * 5 : -52 - roll() * 1.6, 3.4 + h, size, slate[i % slate.length]);
    }
  }

  // Broken elevated conveyor. A through-opening and saddle cables keep sky
  // visible between the cliff and the surviving span.
  function span(x: number, z: number, y: number): void {
    const p = (along: number, up: number, out = 0): Point => [x + along, y + up, z + out];
    for (const s of [-12, 0]) {
      beam(p(s, 1 - y), p(s, -1), 3.7, 4.7, concrete);
      beam(p(s, 1 - y, 2.36), p(s, -1, 2.36), 1.84, 0.21, 0x687373);
      beam(p(s - 2.85, -1.1), p(s + 2.85, -1.1), 1.2, 5.3, 0x888b80);
      for (const dx of [-1, 1]) beam(p(s, -6), p(s + dx * 4, -1.55), 0.74, 2.9, 0xaaa99b);
    }
    crown(...p(-8.5, 0.81, 1.34), 2.61, 0x889c43);
    crown(...p(0.25, 0.79, 1.31), 2.28, 0x98b744);
    beam(p(-20, 0), p(6, 0), 1.25, 5.5, concrete);
    beam(p(-21, -0.62, 2.62), p(7, -0.62, 2.62), 0.3, 0.54, iron);
    beam(p(-20, 0.81, 1.9), p(7, 0.81, 1.9), 0.34, 0.47, rust);
    for (let i = 0; i < 6; i++) {
      const from = i * 2.5 - 13;
      beam(p(from, 0.7, 2.5), p(from, 1.92, 2.5), 0.11, 0.11, iron);
    }
    beam(p(-13, 1.9, 2.5), p(-0.5, 1.9, 2.5), 0.11, 0.11, iron);
    for (const s of [-10, -8, -4.5, 1]) ivy(x + s, y + 0.63, z + 2.97, 2.5, 2 + 3 * roll());

    beam(p(17, 1 - y), p(17, -3.5), 4.4, 5, 0xa6a797);
    beam(p(14.1, -3.6), p(19.8, -3.6), 1.1, 5.5, concrete);
    beam(p(10.8, -6.2), p(18.1, -2.3), 1.3, 4.5, concrete);
    beam(p(11.1, -6.95, 1.9), p(18.7, -2.9, 1.9), 0.42, 0.47, rust);
    for (let i = 0; i < 4; i++) {
      beam(p(5.8, 0.27, i - 1.5), p(7 + roll() * 1.5, roll() * 2 - 1.1, i - 1.5), 0.14, 0.14, iron);
    }
    for (const a of [0, 1]) {
      const c = (t: number) => p(5.9 + 11 * t, -3 * t - (24 - 11 * a) * t * (1 - t), 2 - a * 3);
      for (let j = 0; j < 10; j++) beam(c(j / 10), c((j + 1) / 10), 0.105, 0.105, iron);
    }
    for (let i = 0; i < 4; i++) {
      const u = 15.78 + i * 0.63;
      beam(p(u, -5.9, 2.36), p(u + 0.48, -4.9, 2.36), 0.33, 0.06, 0xf0ca4e);
    }
    ivy(x + 17, y - 3, z + 2.78, 2.3, 6);
    const post = p(-14, 7);
    beam(p(-14, 0.55), post, 0.52, 0.52, iron);
    beam(p(-16, 6), p(-12, 6), 0.39, 0.44, rust);
    beam(p(-11, 0.55), p(-14, 5), 0.25, 0.25, iron);
  }

  function finish(angle: number): void {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.y = angle;
    mesh.castShadow = mesh.receiveShadow = true;
    ruins.add(mesh);
    positions.length = colors.length = 0;
  }

  // Keep the surviving maintenance lights close to the bridge rather than
  // scattering windows uniformly across the abandoned city.
  const bulbs = new THREE.InstancedMesh(new THREE.BoxGeometry(), lamps, 9);
  const lamp = new THREE.Object3D();
  for (let i = 0; i < 9; ++i) {
    lamp.position.set(i < 6 ? -57 + i * 3.1 : -25.3, i < 6 ? 17.14 : 9.8 + (i-6)*1.47, i < 6 ? -52.08 : -52.42);
    lamp.scale.set(i < 6 ? 1.4 : .21, i < 6 ? .22 : .62, .16);
    lamp.updateMatrix();
    bulbs.setMatrixAt(i, lamp.matrix);
  }
  ruins.add(bulbs);
  for (let side = 0; side < 4; ++side) {
    for (let i = 0; i < 7; i++) {
      const x = Math.sin(i * 2.38 + side) * 45;
      crown(x, 2.95, -49.73, 2.14, 0x859d3d);
      crown(x + 1.7, 2.88, -49.09, 1.35, 0x708d37);
      ivy(x, 2.81, -47.98, 2.3 + roll() * 4, 0.88 + roll() * 1.15);
    }
    switch (side) {
      case 0:
        ridge(-46, 18, 12);
        ridge(48, 15, 8);
        span(-41, -55, 18);
        // Rusting inspection rails and buttresses on the broken span.
        for (const x of [-53,-41,-24]) {
          for (const side of [-1,1]) {
            const rail = x + side*1.29;
            const height = x === -24 ? 13.75 : 16.1;
            beam([rail,2.4,-52.54],[rail,height,-52.54],.125,.19,iron);
            for(let j=4;j<height;j+=2.7) beam([rail-.21,j,-52.4],[rail+.21,j,-52.4],.11,.17,rust);
          }
        }
        for (let q=0;q<4;q++) {
          const u=-51+q*3;
          beam([u,17.1,-52.33],[u+1.5,15.74,-52.33],.16,.2,iron);
          beam([u+1.5,15.74,-52.33],[u+3,17.1,-52.33],.16,.2,iron);
        }
        beam([-51,15.74,-52.33],[-39,15.74,-52.33],.2,.25,iron);
        break;
      case 1:
        ridge(10, 22, 15);
        // West intake house: daylight shows through the missing windows.
        for (const x of [-14, -7, 0, 7]) {
          const h = x < 0 ? 19 : 13;
          beam([x, 1, -57], [x, h, -57], 1.65, 6, concrete);
          beam([x, 1, -53.98], [x, h - 1, -53.98], 0.86, 0.12, 0x737c7b);
        }
        for (const h of [8, 13, 18]) {
          const end = h === 18 ? -4 : 9;
          beam([-16, h, -57], [end, h, -57], 0.86, 6.34, 0xbabbaa);
          beam([-16, h, -53.79], [end, h, -53.79], 0.32, 0.15, iron);
          ivy(end - 3, h + 0.45, -53.61, 3.55, 4.8);
        }
        pine(-11, 18.42, -57, 4.36);
        beam([-7, 13, -57], [0, 16, -57], 0.49, 1.62, rust);
        beam([-15.57, 18.32, -58], [-15.57, 24.5, -58], 1.82, 2.2, iron);
        beam([-15.57, 23.2, -58], [-15.57, 24.1, -58], 1.96, 2.31, rust);
        ridge(-39, 13, 8);
        break;
      case 2:
        ridge(-24, 24, 11);
        ridge(39, 12, 6);
        break;
      case 3:
        ridge(23, 14, 13);
        ridge(-30, 20, 9);
        break;
    }
    finish(side * Math.PI / 2);
  }
  return ruins;
}
