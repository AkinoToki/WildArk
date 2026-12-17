import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { beacons, type HighlandTrials } from '../sandbox/HighlandTrials';
import { PaintedParts, cargoPaint, Finish } from './CargoCase';
import { reflectInLake } from './LakeReflection';

const tau = 2 * Math.PI;
const ink = 0x1d2930, slate = 0x48606b, pearl = 0xe3e7de, amber = 0xffb61e;

// The walkable surface stays clear. Only the inlaid projector is solid-looking;
// the light above it can be walked through from any approach.
function projector() {
  const parts = new PaintedParts();
  parts.add(new THREE.CylinderGeometry(.79, .86, .046, 8, 1, false, tau/16),
    [0,.023,0], ink, 0, Finish.Steel);
  parts.cylinder(.53, .018, [0,.055,0], slate);
  parts.add(new THREE.CylinderGeometry(.32,.35,.016,32), [0,.072,0], ink);
  parts.add(new THREE.TorusGeometry(.27,.014,6,32).rotateX(-tau/4), [0,.083,0], 0x79e7ec);
  for (let i=0; i<8; i++) {
    parts.turn = i*tau/8;
    parts.bevel([.405,.047,.216], [0,.065,.594], i%2 ? slate : pearl, .018, Finish.Enamel);
    parts.box([.218,.006,.046], [0,.091,.59], ink);
    parts.box([.15,.006,.025], [0,.096,.59], i%2 ? 0x79e7ec : amber);
    for (const x of [-.156,.156]) parts.cylinder(.018,.012,[x,.091,.59],ink);
  }
  return parts.mesh(cargoPaint());
}

function lensGeometry() {
  const parts = new PaintedParts();
  const cut = new THREE.OctahedronGeometry(.225).scale(1,1.85,1);
  const tint = new THREE.Color();
  parts.add(cut,[0,0,0],(x,y) => tint.setScalar(.54 + .98*y + 1.46*x));
  for (let i=0; i<4; i++) {
    const angle = i*tau/4;
    const arc = new THREE.TorusGeometry(.49,.018,6,12,tau/4-.36).rotateZ(angle+.18);
    parts.add(arc,[0,0,0],0xffffff);
    parts.box([.126,.046,.046],[.49*Math.cos(angle),.49*Math.sin(angle),0],0xffffff,angle);
  }
  for (const y of [-.18,.18]) {
    const ring = new THREE.TorusGeometry(.288,.01,5,28).rotateX(tau/4);
    parts.add(ring,[0,y,0],0xffffff);
  }
  return parts.merge();
}

// Vertex alpha fades out the top of each shell without a texture or bloom.
function shell(radius: number, tint: number, opacity: number) {
  const geometry = new THREE.CylinderGeometry(1.6*radius,radius,38,16,8,true).translate(0,19,0);
  const { r,g,b } = new THREE.Color(tint);
  const uv = geometry.getAttribute('uv');
  const rgba = new THREE.BufferAttribute(new Float32Array(uv.count * 4), 4);
  for (let i=0; i<uv.count; i++) {
    rgba.setXYZW(i,r,g,b,opacity*(1-uv.getY(i))**1.6);
  }
  geometry.setAttribute('color',rgba);
  return geometry;
}

function makePillar() {
  const geometry = mergeGeometries([shell(.073,0xd8ffff,.73),shell(.41,0x48eeff,.12)])!;
  const mesh = new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({
    transparent:true, depthWrite:false, vertexColors:true, toneMapped:false,
  }));
  mesh.visible = false;
  return mesh;
}

type Region = 'rift' | 'tower';
type Signals = Pick<HighlandTrials, Region | 'riftReady' | 'rotorStopped'>;

/** LakeBeacon already owns the third column and its ferry restoration sequence. */
export class HighlandBeacons {
  private readonly sites;
  private time = 0;

  constructor(scene: THREE.Scene) {
    const plate = projector(), optics = lensGeometry(), beam = makePillar();
    this.sites = (['rift','tower'] as const).map(region => {
      const root = new THREE.Group();
      const { x, y, z } = beacons[region];
      root.name = region + ' beacon';
      root.position.set(x,y,z);
      const base = plate.clone();
      const lens = new THREE.Mesh(optics,new THREE.MeshBasicMaterial({
        color:amber, transparent:true, opacity:.68, depthWrite:false, vertexColors:true, toneMapped:false,
      }));
      lens.position.y = .91;
      const pillar = beam.clone();
      base.name = 'Projector';
      lens.name = 'Lens';
      pillar.name = 'Pillar';
      root.add(base,lens,pillar);
      reflectInLake(root);
      scene.add(root);
      return {region,lens,pillar,rise:0};
    });
  }

  update(dt: number, trials: Signals): void {
    this.time += dt;
    for (const site of this.sites) {
      const {region,lens,pillar} = site;
      const active = trials[region];
      const ready = region === 'rift' ? trials.riftReady : trials.rotorStopped;
      site.rise = active ? Math.min(1,site.rise+dt) : 0;
      const lift = THREE.MathUtils.smoothstep(site.rise,0,1);
      const pulse = Math.sin(this.time * (ready ? 3.8 : 1.8));
      lens.material.color.setHex(active ? 0x82ffff : ready ? 0xffe397 : amber);
      lens.material.opacity = active || ready ? .87+.09*pulse : .62+.08*pulse;
      lens.position.y = .91 + (ready || active ? .35 : 0) + .88*lift + .055*pulse;
      lens.rotation.y = this.time*.55 + tau*lift;
      lens.scale.setScalar(ready || active ? 1 : .81);
      pillar.visible = active;
      pillar.position.y = lens.position.y;
      pillar.scale.y = lift;
    }
  }
}
