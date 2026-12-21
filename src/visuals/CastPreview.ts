import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { PHASE_CONFIGS } from '../arts/EnergyCircuit';
import { isGrass, meadowHeight } from '../physics/MeadowReactions';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';
import { FLOE_HALF, FLOE_DEPTH } from '../physics/IcePlacement';
import { aimCast, HIGH_ART_THRESHOLD, isFrostMachine } from '../player/CastTarget';
import type { PlayerController } from '../player/PlayerController';

type V = THREE.Vector3;
const up = new THREE.Vector3(0, 1, 0);
const white = new THREE.Color(1.7, 1.8, 1.9);
const capacity = 256;
const tau = 2 * Math.PI;

/** World-space blueprints. A single translucent batch respects occlusion, never
 * touches the physics scene and is completely dormant outside aiming. */
export class CastPreview {
  public label = '';
  public blocked = false;
  private readonly xyz = new THREE.BufferAttribute(new Float32Array(capacity*4*3), 3);
  private readonly rgba = new THREE.BufferAttribute(new Float32Array(capacity*4*4), 4);
  private readonly mesh: THREE.Mesh;
  private readonly tint = new THREE.Color();
  private readonly view = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly c = new THREE.Vector3();
  private readonly d = new THREE.Vector3();
  private readonly frame = new THREE.Quaternion();
  private readonly corners = Array.from({length: 8}, () => new THREE.Vector3());
  private width = .02;
  private time = 0;
  private count = 0;

