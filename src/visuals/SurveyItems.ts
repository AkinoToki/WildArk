import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PaintedParts } from './CargoCase';

const ink = 0x1a2230, steel = 0x435367, white = 0xeae8d9, gold = 0xffb42d;
const cyan = 0x51ecff, violet = 0xbe82ff, ember = 0xff481f;
const tau = Math.PI * 2;

type Section = [height: number, radius: number, tint: number];

// Closed at the tips. Each long face keeps its own normal and value, even
// in shadow where the colour of a crystal mainly comes from its emission.
function crystal(sides: number, rows: Section[]) {
  const xyz: number[] = [], colors: number[] = [], indices: number[] = [];
  for (let i = 0; i < sides; i++) {
    const k = [1, .53, .85, .45, 1.1, .71][i % 6];
    for (let j = 1; j < rows.length; j++) {
      const base = xyz.length / 3;
      for (const [y, r, color] of [rows[j-1], rows[j]]) {
        const c = new THREE.Color(color).multiplyScalar(k);
        for (const side of [i, i+1]) {
          const angle = side * tau / sides;
          xyz.push(Math.sin(angle)*r, y, Math.cos(angle)*r);
          colors.push(c.r, c.g, c.b);
        }
      }
      if (rows[j-1][1]) indices.push(base,base+1,base+2);
      if (rows[j][1]) indices.push(base+2,base+1,base+3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function batch(casework: PaintedParts, lights: PaintedParts, ...stones: THREE.BufferGeometry[]) {
  const layers = [casework.merge(), lights.merge(), ...stones];
  for (const [i, part] of layers.entries()) {
    part.deleteAttribute('paintFinish');
    part.deleteAttribute('uv');
    const emission = new Float32Array(part.getAttribute('position').count);
    emission.fill(i === 0 ? 0 : i === 1 ? 1.8 : 1.25);
    part.setAttribute('lumen', new THREE.BufferAttribute(emission, 1));
  }
  return mergeGeometries(layers);
}

// Keep the status colour on MeshStandardMaterial.color for PhysicsWorld.
// A frozen or bound red crystal must turn blue or green, not go black.
function itemPaint() {
  const m = new THREE.MeshStandardMaterial({vertexColors: true, roughness: .62, metalness: .19});
  m.customProgramCacheKey = () => 'survey-item';
  m.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute float lumen; varying float vLumen;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vLumen = lumen;');
    shader.fragmentShader = 'varying float vLumen;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        float value = max(vColor.r, max(vColor.g, vColor.b));
        float tint = 1. - min(diffuse.r, min(diffuse.b, diffuse.g));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * value, tint);
      `).replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        totalEmissiveRadiance += vLumen * diffuseColor.rgb;
        #if NUM_HEMI_LIGHTS > 0
          totalEmissiveRadiance += .2 * hemisphereLights[0].skyColor * diffuseColor.rgb;
        #endif
      `);
  };
  return m;
}

const collectiblePaint = itemPaint();
let cell: THREE.BufferGeometry, instrument: THREE.BufferGeometry, cluster: THREE.BufferGeometry;

function capacitor() {
  const shell = new PaintedParts(), lights = new PaintedParts();
  for (const sign of [-1, 1]) {
    shell.cylinder(.286, .084, [0, sign*.38, 0], ink);
    shell.cylinder(.246, .054, [0, sign*.448, 0], white);
    lights.cylinder(.183, .032, [0, sign*.49, 0], cyan);
    shell.cylinder(.143, .04, [0, sign*.52, 0], steel);
  }
  for (let i=0; i<4; i++) {
    shell.turn = lights.turn = tau*i/4;
    shell.bevel([.124,.81,.106], [0,0,.293], ink, .025);
    shell.bevel([.158,.27,.115], [0,-.299,.342], white, .03);
    shell.bevel([.158,.146,.115], [0,.36,.342], gold, .03);
    lights.box([.045,.289,.02], [0,.074,.342], cyan);
    // A solid dark chevron reads against the exposed cell from any side.
    shell.turn += tau/8;
    for (const side of [-1,1]) {
      shell.box([.183,.06,.032], [side*.066,.006,.275], ink, -side*.59);
    }
  }
  return batch(shell, lights, crystal(8, [
    [-.36,0,0x086292],[-.29,.245,0x0086da], [.12,.268,cyan], [.3,.24,0xbcfaff], [.36,0,cyan],
  ]));
}

function resonator() {
  const shell = new PaintedParts(), lights = new PaintedParts();
  const heart = crystal(6, [
    [-.665,0,0x6f67ff],[-.16,.35,0x6332ac],[.14,.375,violet],[.64,0,0xf9baff],
  ]);
  // Two broken enamel hoops tilt around the same axle. Clear gaps let
  // the violet shard remain visible when the pickup tumbles end over end.
  for (const side of [-1,1]) {
    const r = side === 1 ? .834 : .688;
    const tilt = side * .69;
    for (let i=0; i<4; i++) {
      const arc = (radius: number, width: number, length: number) =>
        new THREE.TorusGeometry(radius, width, 6, 9, length)
          .rotateZ((i+.5)*tau/4-length/2).rotateY(tilt);
      shell.add(arc(r,.055,1.365), [0,0,0], side === 1 ? white : ink);
      lights.add(arc(r-.06,.014,1.244), [0,0,0], violet);
    }
    shell.cylinder(.113,.196,[0,side*.834,0],ink);
    shell.cylinder(.084,.045,[0,side*.922,0],gold);
    lights.cylinder(.125,.028,[0,side*.803,0],violet);
    shell.turn = lights.turn = tilt;
    for (const s of [-1,1]) {
      shell.bevel([.126,.217,.135],[s*r,0,0],steel,.035);
      lights.box([.014,.108,.059],[s*(r+.064),0,0],violet);
    }
    shell.turn = lights.turn = 0;
  }
  return batch(shell, lights, heart);
}

function volatileGeode() {
  const shell = new PaintedParts(), lights = new PaintedParts();
  const shards: THREE.BufferGeometry[] = [];
  // A rounded dark heel sits on the same 85 cm support sphere as the
  // outlying tips. All pieces rotate around the Rapier centre.
  // Keep the orange telltale visible even after the crystals roll face down.
  let y = .06, radius = .755;
  function band(bottom: number, nextRadius: number, color: number, open = true) {
    const shape = new THREE.CylinderGeometry(radius,nextRadius,y-bottom,12,1,open);
    (color === ember ? lights : shell).add(shape,[0,(y+bottom)*.5,0],color);
    radius = nextRadius;
    y = bottom;
  }
  band(-.01,.822,ink,false);
  band(-.072,.812,ember);
  band(-.29,.767,steel);
  band(-.52,.662,ink);
  band(-.674,.514,steel);
  band(-.746,.401,ember);
  band(-.811,.251,ink);
  band(-.843,.101,0x672e24);
  band(-.85,0,ember);
  for (let i=0; i<6; i++) {
    const angle = tau*i/6;
    shell.turn = lights.turn = angle;
    shell.bevel([.42,.201,.073],[0,-.119,.764],ink,.033);
    shell.box([.304,.113,.014],[0,-.133,.803], i%2 ? white : gold);
    for (const dx of [-.067,.067]) shell.box([.044,.116,.012],[dx,-.133,.814],ink,-.45);
    const tilt = i%2 ? .87 : 1.155;
    shards.push(crystal(5, [
      [.14,0,ink],[.43,.28,0x842334],[.625,.212,0xf33b22],[.849,0,0xff9857],
    ]).rotateX(tilt).rotateY(angle));
    shards.push(crystal(5, [
      [.1,0,ink],[.368,.28,0x321428],[.676,.164,0x350b1a],[.844,0,0xbc2123],
    ]).rotateX(1.327).rotateY(angle+.44));
  }
  shards.push(crystal(6, [
    [-.12,0,ink],[.3,.342,0xb21b1b],[.622,.302,ember],[.85,0,0xffbc74],
  ]));
  return batch(shell, lights, ...shards);
}

function item(name: string, geometry: THREE.BufferGeometry, paint = collectiblePaint) {
  const mesh = new THREE.Mesh(geometry, paint);
  mesh.name = name;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

export function buildSpNode() {
  return item('Field recharge cell', cell ??= capacitor());
}

export function buildResonanceCore() {
  return item('Sky resonance core', instrument ??= resonator());
}

export function buildVolatileCluster() {
  const mesh = item('Volatile geode', cluster ??= volatileGeode(), itemPaint());
  mesh.addEventListener('removed', () => mesh.material.dispose());
  return mesh;
}
