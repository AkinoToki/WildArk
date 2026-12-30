import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { ImpactEvent } from '../core/ImpactEvent';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { meadowHeight } from '../physics/MeadowReactions';
import type { RegionId } from '../world/WorldRegistry';
import { inShaft, terrainInterval, sampleWorldHeight } from '../world/WorldTerrain';
import { vfxMasks } from './VfxMasks';
import fragmentShader from './GroundDecals.glsl?raw';

const capacity = 20, maxRadius = 3.2;
const styles = { thermal: 0, cryo: 1, kinetic: 2, bio: 3, star: 4 };
const duration = [7, 6, 4, 5, 7.5];
const solid = RAPIER.QueryFilterFlags.ONLY_FIXED | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const corners = [0, 2, 1, 2, 3, 1];

// Each footprint intersects at most 5 x 5 two-metre terrain cells. A ramp
// or deck uses just one rectangle, cropped in the collider's local frame.
class Print {
  readonly center = new THREE.Vector3();
  readonly tilt = new THREE.Quaternion();
  surface: 'meadow' | 'plateau' | 'deck' = 'deck';
  region?: RegionId;
  left = 0; right = 0; near = 0; far = 0;
  radius = 0; born = 0; style = 0;
}

/** A single transparent draw. Only contacts query Rapier. The stream is
 * rebuilt on insertion/expiry, not every frame during the dissolve. */
export class GroundDecals {
  private readonly pool = Array.from({length: capacity}, () => new Print());
  private readonly clock = {value: 0};
  private readonly geometry = new THREE.BufferGeometry();
  private readonly data = new THREE.InterleavedBuffer(new Float32Array(capacity * 25 * 6 * 8), 8);
  private readonly mesh: THREE.Mesh;
  private readonly ray = new RAPIER.Ray({x:0,y:0,z:0},{x:0,y:-1,z:0});
  private readonly point = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private readonly rotation = new THREE.Quaternion();
  private world: RAPIER.World;
  private region?: RegionId;
  private readonly water = { value: 0 };
  private count = 0;
  private limit = capacity;
  private dirty = false;

  constructor(private readonly physics: PhysicsWorld) {
    this.world = physics.world;
    const { minX, minZ, maxX, maxZ } = physics.waterBounds;
    const mat = new THREE.ShaderMaterial({
      transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-5,
      uniforms: { ...vfxMasks, uTime:this.clock, uLake:{value:new THREE.Vector4(minX,minZ,maxX,maxZ)},
        uWater:this.water },
      vertexShader: `
        attribute vec3 stamp;
        varying vec3 worldPoint, mark;
        varying vec2 offset;
        void main() {
          worldPoint = position;
          mark = stamp;
          offset = uv;
          gl_Position = projectionMatrix * viewMatrix * vec4(position,1.);
        }`,
      fragmentShader,
    });
    this.data.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', new THREE.InterleavedBufferAttribute(this.data,3,0));
    this.geometry.setAttribute('uv', new THREE.InterleavedBufferAttribute(this.data,2,3));
    this.geometry.setAttribute('stamp', new THREE.InterleavedBufferAttribute(this.data,3,5));
    this.mesh = new THREE.Mesh(this.geometry,mat);
    this.mesh.name = 'Arts · Ground traces';
    this.mesh.frustumCulled = false;
    this.reset();
    physics.scene.add(this.mesh);
  }

  setQuality(high: boolean) {
    this.limit = high ? capacity : 8;
    while (this.count > this.limit) this.remove(0);
  }

  reset() {
    this.world = this.physics.world;
    this.region = undefined;
    this.water.value = this.physics.waterBounds.surfaceY;
    this.count = this.clock.value = 0;
    this.mesh.visible = this.dirty = false;
    this.geometry.setDrawRange(0,0);
  }

  emit(e: ImpactEvent) {
    const { kind, strength } = e;
    if (kind !== 'cast' && kind !== 'explosion' && kind !== 'release' && kind !== 'shatter' &&
        !(kind === 'land' && strength >= .64)) return;
    const contact = kind === 'cast' || kind === 'land';
    this.place(e.position,e.radius * (.35 + .21 * strength),styles[e.phase],
      contact ? .2 : Math.min(1.45,e.radius),kind === 'cast' ? e.direction : undefined);
  }

  star(position: THREE.Vector3, radius: number) {
    this.place(position,radius,styles.star,1.75);
  }

  private remove(i: number) {
    const spare = this.pool[i];
    this.pool.copyWithin(i,i+1,this.count);
    this.pool[--this.count] = spare;
    this.dirty = true;
  }

