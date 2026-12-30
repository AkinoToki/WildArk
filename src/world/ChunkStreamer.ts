import * as T from 'three';
import { makeRiver, PlateauRiverMaterial } from '../visuals/PlateauRiver';
import { inVillage } from './VillagePlan';
import { GROVE } from './GrovePlan';
import { leafLobe } from '../visuals/LeafBrush';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';
import { getBrushField } from '../visuals/BrushField';
import { meadowReactions, soilReactions } from '../visuals/MeadowShade';
import { offsetOf } from './WorldRegistry';
import { finishAssembly, type FrameWorkBudget } from '../core/FrameWorkBudget';
import { assembleCollider, terrainCollider } from './TerrainCollider';
import {
  CHUNK_SIZE, WORLD_CHUNKS,  sampleWorldBiome, assembleTerrain, type GroundPoint,
} from './WorldTerrain';

type Detail = 'near' | 'mid' | 'far';
type Visible = Exclude<Detail,'far'>;

function distanceSquared(tile:GroundPoint, point:GroundPoint) {
  // Bounds distance keeps both sides of a seam active, including its corners.
  const dx=point.x-tile.x, dz=point.z-tile.z;
  return Math.max(0,-dx,dx-CHUNK_SIZE)**2 + Math.max(0,-dz,dz-CHUNK_SIZE)**2;
}

export function chunkRange(tile:GroundPoint, player:GroundPoint, trainAhead?:GroundPoint) {
  const d = distanceSquared(tile,player);
  const detail:Detail = d<280**2 ? 'near' : d<650**2 ? 'mid' : 'far';
  const collision = d<260**2 || (!!trainAhead && distanceSquared(tile,trainAhead)<120**2);
  return {detail,collision};
}

