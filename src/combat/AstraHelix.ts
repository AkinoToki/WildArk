import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { PlayerController } from '../player/PlayerController';

const warning = .8, sweep = 2;
const inner = .35, outer = 14, bend = 1.4, height = .32;
const samples = 64;
const blade = Array.from({length: samples + 1}, (_, i) => {
  const t = i / samples;
  const radius = THREE.MathUtils.lerp(inner,outer,t);
  const sin = Math.sin(-bend*t), cos = Math.cos(-bend*t);
  return { radius, sin, cos, x:radius*sin, z:radius*cos };
});

// Both arms share one draw. The bright ridge and the contact sweeps follow
// the same spine. The wider, optional wake behind it is purely cosmetic.
function ribbon(wake: boolean) {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const bands = wake
    ? [[-1.08,-.21,0x002fa7],[-.55,-.14,0x1e64ff],[-.17,0,0x38bdf8]]
    : [[-.22,-.07,0x002fa7],[0,.07,0x38bdf8],[.19,0,0xf3faff]];
  for (const side of [1,-1]) {
    for (let i = 0; i <= samples; i++) {
      const { x,z,sin,cos } = blade[i];
      const taper = Math.min(1,.1 + Math.min(i,samples-i)/5);
      for (let j = 0; j < bands.length; j++) {
        const [offset,dy,color] = bands[j];
        const k = positions.length/3;
        positions.push(side*(x + offset*taper*cos),dy*taper,side*(z - offset*taper*sin));
        new THREE.Color(color).toArray(colors,k*3);
        if (i && j) {
          const prev = k - bands.length;
          indices.push(prev-1,prev,k,k,k-1,prev-1);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  return geometry;
}

type Actor = Pick<PlayerController,'position' | 'damage'>;

export class AstraHelix {
  private readonly root = new THREE.Group();
  private readonly edge = new THREE.Mesh(ribbon(false),new THREE.MeshBasicMaterial({
    side:THREE.DoubleSide, vertexColors:true, toneMapped:false,
  }));
  private readonly wake = new THREE.Mesh(ribbon(true),new THREE.MeshBasicMaterial({
    side:THREE.DoubleSide, transparent:true, opacity:.48, depthWrite:false, vertexColors:true, toneMapped:false,
  }));
  private readonly telegraph = new THREE.MeshBasicMaterial({
    side:THREE.DoubleSide, color:0xff743d, depthWrite:false, transparent:true, toneMapped:false,
  });
  private readonly live = this.edge.material;
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly lastPlayer = new THREE.Vector3();
  private elapsed = 0;
  private yaw = 0;
  private connected = false;

  constructor(private readonly physics: PhysicsWorld) {
    this.root.name = 'Astra · Helix';
    this.wake.material.forceSinglePass = this.telegraph.forceSinglePass = true;
    this.root.add(this.edge,this.wake);
  }

  get active() { return this.root.parent !== null; }

  start(origin: THREE.Vector3, target: THREE.Vector3) {
    const dx = target.x-origin.x, dz = target.z-origin.z;
    const t = THREE.MathUtils.clamp((Math.hypot(dx,dz)-inner)/(outer-inner),0,1);
    // The leading edge is just short of the target when the warning ends.
    // Subsequent movement can clear the lane, as the cast never retargets.
    this.yaw = Math.atan2(dx,dz) + bend*t - .55;
    this.elapsed = 0;
    this.connected = false;
    this.lastPlayer.copy(target);
    this.root.position.set(origin.x,.10,origin.z);
    this.root.rotation.y = this.yaw;
    this.edge.material = this.telegraph;
    this.telegraph.opacity = .55;
    this.wake.visible = false;
    if (!this.active) this.physics.scene.add(this.root);
  }

  clear() {
    this.root.removeFromParent();
  }

  update(dt: number, player: Actor, highEffects: boolean) {
    if (!this.active || dt <= 0) return;
    this.elapsed = Math.min(warning+sweep,this.elapsed+dt);
    if (this.elapsed <= warning) {
      this.telegraph.opacity = .55 + .45*this.elapsed/warning;
    } else {
      const before = this.root.rotation.y;
      const after = this.yaw + Math.PI*(this.elapsed-warning)/sweep;
      this.edge.material = this.live;
      this.wake.visible = highEffects;
      this.root.position.y = height;
      this.root.rotation.y = after;
      if (!this.connected) this.sweepBlades(before,after,player);
    }
    this.lastPlayer.copy(player.position);
    if (this.elapsed >= warning+sweep-1e-8) this.clear();
  }

  private sweepBlades(before: number, after: number, player: Actor) {
    const origin = this.root.position;
    const radius = Math.hypot(player.position.x-origin.x,player.position.z-origin.z);
    const reach = .7 + player.position.distanceTo(this.lastPlayer);
    // Keep even a skipped tick's outermost chord within 2 cm of the arc.
    const steps = Math.ceil((after-before)/.1);
    let sin = Math.sin(before), cos = Math.cos(before);
    for (let i = 1; i <= steps; i++) {
      const angle = THREE.MathUtils.lerp(before,after,i/steps);
      const nextSin = Math.sin(angle), nextCos = Math.cos(angle);
      for (const p of blade) {
        if (Math.abs(radius-p.radius) > reach) continue;
        for (let side = -1; side <= 1; side += 2) {
          this.from.set(origin.x + side*(p.x*cos+p.z*sin),height,origin.z + side*(p.z*cos-p.x*sin));
          this.to.set(origin.x + side*(p.x*nextCos+p.z*nextSin),height,origin.z + side*(p.z*nextCos-p.x*nextSin));
          if (player.damage.contact(this.from,this.to,true)) {
            this.connected = true;
            return;
          }
        }
      }
      sin = nextSin;
      cos = nextCos;
    }
  }
}
