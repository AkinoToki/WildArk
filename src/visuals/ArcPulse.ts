import * as THREE from 'three';

// The solid crystal and the translucent light ribbons each use one draw.
// Store HDR colours in the vertices so the bright faces feed the GI+ bloom pass.
type Point = [number, number, number];
const tau = Math.PI * 2;
const polar = (a: number, r: number, z: number): Point => [Math.cos(a) * r, Math.sin(a) * r, z];

function buildPulse(returning: boolean, astral = false) {
  const ink = new THREE.Color(0x181c2c);
  const shade = new THREE.Color(returning ? 0xb4640d : astral ? 0x002fa7 : 0x9e1344);
  const glass = new THREE.Color(returning ? 0xffb210 : astral ? 0x1e64ff : 0xff1942).multiplyScalar(1.35);
  const flare = new THREE.Color(returning ? 0x00bad5 : astral ? 0x38bdff : 0xff6537).multiplyScalar(2.15);
  const stream = returning ? new THREE.Color(0x00acd0) : glass;
  const white = new THREE.Color(returning ? 0xfff6ac : astral ? 0xe0e7ff : 0xffe1ae).multiplyScalar(3);
  const positions: number[] = [], colours: number[] = [];
  function face(a: Point, b: Point, c: Point, colour: THREE.Color, fade = [1, 1, 1]) {
    positions.push(...a, ...b, ...c);
    for (const alpha of fade) colours.push(colour.r, colour.g, colour.b, alpha);
  }
  function flush() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 4));
    positions.length = colours.length = 0;
    return geometry;
  }

  // A twisted, double-ended jewel. Its fiery centre stays readable head-on.
  for (let i = 0; i < 6; i++) {
    const a = i * tau / 6, b = (i + 1) * tau / 6;
    const v = polar(a, .267, .025), w = polar(b, .267, .025);
    const p = polar(a + .25, .125, .307), q = polar(b + .25, .125, .307);
    face(v, w, p, i % 2 ? glass : flare);
    face(w, p, q, i % 3 ? glass : white);
    face(p, q, [0, 0, .42], i % 2 ? white : flare);
    face(v, w, [0, 0, -.37], i % 2 ? shade : glass);
  }

  // Broken orbital band, canted so the gaps move in profile as well as on axis.
  const orbit = (a: number, r: number, z: number): Point =>
    [r * Math.cos(a), .866 * r * Math.sin(a) - .5 * z, .5 * r * Math.sin(a) + .866 * z];
  for (let i = 0; i < 24; i++) {
    if (i % 8 >= 6) continue;
    const a = i * tau / 24, b = (i + 1) * tau / 24;
    const cap = i % 8 === 0, r = cap ? .416 : .395;
    const v = orbit(a, r, .05), w = orbit(b, .395, .05);
    const p = orbit(a, r, -.04), q = orbit(b, .395, -.04);
    const trim = cap ? white : ink;
    face(v, w, p, trim);
    face(w, p, q, trim);
    const x = orbit(a, .335, .028), y = orbit(b, .335, .028);
    const f = orbit(a, .335, -.028), g = orbit(b, .335, -.028);
    const rim = cap ? white : flare;
    face(v, w, x, rim); face(w, x, y, rim);
    face(p, q, f, rim); face(q, f, g, rim);
    face(x, y, f, shade); face(y, f, g, shade);
    if (cap) { face(v, p, x, rim); face(p, x, f, rim); }
    if (i % 8 === 5) { face(w, q, y, ink); face(q, y, g, ink); }
  }
  const crystal = flush();

  // Partly overlapping strips taper and fade in the local -Z direction.
  // A second set of thin glints traces the spiral against bright scenery.
  for (let i = 0; i < 6; i++) {
    const outer = i >= 3;
    const end = (u: number, side: number) => polar(
      i * tau / 3 + u * 1.5 + (outer ? .5 : 0),
      ((outer ? .315 : .14) + side * (outer ? .021 : .13)) * (1 - .96 * u),
      -.06 - u * (outer ? 1.18 : 1.82)
    );
    for (let j = 0; j < 6; j++) {
      const u = j / 6, v = (j + 1) / 6;
      const alpha = (1 - u) ** 2, beta = (1 - v) ** 2;
      const tint = outer ? white : stream;
      face(end(u, -1), end(u, 1), end(v, -1), tint, [alpha, alpha, beta]);
      face(end(u, 1), end(v, -1), end(v, 1), tint, [alpha, beta, beta]);
    }
    const a = i * tau / 6, r = .245 + (i % 3) * .055, z = -.49 - .147 * i;
    face(polar(a, r, z), polar(a + .15, r + .026, z - .07),
      polar(a + .31, r, z - .24), i % 2 ? white : stream, [.85, .96, .02]);
  }
  return { crystal, ribbons: flush() };
}

const field = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
const light = new THREE.MeshBasicMaterial({
  vertexColors: true, side: THREE.DoubleSide, transparent: true, depthWrite: false, forceSinglePass: true,
});
const forward = new THREE.Vector3(0, 0, 1);
const direction = new THREE.Vector3();
const spare: THREE.Mesh[] = [];
let incoming: ReturnType<typeof buildPulse>, outgoing: ReturnType<typeof buildPulse>, star: ReturnType<typeof buildPulse>;

export function createArcPulse(astral = false): THREE.Mesh {
  const shape = astral ? (star ??= buildPulse(false, true)) : (incoming ??= buildPulse(false));
  const mesh = spare.pop() ?? new THREE.Mesh(shape.crystal, field)
    .add(new THREE.Mesh(shape.ribbons, light));
  mesh.name = 'Arc pulse';
  mesh.position.set(0, 0, 0);
  mesh.quaternion.identity();
  mesh.geometry = shape.crystal;
  const tail = mesh.children[0] as THREE.Mesh;
  tail.geometry = shape.ribbons;
  tail.rotation.z = 0;
  return mesh;
}

export function updateArcPulse(mesh: THREE.Mesh, velocity: THREE.Vector3, reflected: boolean, dt: number): void {
  const tail = mesh.children[0] as THREE.Mesh;
  if (reflected) {
    outgoing ??= buildPulse(true);
    mesh.geometry = outgoing.crystal;
    tail.geometry = outgoing.ribbons;
  }
  if (velocity.lengthSq() <= 1e-10) return;
  mesh.quaternion.setFromUnitVectors(forward, direction.copy(velocity).normalize());
  tail.rotation.z -= 9 * dt;
  // Use the ribbon angle as a clock. Both rotate about the velocity axis.
  mesh.rotateZ(-.58 * tail.rotation.z);
}

export function releaseArcPulse(mesh: THREE.Mesh): void {
  mesh.removeFromParent();
  if (spare.length < 8 && !spare.includes(mesh)) spare.push(mesh);
}
