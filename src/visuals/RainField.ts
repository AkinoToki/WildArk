import { EaveRain } from './EaveRain';
import type { RainShelter } from '../physics/RainShelter';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { WeatherState } from '../core/Weather';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';
import { meadowHeight } from '../physics/MeadowReactions';
import { rainRoof, rainTiles, cutawayRain, rainWidth as WIDTH } from './WeatherGround';

const GRID = 256, DX = WIDTH/GRID;
const MAX_DROPS = 5100;

// One nearest-filtered height sample per particle. The field is generated
// only when rain starts, never from a second camera or a GPU readback.
class RainCover {
  private readonly heights = new Float32Array(GRID*GRID*rainTiles);
  readonly texture = new THREE.DataTexture(this.heights, GRID, GRID*rainTiles, THREE.RedFormat, THREE.FloatType);
  private world?: RAPIER.World;
  private shelter?: RainShelter;
  private marked = new WeakSet<SandboxBody>();

  private terrain(physics?: PhysicsWorld) {
    const lake = physics?.waterBounds;
    this.heights.fill(0,GRID*GRID);
    for (let j=0; j<GRID; j++) {
      const z = (j+.5)*DX-WIDTH/2;
      for (let i=0; i<GRID; i++) {
        const x = (i+.5)*DX-WIDTH/2;
        const water = lake && x >= lake.minX && x <= lake.maxX && z >= lake.minZ && z <= lake.maxZ;
        this.heights[i+j*GRID] = water ? lake.surfaceY : meadowHeight(x,z);
      }
    }
  }

  // Project the upward face of a fixed box onto XZ. Registrations such as
  // the station contain several independently translated and rotated slabs.
  private roof(collider: RAPIER.Collider) {
    if (collider.shapeType() !== RAPIER.ShapeType.Cuboid) return;
    const half = collider.halfExtents(), pos = collider.translation();
    const q = collider.rotation();
    const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion(q.x,q.y,q.z,q.w)).elements;
    if (m[5]<.25 || pos.y+half.y<=0) return;
    const x = pos.x+m[4]*half.y, y = pos.y+m[5]*half.y, z = pos.z+m[6]*half.y;
    const rx = Math.abs(m[0])*half.x + Math.abs(m[8])*half.z;
    const rz = Math.abs(m[2])*half.x + Math.abs(m[10])*half.z;
    const cell = (v:number) => THREE.MathUtils.clamp(Math.floor((v+WIDTH/2)/DX),0,GRID-1);
    const maxX = Math.min(GRID*rainTiles-1,Math.floor((x+rx+WIDTH/2)/DX)), maxZ = cell(z+rz);
    const minX = Math.max(0,Math.floor((x-rx+WIDTH/2)/DX));
    for (let j=cell(z-rz); j<=maxZ; j++) {
      const dz = (j+.5)*DX-WIDTH/2-z;
      for (let i=minX; i<=maxX; i++) {
        const dx = (i+.5)*DX-WIDTH/2-x;
        const dy = -(m[4]*dx+m[6]*dz)/m[5];
        if (Math.abs(m[0]*dx+m[1]*dy+m[2]*dz)>half.x ||
            Math.abs(m[8]*dx+m[9]*dy+m[10]*dz)>half.z) continue;
        const k = i%GRID+j*GRID+Math.floor(i/GRID)*GRID*GRID;
        this.heights[k] = Math.max(this.heights[k],y+dy);
      }
    }
  }

  sync(physics?: PhysicsWorld) {
    const shelter=physics?.climate.shelter;
    let dirty = this.world !== physics?.world || !this.texture.version || this.shelter!==shelter;
    this.shelter=shelter;
    if (dirty) {
      this.world = physics?.world;
      this.marked = new WeakSet();
      this.terrain(physics);
      // Rebuild the removable layer on edits, including concave and upper-level roofs.
      for(const patch of shelter?.roofs??[]){
        const cell=(v:number)=>Math.floor((v+WIDTH/2)/DX);
        for(let j=Math.max(0,cell(patch.minZ));j<=Math.min(GRID-1,cell(patch.maxZ));j++){
          for(let i=Math.max(0,cell(patch.minX));i<=Math.min(GRID*rainTiles-1,cell(patch.maxX));i++){
            const k=i%GRID+j*GRID+Math.floor(i/GRID)*GRID*GRID;
            const y=patch.at((i+.5)*DX-WIDTH/2,(j+.5)*DX-WIDTH/2);
            if(y>this.heights[k])this.heights[k]=y;
          }
        }
      }
    }
    // The ferry adds a new fixed deck after the last relay. Only stamp its
    // footprint, preserving the rest of the static map across showers.
    if (physics) for (const item of physics.bodies) {
      if (item.isDynamic || this.marked.has(item) || item.state.destroyed ||
          item.state.traits.has('Regrowable') || item.state.traits.has('BrittleRock')) continue;
      this.marked.add(item);
      for (let i=0; i<item.body.numColliders(); i++) this.roof(item.body.collider(i));
      dirty = true;
    }
    if (dirty) this.texture.needsUpdate = true;
  }
}