  constructor(scene: THREE.Scene, private readonly physics: PhysicsWorld) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', this.xyz.setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', this.rgba.setUsage(THREE.DynamicDrawUsage));
    const indices: number[] = [];
    for (let i=0; i<capacity*4; i+=4) indices.push(i,i+1,i+2, i,i+2,i+3);
    geo.setIndex(indices);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      vertexColors:true, transparent:true, depthWrite:false, side:THREE.DoubleSide, forceSinglePass:true,
    }));
    this.mesh.name = 'Cast preview';
    this.mesh.visible = this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);
  }

  private vertex(p: V, color: THREE.Color, alpha: number, offset = 0) {
    const i = this.count++, s = this.side;
    this.xyz.setXYZ(i,p.x+s.x*offset,p.y+s.y*offset,p.z+s.z*offset);
    this.rgba.setXYZW(i,color.r,color.g,color.b,alpha);
  }

  // Extrude along the screen normal to each stroke. Thin strokes stay
  // legible when a field is seen from ankle height or along a cliff face.
  private line(a: V, b: V, size: number, opacity: number, color = this.tint) {
    this.side.subVectors(b,a).cross(this.view).normalize().multiplyScalar(this.width*size);
    this.vertex(a,color,opacity,-1);
    this.vertex(b,color,opacity,-1);
    this.vertex(b,color,opacity,1);
    this.vertex(a,color,opacity,1);
  }

  private ring(center: V, normal: V, radius: number, dashed = false) {
    const { a,b,c,d,frame } = this;
    frame.setFromUnitVectors(up,normal);
    // Follow the same triangles as the grass. A flat preview would disappear
    // inside rising terrain, or project over the player at the next crest.
    const ground = !dashed && normal.y > .65 &&
      Math.abs(center.y-meadowHeight(center.x,center.z)) < .28;
    const clearance = isGrass(center.x,center.z,this.physics.waterBounds) ? .26 : .12;
    const polar = (p: V, r: number, t: number) => {
      p.set(Math.cos(t)*r,0,Math.sin(t)*r).applyQuaternion(frame).add(center);
      if (ground) {
        p.y = meadowHeight(p.x,p.z)+clearance;
        if (this.physics.isInWater(p)) p.y = Math.max(p.y,this.physics.waterBounds.surfaceY+.12);
      }
    };
    for (let i=0; i<64; i++) {
      if (dashed && i%8 >= 5) continue;
      const t = i*tau/64 + (dashed ? this.time*.34 : 0);
      polar(a,radius,t);
      polar(b,radius,t+tau/64);
      this.line(a,b,1.45,.81);
      if (i%8 < 2) this.line(a,b,.7,.95,white);
      if (!dashed) {
        // A faint graduated skirt inside the actual radius.
        polar(c,radius*.8,t+tau/64);
        polar(d,radius*.8,t);
        this.vertex(a,this.tint,.32);
        this.vertex(b,this.tint,.32);
        this.vertex(c,this.tint,0);
        this.vertex(d,this.tint,0);
      }
    }
  }

  private arrow(center: V, normal: V, radius: number) {
    const { a,b,c,d } = this;
    const len = radius*.67;
    a.copy(center).addScaledVector(normal,.1);
    b.copy(a).addScaledVector(normal,len);
    this.line(a,b,2.1,.94);
    this.line(a,b,.8,.96,white);
    d.crossVectors(this.view,normal).normalize();
    for (const sign of [-1,1]) {
      c.copy(b).addScaledVector(normal,-len*.21).addScaledVector(d,len*.15*sign);
      this.line(c,b,2.6,.95);
      this.line(c,b,.8,.94,white);
    }
  }

  private iceBox(hit: V, floe?: V) {
    // Match spawnIceCube's initial box, before buoyancy/settling.
    const size = 1.65, half = floe ? FLOE_HALF : size*.5, height = floe ? FLOE_DEPTH/2 : half;
    const {x,z} = floe ?? hit;
    const y = floe ? floe.y : hit.y;
    const v = this.corners;
    for (let i=0;i<8;i++) {
      v[i].set(x+(i&1 ? half:-half), y+(i&2 ? height:-height), z+(i&4 ? half:-half));
    }
    for (const axis of [1,2,4]) {
      const u = axis===1 ? 2:1, w = axis===4 ? 2:4;
      for (const start of [0,axis]) {
        for (const j of [start,start|u,start|u|w,start|w]) this.vertex(v[j],this.tint,.095);
      }
      for (let i=0;i<8;i++) {
        if (i&axis) continue;
        const a = v[i], b = v[i|axis];
        this.line(a,b,1.6,.94);
        this.line(a,this.a.lerpVectors(a,b,.2),.82,1,white);
        this.line(b,this.b.lerpVectors(a,b,.8),.82,1,white);
      }
    }
  }

  private ladder(hit: V, normal: V, height: number) {
    const base = this.c.copy(hit);
    const step = this.d.crossVectors(up,normal).normalize();
    base.addScaledVector(normal,.17);
    for (const offset of [-.45,.45]) {
      this.a.copy(base).addScaledVector(step,offset);
      this.b.copy(this.a).addScaledVector(up,height);
      this.line(this.a,this.b,1.6,.85);
    }
    for (let i=0; i<Math.floor(height/.85); i++) {
      this.a.copy(base).addScaledVector(step,-.45).addScaledVector(up,.45+i*.85);
      this.b.copy(this.a).addScaledVector(step,.9);
      this.line(this.a,this.b,1,.66,i%3 ? this.tint : white);
    }
  }

  private anchor(body: SandboxBody) {
    const p = this.physics.getBodyPos(body);
    // Ball colliders expose a radius, cuboids have half-extents.
    const shape = body.collider.shape;
    const r = shape instanceof RAPIER.Ball ? shape.radius :
      shape instanceof RAPIER.Cuboid ? Math.hypot(shape.halfExtents.x,shape.halfExtents.y,shape.halfExtents.z) : 1;
    this.ring(p,this.view,r+.16,true);
    return p;
  }

  update(player: PlayerController, camera: THREE.Camera, aiming: boolean, dt: number) {
    this.label = '';
    this.blocked = false;
    this.mesh.visible = false;
    if (!aiming || player.locomotion === 'defeated' || player.locomotion === 'rolling' || player.castTimer > .08) return;
    const phase = player.activePhase;
    const heavy = player.chargeRatio >= HIGH_ART_THRESHOLD;
    if (!player.energy.canAfford(phase,heavy ? 't2':'t1')) return;
    const {dir,hit,water,floe,cube,vine} = aimCast(this.physics,camera,heavy,phase);
    const brace = !heavy && phase === 'bio'
      ? this.physics.planGroundBrace?.(player.position, hit, player.locomotion === 'dodging') : undefined;
    const pending = phase === 'bio' ? this.physics.pendingTetherTarget : null;
    this.time += dt;
    this.view.copy(dir);
    this.tint.set(PHASE_CONFIGS[phase].colorHex).multiplyScalar(1.45);
    this.count = 0;
    this.width = THREE.MathUtils.clamp((hit?.distance ?? 15)*.0017,.021,.08);
    const first = pending && !pending.state.destroyed ? this.anchor(pending) : null;
    if (brace && 'blocked' in brace) {
      this.blocked = true;
      this.label = brace.blocked;
    } else if (hit) {
      const { point,normal,body } = hit;
      const traits = body?.state.traits;
      const unit = traits?.has('CombatUnit');
      const movable = unit || traits?.has('MovableBody');
      const wall = Math.abs(normal.y) < .35;
      const wet = this.physics.isInWater(point);
      const center = point.clone().addScaledVector(normal,.115);
      if (wet) center.y = Math.max(center.y,this.physics.waterBounds.surfaceY+.12);
      if (cube===null || vine===null) {
        this.label='空间不足';
        this.blocked=true;
        this.ring(center,normal,.4);
      } else if (phase === 'thermal') {
        this.label = heavy ? '炎爆' : traits?.has('Meltable') ? '融冰' :
          !traits?.has('Flammable') && !unit && this.physics.climate.canSteam(point) ? '蒸汽升流' : '引燃';
        this.ring(center,normal,heavy ? PHASE_CONFIGS.thermal.t2.explosionRadius ?? 5.5 : 1.65);
      } else if (phase === 'cryo') {
        if (body && traits?.has('BrittleRock')) {
          this.label = '脆化';
          this.anchor(body);
        } else if (body && isFrostMachine(body)) {
          this.label = body.isWindmill ? '减速' : '冻停';
          this.anchor(body);
        } else if (!heavy && (body?.isIceFloe || floe === null)) {
          this.blocked = true;
          this.label = body?.isIceFloe ? '已结冰' : '空间不足';
        } else if ((heavy && !unit) || floe) {
          this.label = !heavy && water ? '浮冰' : '造冰';
          this.iceBox(cube ?? point, floe ?? undefined);
        } else if (body && unit) {
          this.label = heavy ? '冻结' : '寒冷';
          this.anchor(body);
        } else {
          const scale = this.physics.climate.frostAt(point);
          this.label = scale > 1.04 ? '湿地冰道' : '冰滑道';
          this.ring(center,normal,3*scale);
        }
      } else if (phase === 'kinetic') {
        if (heavy && body && movable) {
          this.label = '定影';
          this.anchor(body);
        } else {
          this.label = this.physics.climate.state.wind > .65 ? '强风弹板' : '斥力板';
          const r = heavy ? 3.3 : 2.4;
          this.ring(center,normal,r);
          this.arrow(center,normal,r*this.physics.climate.padScale);
        }
      } else if (brace) {
        this.label = '藤索锚定';
        this.ring(center,normal,.48);
        this.a.copy(player.position).y += .85;
        this.line(this.a,center,1.2,.9);
      } else if (heavy && wall && traits?.has('ClimbableWall')) {
        this.label = '藤梯';
        if (vine) this.ladder(vine.base,normal,vine.height);
      } else if (body && traits?.has('Mechanical')) {
        this.label = '卡停';
        this.anchor(body);
      } else if (heavy && body && movable) {
        this.label = first && body !== pending ? '连接' : unit ? '束缚' : '选锚点';
        if (body !== pending) {
          const second = this.anchor(body);
          if (first) {
            for (let i=0;i<24;i++) {
              const u = (i + (this.time*3)%1)/24;
              this.line(this.a.lerpVectors(first,second,u),this.b.lerpVectors(first,second,u+.025),1.3,.93,i%4 ? this.tint:white);
            }
          }
        }
      } else if (heavy && wall) {
        this.label = '藤梯';
        if (vine) this.ladder(vine.base,normal,vine.height);
      } else {
        this.label = unit ? '束缚' : '复绿';
        this.ring(center,normal,heavy ? 4.8:3);
      }
    }
    if (!this.count) return;
    this.mesh.geometry.setDrawRange(0,this.count/4*6);
    this.mesh.visible = true;
    for (const attr of [this.xyz,this.rgba]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0,this.count*attr.itemSize);
      attr.needsUpdate = true;
    }
  }
}