function groundMaterial(meadow:T.IUniform<boolean>,wet:T.IUniform<number>, field:{
  reactions:T.DataTexture; lean:T.DataTexture; time:T.IUniform<number>;
} | null = null) {
  const material = new T.MeshLambertMaterial({vertexColors:true});
  material.customProgramCacheKey=()=>field ? 'plateau-field' : 'plateau';
  material.onBeforeCompile = shader => {
    shader.uniforms.brush = {value:getBrushField()};
    // 200 m tiles use ten full brush repeats. The reaction map uses local
    // metres, staying registered with foliage as the floating origin changes.
    shader.vertexShader = 'varying vec4 vField;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvField=vec4(position.xz*.05,(modelMatrix*vec4(position,1.)).xz);');
    shader.fragmentShader = 'varying vec4 vField; uniform sampler2D brush;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        diffuseColor.rgb *= .92 + .16 * texture2D(brush,vField.xy).r;
      `);
    if(field) {
      shader.uniforms.uMeadowActive=meadow;
      shader.uniforms.uMeadow={value:field.reactions};
      shader.uniforms.uLean={value:field.lean};
      shader.uniforms.uWindTime=field.time;
      shader.fragmentShader=meadowReactions+'uniform bool uMeadowActive; uniform float uWindTime;\n'+
        shader.fragmentShader.replace('#include <opaque_fragment>', `
          if (uMeadowActive && all(lessThan(abs(vField.zw), vec2(50.)))) {
            vec2 meadowXZ=vField.zw;
            ${soilReactions}
          }
          #include <opaque_fragment>
        `);
    }
    shader.uniforms.uWetness=wet;
    shader.fragmentShader='uniform float uWetness;\n'+shader.fragmentShader.replace('#include <opaque_fragment>', `
      float wetGround=uWetness*smoothstep(.38,.8,texture2D(brush,vField.xy*.25).g);
      float grazing=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
      outgoingLight=mix(outgoingLight, outgoingLight*.8 + vec3(.085,.115,.14)*grazing*grazing,wetGround);
      #include <opaque_fragment>
    `);
  };
  return material;
}

function treeGeometry() {
  // Rounded masses with a warm crown and shaded underside. A single material
  // covers both trunk and leaves, even on the instanced autumn trees.
  const trunk = new T.CylinderGeometry(.11,.32,5,5).toNonIndexed().translate(0,2,0);
  trunk.deleteAttribute('uv');
  const parts = [trunk];
  for(const [x,y,z,s] of [[0,6.25,0,2.1],[-1.55,5.06,-.63,2.22],[1.63,4.64,.72,2.05],[.35,4.53,-1.41,2.06],[-.65,4.13,1.3,1.73]]) {
    parts.push(leafLobe(x,true).deleteAttribute('uv').toNonIndexed().scale(2.28*s,1.27*s,1.94*s).translate(x,y,z));
  }
  const tree = mergeGeometries(parts);
  const p=tree.attributes.position, colors = [];
  for(let i=0;i<p.count;i++) {
    const light = T.MathUtils.clamp(.34+.082*p.getY(i),.4,1);
    if(i<trunk.attributes.position.count) colors.push(.29,.21,.17);
    else colors.push(light,light*.96,light*.86);
  }
  tree.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  for (const g of parts) g.dispose();
  return tree;
}

interface Tree {x:number; y:number; z:number; size:number; angle:number; color:number}

function treesFor(tile:GroundPoint) {
  let seed=1823 + (tile.x+700)*41 + tile.z;
  const rand = () => (seed=seed*16807%2147483647)/2147483647;
  const trees:Tree[]=[];
  for(let cluster=0;cluster<6;cluster++) {
    const cx=18+rand()*164, cz=18+rand()*164;
    const maple=rand() < (tile.z===-400 && tile.x===100 ? .7 : .16);
    for(let k=0;k<5;k++) {
      const x=cx+24*(rand()-.5), z=cz+24*(rand()-.5);
      const site=sampleWorldBiome(tile.x+x,tile.z+z);
      if(!site.grove || inVillage(tile.x+x,tile.z+z,1.5) ||
          (Math.abs(tile.z+z+375)<5 && tile.x+x>-32 && tile.x+x<275) ||
          GROVE.some(t=>(tile.x+x-t.x)**2+(tile.z+z-t.z)**2<24) ||
          (tile.x+x>267&&tile.x+x<391&&tile.z+z>292&&tile.z+z<370) || trees.some(t => (x-t.x)**2+(z-t.z)**2<25)) continue;
      const y=site.height;
      trees.push({x,y,z,size:.65+rand()*.75,angle:rand()*6.28,
        color: maple ? (rand()<.52 ? 0xc75832 : 0xba4534) : (rand()<.56 ? 0x5f855f : 0x829356)});
    }
  }
  // Leave the service strip open, with small windbreaks on the shoulders
  // and on both banks. Like seeded trees these share the tile's trunk body.
  if(tile.z===-400) for(const [u,v,scale] of [
    [-77,-252,1.07],[-74,-246,1.54],[-67,-255,.86],[-52,-284,1.4],[-43,-278,.79],
    [-11,-282,1.25],[-16,-287,1.57],[1,-251,1.3],[9,-253,.85],[13,-245,1.56],
    [34,-283,1.25],[39,-278,.78],[49,-281,1.58],[68,-248,1.32],[77,-255,.85],
    [85,-254,1.23],[98,-283,1.54],[109,-280,1.22],[101,-277,.69],
    [101,-251,.91],[111,-246,1.25],[136,-289,1.67],[139,-282,1.08],[135,-277,.78],
    [139,-253,1.19],[137,-258,.91],[143,-247,1.66],
  ]) {
    const x=u-tile.x, z=v-tile.z;
    if(x<0 || x>=CHUNK_SIZE || trees.some(t=>(x-t.x)**2+(z-t.z)**2<16))continue;
    const s=sampleWorldBiome(u,v);
    if(s.waterY!==null || s.slope>.54)continue;
    trees.push({x,y:s.height,z,size:scale,angle:scale*13,
      color:scale<.8 ? 0xc58838 : (u%3===0 ? 0x697e49 : u%2 ? 0xb53a27 : 0xc55732)});
  }
  return trees;
}

interface Tile {
  at: GroundPoint;
  detail: Detail;
  pending?: { target: Visible; job: Generator<void,void>; distance: number };
  ground?: T.Mesh<T.BufferGeometry,T.MeshLambertMaterial>;
  river?: T.Mesh;
  grove?: T.InstancedMesh;
  trees?: Tree[];
  surface?: SandboxBody;
  collisionMesh?: ReturnType<typeof terrainCollider>;
}

/** Each tile owns its terrain, river and instance buffers. No scene-wide reset,
 * dynamic actors, gameplay clocks or saved flags participate in a tile change. */
export class ChunkStreamer {
  readonly root = new T.Group();
  private readonly meadow={value:false};
  readonly wetness={value:0};
  private ground=groundMaterial(this.meadow,this.wetness);
  private readonly water=new PlateauRiverMaterial();
  bindRiver(sky:import('../visuals/SkyField').SkyUniforms){this.water.bindSky(sky);}
  private readonly foliage=new T.MeshLambertMaterial({vertexColors:true});
  private readonly tree=treeGeometry();
  private readonly tiles:Tile[] = WORLD_CHUNKS.map(at => ({at,detail:'far'}));
  // CPU-only LRU for recently crossed borders. Eviction from the scene always
  // releases the GPU buffers and Rapier body, even on an immediate U-turn.
  private readonly recent = new Map<string,T.BufferGeometry>();
  private readonly queue: Tile[] = [];
  private world:RAPIER.World;
  private disposed=false;

  constructor(scene:T.Scene, private readonly physics:PhysicsWorld, private readonly budget?:FrameWorkBudget) {
    this.world=physics.world;
    this.root.name='白汀高原 · 流式地表';
    scene.add(this.root);
  }

  /** Share the same reaction and pressure maps as the active R47 grass. */
  bindMeadow(reactions:T.DataTexture, lean:T.DataTexture, time:T.IUniform<number>) {
    this.ground.dispose();
    this.ground=groundMaterial(this.meadow,this.wetness,{reactions,lean,time});
    for(const tile of this.tiles) if(tile.ground) tile.ground.material=this.ground;
  }

  // Build detached. A reversal or teleport can cancel a job at any yield
  // without leaving a half-installed river, stale tree batch or empty seam.
  private *assemble(tile:Tile, target:Visible):Generator<void,void> {
    const key=tile.at.x+','+tile.at.z+target;
    let geometry=this.recent.get(key), river:T.BufferGeometry|undefined;
    if(geometry) this.recent.delete(key);
    try {
      if(target==='near') {
        // Use the 20 m lead before activation to prepare the physics mesh.
        if(!tile.collisionMesh) {
          const prepared=yield* assembleCollider(tile.at);
          tile.collisionMesh ??= prepared;
        }
        tile.trees ??= treesFor(tile.at);
        yield;
      }
      geometry ??= yield* assembleTerrain(tile.at,target==='near');
      if(tile.at.x===100 && !tile.river) {
        yield;
        river=makeRiver(tile.at);
      }
      yield;
      this.hide(tile,false);
      tile.detail=target;
      const {x,z}=tile.at;
      const mesh = tile.ground = new T.Mesh(geometry,this.ground);
      geometry=undefined;
      mesh.name='高原地表 '+x+','+z;
      mesh.position.set(x,0,z);
      mesh.receiveShadow=target==='near';
      this.root.add(mesh);
      if(river) {
        tile.river=new T.Mesh(river,this.water);
        river=undefined;
        tile.river.position.copy(mesh.position);
        this.root.add(tile.river);
      }
      if(target==='near') this.plant(tile,mesh.position);
    } finally {
      geometry?.dispose();
      river?.dispose();
    }
  }

  private hide(tile:Tile, unload:boolean) {
    if(tile.ground) {
      tile.ground.removeFromParent();
      tile.ground.geometry.dispose();
      if(!this.disposed) {
        this.recent.set(tile.at.x+','+tile.at.z+tile.detail,tile.ground.geometry);
        if(this.recent.size>24) this.recent.delete(this.recent.keys().next().value!);
      }
      tile.ground=undefined;
    }
    if(tile.grove) {
      tile.grove.removeFromParent();
      tile.grove.dispose();
      tile.grove=undefined;
    }
    if(tile.river && unload) {
      tile.river.removeFromParent();
      tile.river.geometry.dispose();
      tile.river=undefined;
    }
    tile.detail='far';
  }

  private plant(tile:Tile, position:T.Vector3) {
    const trees=tile.trees!;
    const grove = tile.grove = new T.InstancedMesh(this.tree,this.foliage,trees.length);
    const transform=new T.Object3D(), tint=new T.Color();
    trees.forEach((t,i) => {
      transform.position.set(t.x,t.y,t.z);
      transform.scale.setScalar(t.size);
      transform.rotation.y=t.angle;
      transform.updateMatrix();
      grove.setMatrixAt(i,transform.matrix);
      grove.setColorAt(i,tint.setHex(t.color));
    });
    grove.position.copy(position);
    grove.castShadow=grove.receiveShadow=true;
    this.root.add(grove);
  }

  private mount(tile:Tile, origin:GroundPoint) {
    const {x,z}=tile.at;
    const {vertices,indices}=tile.collisionMesh ??= terrainCollider(tile.at);
    const shape=RAPIER.ColliderDesc.trimesh(vertices,indices,RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES);
    const sb=tile.surface=this.physics.addTerrain(new T.Vector3(x-origin.x,0,z-origin.z),shape);
    for(const t of GROVE) {
      if(t.x<x || t.x>=x+CHUNK_SIZE || t.z<z || t.z>=z+CHUNK_SIZE) continue;
      const shape=RAPIER.ColliderDesc.cylinder(1.85*t.size,t.radius).setTranslation(t.x-x,t.y+1.6*t.size,t.z-z);
      const col=this.world.createCollider(shape,sb.body);
      this.physics.bodyByHandle.set(col.handle,sb);
    }
    for(const t of tile.trees ??= treesFor(tile.at)) {
      const trunk=RAPIER.ColliderDesc.cylinder(2*t.size,.27*t.size).setTranslation(t.x,t.y+1.7*t.size,t.z);
      const col=this.world.createCollider(trunk,sb.body);
      this.physics.bodyByHandle.set(col.handle,sb);
    }
  }

  private unmount(tile:Tile) {
    const sb=tile.surface!;
    if(this.world===this.physics.world) this.physics.retireBody(sb);
    tile.surface=undefined;
  }

  update(player:GroundPoint,origin:GroundPoint,trainAhead?:GroundPoint) {
    if(this.disposed) return;
    const reset=this.world!==this.physics.world;
    const moved=this.root.position.x!==-origin.x || this.root.position.z!==-origin.z;
    const lake=offsetOf('frostlake'), highlands=offsetOf('highlands');
    this.meadow.value=(origin.x===lake.x && origin.z===lake.z)
      || (origin.x===highlands.x && origin.z===highlands.z);
    this.root.position.set(-origin.x,0,-origin.z);
    this.world=this.physics.world;
    const budget=this.budget;
    this.queue.length=0;
    let changed=false;
    for(const tile of this.tiles) {
      if(reset) tile.surface=undefined; // Old world has already been freed.
      const {detail,collision}=chunkRange(tile.at,player,trainAhead);
      if(tile.pending && tile.pending.target!==detail) {
        tile.pending.job.return();
        tile.pending=undefined;
      }
      if(tile.detail!==detail) {
        if(detail==='far') this.hide(tile,true);
        else {
          const pending=tile.pending ??= {target:detail,job:this.assemble(tile,detail),distance:0};
          pending.distance=distanceSquared(tile.at,player);
          this.queue.push(tile);
        }
      }
      if(collision && !tile.surface) {
        // Clearance, combat and train queries must be valid on the same tick.
        if(budget) budget.measure('near',()=>this.mount(tile,origin));
        else this.mount(tile,origin);
        changed=true;
      } else if(!collision && tile.surface) {
        this.unmount(tile);
        changed=true;
      } else if(moved && tile.surface) {
        const pos=tile.surface.mesh.position.set(tile.at.x-origin.x,0,tile.at.z-origin.z);
        tile.surface.body.setTranslation(pos,false);
        changed=true;
      }
      // Retain the CPU arrays across turns in the 260–280 m border strip.
      // Train-only prefetch never has to construct a visible terrain mesh.
      if(detail!=='near' && !collision) {
        tile.trees=undefined;
        tile.collisionMesh=undefined;
      }
    }
    if(changed) {
      if(moved) this.world.propagateModifiedBodyPositionsToColliders();
      this.world.updateSceneQueries();
    }
    // Old LOD remains visible until its replacement is ready. Even with a
    // depleted budget, finish the camera neighbourhood on a cold landing.
    this.queue.sort((a,b)=>a.pending!.distance-b.pending!.distance);
    for(const tile of this.queue) {
      const {job,target,distance}=tile.pending!;
      const priority=target==='near' ? 'near' : 'background';
      if(!budget) finishAssembly(job);
      else if(distance<48**2) budget.measure('near',()=>finishAssembly(job));
      else {
        while(budget.remaining(priority)>0) {
          if(budget.measure(priority,()=>job.next()).done) {
            tile.pending=undefined;
            break;
          }
        }
        if(tile.pending) break;
      }
      tile.pending=undefined;
    }
  }

  stats() {
    const totals={pending:0,near:0,mid:0,far:0,physics:0,collisionTriangles:0,trees:0,triangles:0};
    for(const t of this.tiles) {
      if(t.pending) totals.pending++;
      totals[t.detail]++;
      if(t.surface && this.world===this.physics.world) {
        totals.physics++;
        totals.collisionTriangles+=t.collisionMesh!.indices.length/3;
      }
      totals.trees+=t.grove?.count??0;
      totals.triangles+=((t.ground?.geometry.index?.count??0)+(t.river?.geometry.index?.count??0)
        +(t.grove?.count??0)*this.tree.attributes.position.count)/3;
    }
    return totals;
  }

  dispose() {
    if(this.disposed) return;
    this.disposed=true;
    for(const t of this.tiles) {
      if(t.surface) this.unmount(t);
      t.pending?.job.return();
      t.pending=undefined;
      this.hide(t,true);
      t.trees=undefined;
      t.collisionMesh=undefined;
    }
    if(this.world===this.physics.world) this.world.updateSceneQueries();
    this.queue.length=0;
    this.recent.clear();
    this.root.removeFromParent();
    this.tree.dispose();
    this.foliage.dispose();
    this.ground.dispose();
    this.water.dispose();
  }
}
