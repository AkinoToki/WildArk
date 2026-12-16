import * as THREE from 'three';
import type { PlayerController } from '../player/PlayerController';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getBrushField } from './BrushField';

const INK = 0x1b1d29, NAVY = 0x34425a, SLATE = 0x586479, LINING = 0x262f44;
const IVORY = 0xebe8d7, SHALE = 0xa7b1b9, GOLD = 0xffb72d, AMBER = 0xb45c22, CYAN = 0x4bd4eb;
type Ring = [height: number, halfWidth: number, halfDepth: number, z?: number, x?: number, slope?: number];

// Cross-sections run from the bottom to the top of a garment. Their centres
// follow the folds, so a sleeve can bulge at the elbow and narrow at the cuff.
function tailored(rings: Ring[], sides: number, round: number): THREE.BufferGeometry {
  const positions: number[] = [], indices: number[] = [];
  const profile = (n: number) => Math.sign(n) * Math.abs(n) ** round;
  for (const [y, w, d, z = 0, x = 0, tilt = 0] of rings) {
    const row = positions.length / 3;
    for (let i = 0; i < sides; i++) {
      const a = i * 2 * Math.PI / sides, u = profile(Math.sin(a));
      positions.push(x + w*u, y + tilt*u, z + d*profile(Math.cos(a)));
      if (row > 0) {
        const p = row + i, q = row + (i + 1) % sides;
        indices.push(p-sides, q-sides, p, p, q-sides, q);
      }
    }
  }
  // Separate cap vertices give an abrupt change of plane at collars and soles.
  for (const bottom of [true, false]) {
    const cap = positions.length / 3;
    const start = bottom ? 0 : (rings.length - 1) * sides * 3;
    positions.push(...positions.slice(start, start + sides * 3));
    for (let i = 1; i < sides-1; i++) {
      if (bottom) indices.push(cap, cap+i+1, cap+i);
      else indices.push(cap, cap+i, cap+i+1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// One draw per joint. The cloth, enamel trim and buckles travel with that
// joint, including their local paint coordinates.
class Section {
  private parts: THREE.BufferGeometry[] = [];

  add(shape: THREE.BufferGeometry, tint: number, x = 0, y = 0, z = 0, tilt = 0): void {
    const g = shape.index ? shape.toNonIndexed() : shape;
    g.deleteAttribute('uv');
    g.rotateZ(tilt).translate(x,y,z);
    const colors = new Float32Array(g.getAttribute('position').count * 3);
    const color = new THREE.Color(tint);
    for (let i=0; i<colors.length; i+=3) color.toArray(colors, i);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.parts.push(g);
  }

  form(tint: number, rings: Ring[], sides = 12, round = .8): void {
    this.add(tailored(rings, sides, round), tint);
  }

  box(tint: number, w: number, h: number, d: number, x: number, y: number, z: number, r = 0, tilt = 0): void {
    const shape = r ? new RoundedBoxGeometry(w, h, d, 1, r) : new THREE.BoxGeometry(w, h, d);
    this.add(shape, tint, x, y, z, tilt);
  }

  mount(parent: THREE.Object3D, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
    const mesh = new THREE.Mesh(mergeGeometries(this.parts), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
}

export function fieldCloth() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .81 });
  mat.onBeforeCompile = shader => {
    shader.uniforms.uPigment = { value: getBrushField() };
    shader.vertexShader = 'varying vec3 vCut;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vCut = position;
    `);
    shader.fragmentShader = 'uniform sampler2D uPigment; varying vec3 vCut;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 p = vec2(vCut.x+.63*vCut.z, vCut.y+.21*vCut.x-.37*vCut.z);
        vec4 bristle = texture2D(uPigment, p * vec2(1.24,.78));
        float imprint = smoothstep(.38,.61,.64*bristle.r+.36*bristle.g);
        diffuseColor.rgb *= .81 + .27*imprint + .14*bristle.a;
      `).replace('#include <opaque_fragment>', `
        // Open up the shadow side of the coat and pick out the sun-facing
        // edges. Both contributions follow the actual daytime lights.
        outgoingLight += reflectedLight.indirectDiffuse * vec3(.37,.46,.59);
        #if NUM_DIR_LIGHTS > 0
          vec3 eye = normalize(vViewPosition);
          vec3 key = directionalLights[0].direction;
          float rim = pow(1.-clamp(dot(normal,eye),0.,1.), 3.);
          float towardsSun = smoothstep(-.21,.5,dot(normal,key)-.38*dot(eye,key));
          outgoingLight += directionalLights[0].color * (.033+.055*imprint) * rim * towardsSun;
        #endif
        float visor = smoothstep(.18,.43, vColor.b-vColor.r) * smoothstep(.24,.54,vColor.g);
        outgoingLight += vec3(.012,.38,.56)*visor;
        #include <opaque_fragment>
      `);
  };
  return mat;
}

function makeHead(torso: THREE.Mesh, mat: THREE.Material) {
  const crown = new Section();
  // An undercut framed by a swept fringe and six long, curved nape locks.
  crown.form(0xeac2a0, [[-.018,.104,.102,-.046],[.067,.186,.181,-.044],
    [.215,.223,.212,-.03],[.39,.193,.199]], 16);
  crown.form(INK, [[.042,.183,.157,.07],[.22,.28,.258,.03],[.385,.276,.244,.009],
    [.496,.205,.197,.016],[.545,.082,.087,.046]], 16, 1);
  const ears = new Section();
  for (const s of [-1,1]) {
    for (let i = 0; i < 3; i++) {
      const x = s*(.045 + i*.073), z = .25 - .033*i;
      const end = -.048 - .027*i + .023*s;
      crown.form([0x424f68,0x374357,0x40516d][i], [
        [end,.004,.005,z+.033,x+s*.056], [.118,.073,.056,z+.009,x+s*.034],
        [.285,.101,.074,z-.016,x],[.437,.103,.085,z-.082,x*.78],[.527,.048,.042,.051,x*.42]
      ], 8, 1);
    }
    crown.form(NAVY, [[-.074,.008,.01,-.174,s*.252],[.15,.063,.08,-.105,s*.233],
      [.326,.068,.153,-.045,s*.214],[.49,.057,.101,-.019,s*.121]], 8);
    // Outer and inset ears articulate together when the character ducks.
    ears.form(INK, [[-.072,.138,.087,.01,s*.154],[.072,.115,.069,.036,s*.208],
      [.279,.006,.006,.046,s*.307]], 8);
    ears.form(0x57617c, [[.01,.084,.063,.066,s*.201],[.094,.076,.046,.077,s*.22],
      [.249,.005,.004,.062,s*.299]], 6);
    ears.form(AMBER, [[.026,.079,.02,-.016,s*.195],[.094,.071,.018,-.022,s*.211],
      [.228,.004,.004,.015,s*.288]], 6);
    crown.add(new THREE.CylinderGeometry(.103,.107,.061,10).rotateZ(Math.PI/2), INK,s*.266,.208,.014);
    crown.add(new THREE.CylinderGeometry(.081,.081,.065,10).rotateZ(Math.PI/2), SHALE,s*.272,.208,.014);
    crown.box(s<0?GOLD:CYAN,.02,.081,.037,s*.309,.21,.014);
  }
  // Visor follows the temple instead of sitting flat in front of the face.
  crown.form(INK, [[.106,.161,.071,-.181],[.152,.243,.116,-.152],
    [.251,.252,.12,-.149],[.278,.199,.095,-.145]], 16,.67);
  crown.form(0x20526b, [[.136,.164,.065,-.209],[.171,.226,.101,-.187],
    [.244,.226,.092,-.186]],16,.65);
  crown.form(CYAN, [[.18,.219,.099,-.191,0,.008],[.204,.221,.099,-.191,0,.008]],16,.66);
  for (let i = -2; i <= 2; i++) {
    const x = i*.084, z = -.235 + i*i*.014;
    crown.form(i%2 ? 0x394661 : NAVY, [
      [.235 + .031*((i+2)%3),.004,.01,z-.062,x-.041],
      [.341,.078,.064,z,x],[.446,.101,.083,z+.07,x+.026],[.531,.042,.057,-.041,x*.52]
    ], 8, 1);
  }
  crown.form(0x46516b, [[.433,.234,.209,.032,.015],[.516,.182,.178,.031],
    [.566,.065,.087,.03,-.044],[.585,.009,.012,.1,-.102]],12);
  // Small asymmetric clasp, visible in the rear camera between the locks.
  crown.box(INK,.24,.052,.049,.041,.26,.296,.009,-.14);
  crown.box(CYAN,.166,.015,.017,.062,.258,.321,0,-.14);
  crown.box(GOLD,.032,.076,.052,-.048,.272,.299,0,-.14);
  const head = crown.mount(torso,mat,0,.674,0);
  return { head, ears: ears.mount(head,mat,0,.44,0) };
}

export function makeTorso(parent: THREE.Group, mat: THREE.Material) {
  const jacket = new Section();
  jacket.form(NAVY, [[-.089,.321,.223,.026,0,.023],[.104,.245,.166],[.247,.231,.162],
    [.462,.289,.191,-.015],[.539,.303,.166],[.62,.178,.14]], 16);
  jacket.form(INK, [[.051,.285,.196,.007,0,.025],[.145,.268,.193,.008,0,.025]]);
  jacket.box(GOLD,.084,.069,.029,.023,.106,-.195,.009);
  // A pale weather cape over the shoulders and a diagonal harness.
  jacket.form(IVORY, [[.325,.302,.232,0,0,.089],[.449,.324,.219,0,0,.035],
    [.554,.328,.191],[.643,.19,.158]], 16);
  jacket.form(LINING,[[.115,.038,.017,-.134,-.201],[.188,.038,.024,-.161,-.138],
    [.288,.039,.051,-.213,-.061],[.381,.039,.033,-.234,.017],[.5,.039,.035,-.212,.124],
    [.594,.04,.037,-.139,.212]],8,.42);
  jacket.box(SHALE,.088,.072,.036,-.079,.272,-.265,.01,-.79);
  jacket.box(GOLD,.064,.034,.044,-.079,.272,-.265,0,-.79);
  for (const s of [-1,1]) {
    jacket.box(INK,.176,.143,.205,s*.26,.058,.027,.025,.091*s);
    jacket.box(s<0?SLATE:AMBER,.177,.07,.219,s*.26,.098,.027,.017,.091*s);
  }

  // The rear silhouette is a field satchel, offset rolled tarp and sample flask.
  jacket.box(LINING,.412,.403,.195,-.017,.328,.256,.052,-.054);
  jacket.box(0x666e79,.365,.278,.119,-.018,.281,.336,.033,-.055);
  jacket.box(IVORY,.37,.124,.083,-.018,.393,.37,.021,-.055);
  for (const s of [-1,1]) {
    jacket.box(INK,.044,.309,.04,s*.126-.018,.294,.399,.009,-.055);
    jacket.box(GOLD,.051,.052,.017,s*.126-.018,.3,.424,.006,-.055);
    jacket.box(IVORY,.026,.098,.013,s*.027-.02,.223,.397,0,s*.55);
  }
  jacket.add(new THREE.CylinderGeometry(.071,.071,.437,12).rotateZ(Math.PI/2),0x6e806f,-.01,.519,.313,-.05);
  for (const s of [-1,1]) {
    jacket.add(new THREE.CylinderGeometry(.075,.075,.043,12).rotateZ(Math.PI/2),INK,.135*s-.01,.519-.007*s,.313,-.05);
  }
  jacket.form(SHALE, [[.149,.046,.046,.243,.236],[.173,.064,.064,.243,.236],
    [.362,.064,.064,.243,.236],[.395,.037,.036,.243,.236]]);
  jacket.form(CYAN, [[.23,.066,.066,.243,.236],[.277,.066,.066,.243,.236]]);
  jacket.form(INK, [[.394,.039,.039,.243,.236],[.431,.039,.039,.243,.236]]);
  jacket.form(AMBER, [[.542,.236,.209,-.019,0,-.031],[.607,.312,.232,-.017,0,.025],[.685,.259,.218]]);
  jacket.form(GOLD, [[.598,.325,.247,-.018,0,.055],[.65,.315,.248,-.014,0,.028],
    [.742,.272,.218,-.004,0,-.021]],16);
  const torso = jacket.mount(parent,mat,0,.78);
  return { torso, ...makeHead(torso,mat) };
}

function makeCoattail(side: number, torso: THREE.Mesh, mat: THREE.Material) {
  // Wind-swept gored panels. Both hinge from the waist, clear the ankles,
  // and turn up to reveal a gold lining as the operator accelerates.
  const skirt = new Section();
  const ring = (t: number, edge: number): Ring => [
    -.51*t, .156+.062*t, edge+.032*t, .067*t, side*(.029*t+.019), -.079*t*side,
  ];
  skirt.form(LINING,[ring(1,.02),ring(.55,.029),ring(.21,.037),ring(0,.036)], 10);
  skirt.form(IVORY,[ring(.948,.023),ring(.892,.024)],10);
  skirt.form(side>0 ? GOLD : SLATE,[ring(.891,.024),ring(.818,.025)],10);
  skirt.form(NAVY,[ring(.81,.025),ring(.58,.033),ring(.21,.04),ring(0,.038)],10);
  return skirt.mount(torso,mat,side*.134,.105,.201);
}

export function makeSail(side: number, torso: THREE.Object3D, mat: THREE.Material) {
  const wing = new Section();
  // Three tapered vanes, each swept backwards along the span.
  for (let i = 0; i < 3; i++) {
    const length = (1.77-.265*i), z = i*.22, sweep = .1 + .18*i;
    const foil = tailored([[0,.028,.145,z],[length*.54,.038,.144,z+sweep*.33],
      [length*.91,.019,.086,z+sweep],[length,.004,.013,z+sweep+.1]],8,.74);
    wing.add(foil.rotateZ(-side*Math.PI/2),[IVORY,CYAN,0x216189][i]);
  }
  wing.add(new THREE.BoxGeometry(1.71,.065,.08).rotateY(-side*.065),INK,side*.831,0,-.09);
  wing.add(new THREE.BoxGeometry(.098,.074,.26).rotateY(side*.34),GOLD,side*1.5,0,.058);
  return wing.mount(torso,mat,side*.148,.595,.386);
}

export function makeLimbs(root: THREE.Group, torso: THREE.Mesh, mat: THREE.Material, side: number) {
  const thigh = new Section();
  thigh.form(LINING, [[-.35,.096,.1],[ -.248,.124,.13,-.018],[ -.168,.131,.148],[.018,.132,.141]]);
  thigh.form(INK, [[-.189,.14,.153],[ -.135,.137,.155]]);
  if (side > 0) thigh.box(SLATE,.073,.165,.165,.128,-.141,-.004,.016);
  const hip = thigh.mount(root,mat,side*.154,.78,0);
  const leg = new Section();
  leg.form(INK, [[-.32,.083,.098],[-.21,.093,.107,.008],[-.098,.112,.119,.01],[.037,.102,.11]]);
  leg.form(SLATE, [[-.107,.053,.028,-.111],[-.033,.097,.042,-.113],[.039,.086,.027,-.108]],8);
  leg.form(GOLD, [[-.211,.097,.113],[-.184,.102,.116]]);
  const knee = leg.mount(hip,mat,0,-.32,0);
  const boot = new Section();
  boot.form(INK, [[-.1585,.112,.179,-.046],[-.132,.121,.185,-.049],[-.094,.119,.181,-.049]]);
  boot.form(IVORY,[[-.092,.115,.18,-.049],[-.061,.119,.181,-.049],[-.018,.107,.149,-.022],[.059,.09,.111,.004]]);
  boot.form(NAVY, [[-.094,.101,.079,-.167],[-.041,.1,.068,-.16],[-.015,.069,.021,-.166]]);
  boot.form(SLATE, [[-.05,.105,.113,.008],[.028,.106,.118,.008],[.073,.112,.126,.008]]);
  boot.box(GOLD,.045,.084,.022,0,.027,.132);
  const ankle = boot.mount(knee,mat,0,-.30,0);

  const sleeve = new Section();
  sleeve.form(NAVY, [[-.319,.082,.094],[-.271,.107,.117],[-.228,.118,.12,.01],
    [-.161,.103,.116],[-.091,.125,.136],[.038,.09,.097]]);
  sleeve.form(side<0?IVORY:SHALE,[[-.136,.126,.139,0,0,.036*side],[-.047,.135,.15],
    [.037,.122,.124],[.081,.07,.084]]);
  sleeve.form(side<0?SLATE:GOLD,[[-.199,.117,.131,0,0,.02*side],[-.15,.122,.136,0,0,.02*side]]);
  const arm = sleeve.mount(torso,mat,side*.351,.516,0);
  const glove = new Section();
  glove.form(INK, [[-.35,.059,.067],[-.291,.081,.09],[-.2,.069,.079],[-.137,.083,.1],[.029,.093,.101]]);
  glove.form(side<0?SHALE:NAVY, [[-.182,.089,.093],[-.052,.099,.113,0,0,.028*side]]);
  glove.form(AMBER,[[-.214,.084,.084],[-.182,.087,.093]]);
  glove.box(INK,.066,.103,.074,-side*.056,-.272,-.052,.021);
  const elbow = glove.mount(arm,mat,0,-.292,0);
  return { side,hip,knee,ankle,arm,elbow,hem:makeCoattail(side,torso,mat),sail:makeSail(side,torso,mat) };
}

// Reuse the controller's animated staff socket and the colour-changing crystal.
// Both visual rigs keep the controller's phase crystal, swing and flight pivot.
export function prepareEquipment(player: PlayerController) {
  for (const part of player.group.children) {
    if (part !== player.staffGroup) part.visible = false;
  }
  for (const panel of player.gliderMesh.children) panel.visible = false;
  for (const part of player.staffGroup.children) part.position.y -= .85;
  const mat = fieldCloth();
  dressStaff(player.staffGroup, mat);
  return mat;
}

// An open asymmetrical gimbal keeps the skyline visible through its centre.
export function dressStaff(staff: THREE.Group, mat: THREE.Material) {
  const casing = new Section();
  for (const child of staff.children) {
    if (!(child instanceof THREE.Mesh)) continue;
    if (child.geometry instanceof THREE.TorusGeometry) child.visible = false;
    if (child.geometry instanceof THREE.CylinderGeometry) child.scale.set(.69,.94,.69);
    if (child.geometry instanceof THREE.OctahedronGeometry) child.scale.set(.52,.88,.52);
  }
  for (const [y, h, radius, color] of [
    [-1.032,.14,.044,SLATE],[-1.087,.025,.046,GOLD],[-.53,.27,.038,IVORY],
    [.677,.238,.038,IVORY],[.807,.048,.057,GOLD],[.86,.085,.078,INK],
  ]) casing.add(new THREE.CylinderGeometry(radius,radius,h,10),color,0,y,0);
  for (const side of [-1,1]) {
    const arc = new THREE.TorusGeometry(.316,.028,6,18,Math.PI*.8).rotateZ(side<0 ? .78*Math.PI : -.48*Math.PI);
    casing.add(arc,side<0?IVORY:NAVY,0,1.17,0);
    casing.box(GOLD,.065,.087,.068,side*.311,1.17,0,.008);
  }
  casing.box(IVORY,.074,.08,.094,0,.93,0,.012);
  casing.mount(staff,mat);
}