  private place(p: THREE.Vector3, size: number, style: number, drop: number, dir?: THREE.Vector3) {
    if (this.world !== this.physics.world) this.reset();
    if (!(size > 0)) return;
    const origin = this.ray.origin;
    origin.x = p.x; origin.z = p.z; origin.y = p.y + .12;
    const hit = this.world.castRayAndGetNormal(this.ray,drop+.12,true,solid);
    if (!hit || hit.normal.y < .68 || hit.timeOfImpact < .035 || (dir && dir.dot(hit.normal) >= -.03)) return;
    const center = this.point.set(p.x,origin.y-hit.timeOfImpact,p.z);
    if (this.physics.isInWater(center)) return;
    const col = hit.collider;
    const owner = this.physics.bodyByHandle.get(col.handle);
    if (owner?.isIceConstruct || owner?.state.destroyed || !this.physics.isCover(col) ||
        owner?.state.traits.has('BrittleRock')) return;
    // HighlandTerrain registers the flat box and the verge mesh on one body.
    const meadow = owner && owner.body.numColliders() === 2 &&
      owner.body.collider(1).shapeType() === RAPIER.ShapeType.TriMesh;
    const plateau = owner?.streamedTerrain && owner.collider.handle===col.handle;
    // Only the actual top face is represented by a box footprint. Never
    // paint a rolled wall or the underside using the deck's XZ extents.
    if (!meadow && !plateau) {
      if (col.shapeType() !== RAPIER.ShapeType.Cuboid) return;
      this.rotation.copy(col.rotation()).invert();
      if (this.normal.copy(hit.normal).applyQuaternion(this.rotation).y < .99) return;
    }
    if (this.count === this.limit) this.remove(0);
    const m = this.pool[this.count++];
    m.center.copy(center);
    m.surface = plateau ? 'plateau' : meadow ? 'meadow' : 'deck';
    m.region = this.physics.frame?.region;
    m.style = style;
    m.born = this.clock.value;
    const r = m.radius = Math.min(maxRadius,size);
    if (plateau) {
      // Store these in global metres so a print across a region boundary
      // follows the terrain when the next frame rebases the camera.
      const offset=this.physics.frame?.origin;
      m.center.x += offset?.x ?? 0;
      m.center.z += offset?.z ?? 0;
      m.left = Math.max(-700,terrainInterval(m.center.x-r,'x')[0]);
      m.near = Math.max(-600,terrainInterval(m.center.z-r,'z')[0]);
      m.right = Math.min(700,m.center.x+r);
      m.far = Math.min(600,m.center.z+r);
    } else if (meadow) {
      m.left = Math.max(-50,Math.floor((p.x-r)/2)*2);
      m.near = Math.max(-50,Math.floor((p.z-r)/2)*2);
      m.right = Math.min(50,p.x+r);
      m.far = Math.min(50,p.z+r);
    } else {
      const half = col.halfExtents();
      m.tilt.copy(this.rotation).invert();
      const local = center.sub(col.translation()).applyQuaternion(this.rotation);
      m.left = Math.max(-r,-half.x-local.x);
      m.right = Math.min(r,half.x-local.x);
      m.near = Math.max(-r,-half.z-local.z);
      m.far = Math.min(r,half.z-local.z);
    }
    this.dirty = true;
  }

  update(dt: number) {
    if (this.world !== this.physics.world) this.reset();
    const frame=this.physics.frame;
    if (this.region!==frame?.region) {
      this.region=frame?.region;
      this.water.value=this.region && this.region!=='frostlake' ? -1e4 : this.physics.waterBounds.surfaceY;
      this.dirty=true;
    }
    this.clock.value += dt;
    for (let i=this.count-1; i>=0; i--) {
      const m = this.pool[i];
      if (this.clock.value-m.born >= duration[m.style]) this.remove(i);
    }
    if (!this.dirty) return;
    this.dirty = false;
    const data = this.data.array, p = this.point;
    let k = 0;
    for (let i=0; i<this.count; i++) {
      const m = this.pool[i];
      const terrain = m.surface==='plateau';
      if (!terrain && m.region!==this.region) continue;
      // Reproduce each cell with its real pitch and diagonal. Skip the
      // shaft cells even if just the edge of the brush reaches the lip.
      let dx:number, dz:number;
      for (let x=m.left; x<m.right; x=m.surface==='deck' ? m.right : x+dx) {
        dx=terrain ? terrainInterval(x,'x')[1] : m.surface==='meadow' ? 2 : m.right-m.left;
        for (let z=m.near; z<m.far; z=m.surface==='deck' ? m.far : z+dz) {
          dz=terrain ? terrainInterval(z,'z')[1] : m.surface==='meadow' ? 2 : m.far-m.near;
          if (terrain && inShaft(x+dx*.5,z+dz*.5)) continue;
          for (const c of corners) {
            let u=x+(c&1)*dx, v=z+(c>>1)*dz;
            if (m.surface==='deck') p.set(u,0,v).applyQuaternion(m.tilt).add(m.center);
            else {
              if (terrain) p.set(u-(frame?.origin.x??0),sampleWorldHeight(u,v),v-(frame?.origin.z??0));
              else p.set(u,meadowHeight(u,v),v);
              u -= m.center.x;
              v -= m.center.z;
            }
            data[k++]=p.x; data[k++]=p.y+.014; data[k++]=p.z;
            data[k++]=u/m.radius; data[k++]=v/m.radius;
            data[k++]=m.style; data[k++]=m.born; data[k++]=duration[m.style];
          }
        }
      }
    }
    this.geometry.setDrawRange(0,k/8);
    this.mesh.visible = k > 0;
    if (k) {
      this.data.clearUpdateRanges();
      this.data.addUpdateRange(0,k);
      this.data.needsUpdate = true;
    }
  }
}