// Maintain world-space trajectories as the camera crosses the valley. The
// same quad draws a short fan of spray at the end of the falling streak.
const vertex = `
  uniform vec3 uEye;
  uniform float uTime, uTravel, uWind, uRain;
  attribute vec4 aSeed;
  varying vec3 vMark;
  varying float vAlpha;

  ${cutawayRain}
  void main() {
    float size = aSeed.w;
    float speed = mix(8.7,14.3,size);
    float span = gl_InstanceID % 5 < 3 ? 37. : 65.;
    vec3 period = vec3(span,26.,span);
    vec3 origin = uEye - vec3(.5*span,10.,.5*span);
    vec2 wind = vec2(.8,-.6);
    vec2 slant = wind * (1.17-.29*size);
    vec2 drift = slant * uTravel * speed;
    vec3 travel = vec3(drift.x,-speed*uTime,drift.y);
    vec3 p = origin + mod(aSeed.xyz*period + travel - origin,period);
    float distanceToEye = distance(p,uEye);
    float thickness = smoothstep(1.1,3.6,distanceToEye)*(1.-smoothstep(span*.28,span*.48,distanceToEye));
    float margin = min(p.y-origin.y,origin.y+period.y-p.y);
    vAlpha = thickness * smoothstep(0.,1.3,margin) * (.45+.55*uRain);
    float depth = top(p.xz)-p.y;
    if (vAlpha < .002 || depth > speed*.17 || overRoom(p)) {
      gl_Position = vec4(2.,2.,2.,1.);
      return;
    }
    vec4 view;
    if (depth>0.) {
      // Rewind the head to the landing point, stopping at roof edges.
      float t = depth/(speed*.17);
      p.xz -= slant * uWind * depth;
      p.y += depth;
      if (abs(top(p.xz)-p.y)>.13) {
        gl_Position = vec4(2.,2.,2.,1.);
        return;
      }
      vMark = vec3(position.xy,t);
      float k = (.11+.13*size);
      p.y += .014 + position.y*k;
      view = viewMatrix * vec4(p,1.);
      view.x += position.x*k;
      vAlpha *= (.47+.36*size)*(1.-t*t);
    } else {
      // The slant, trail and perspective width vary with drop velocity.
      vec3 velocity = vec3(slant.x*uWind,-1.,slant.y*uWind);
      p -= velocity*position.y*(.153+.444*size);
      view = viewMatrix * vec4(p,1.);
      vec2 axis = normalize((mat3(viewMatrix)*velocity).xy+vec2(.0001));
      float width = .0034+.004*size + .00154*max(0.,-view.z);
      view.xy += vec2(axis.y,-axis.x)*position.x*width;
      vMark = vec3(position.xy,-1.);
      vAlpha *= (.211+.457*size);
    }
    gl_Position = projectionMatrix * view;
  }
`;

const fragment = `
  uniform vec3 uTint;
  varying vec3 vMark;
  varying float vAlpha;
  void main() {
    float a;
    if (vMark.z<0.) {
      a = (1.-vMark.x*vMark.x)*smoothstep(0.,.11,vMark.y)*(1.-vMark.y);
    } else {
      float t = vMark.z;
      float h = 3.3*t*(1.-t);
      vec2 point = vMark.xy;
      float left = length((point-vec2(-.76*t,.68*h))*vec2(1.2,.74));
      float right = length((point-vec2(.63*t,h))*vec2(1.45,.75));
      float lip = abs(point.x)*.37+abs(point.y-.12);
      a = 1.-smoothstep(.018,.138,min(min(left,right),lip+t*.36));
    }
    gl_FragColor = vec4(uTint,a*vAlpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class RainField {
  private readonly cover = new RainCover();
  private readonly drips: EaveRain;
  private readonly batch: THREE.Mesh<THREE.InstancedBufferGeometry,THREE.ShaderMaterial>;
  private readonly tint = new THREE.Color();
  private readonly eye = new THREE.Vector3();

  constructor(private readonly scene: THREE.Scene, private readonly physics?: PhysicsWorld) {
    this.drips = new EaveRain(scene);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute([-1,0,0,1,0,0,-1,1,0,1,1,0],3));
    geometry.setIndex([0,1,2,2,1,3]);
    let seed = 14033;
    const seeds = Float32Array.from({length:MAX_DROPS*4},() => (seed=seed*16807%2147483647)/2147483647);
    geometry.setAttribute('aSeed',new THREE.InstancedBufferAttribute(seeds,4));
    geometry.instanceCount = 0;
    const material = new THREE.ShaderMaterial({
      vertexShader: vertex, fragmentShader: fragment,
      uniforms: {
        uFloor:{value:-999}, uTime:{value:0}, uTravel:{value:0}, uWind:{value:0}, uRain:{value:0},
        uRoof:{value:this.cover.texture}, uTint:{value:this.tint}, uEye:{value:this.eye},
      },
      transparent:true, depthWrite:false, side:THREE.DoubleSide,
    });
    material.forceSinglePass = true;
    this.batch = new THREE.Mesh(geometry,material);
    this.batch.name = 'Highland rain';
    this.batch.visible = false;
    this.batch.frustumCulled = false;
    this.batch.renderOrder = 3;
    scene.add(this.batch);
  }

  update(dt: number, camera: THREE.Camera, weather: WeatherState, high: boolean, floor?:number) {
    this.drips.update(dt,weather.rain,this.physics?.climate.shelter,this.cover.texture,floor);
    const count = Math.round(weather.rain*(high ? MAX_DROPS : 2350));
    this.batch.geometry.instanceCount = count;
    this.batch.visible = count>0;
    if (!count && !weather.wet) return;
    this.cover.sync(this.physics);
    if (!count) return;
    rainRoof.value = this.cover.texture;
    camera.getWorldPosition(this.eye);
    const u = this.batch.material.uniforms;
    u.uFloor.value=floor??-999;
    const time = u.uTime.value += Math.min(.08,dt);
    const wind = (.21+weather.wind*.34)*(1.+.12*Math.sin(time*1.64)+.065*Math.sin(time*.93));
    u.uWind.value = wind;
    u.uTravel.value += wind*Math.min(.08,dt);
    u.uRain.value = weather.rain;
    this.tint.setRGB(.25,.39,.54);
    if (this.scene.fog) this.tint.add(this.scene.fog.color).multiplyScalar(1.18);
  }
}
