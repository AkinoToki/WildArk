import * as THREE from 'three';
import { lightOperator, type OperatorLights } from './OperatorLighting';

export class AdminRig {
  readonly root = new THREE.Group();
  readonly skin: THREE.SkinnedMesh;
  private readonly tapes;
  private readonly atlas: THREE.MeshBasicMaterial;
  private time = 0;
  private hit = 0;

  constructor(scene: THREE.Object3D, lights?: OperatorLights) {
    const meshes: THREE.SkinnedMesh[] = [];
    scene.traverse(m => {
      if (m instanceof THREE.SkinnedMesh) {
        m.castShadow = true;
        m.frustumCulled = false;
        meshes.push(m);
      }
    });
    this.skin = meshes.find(m => m.material instanceof THREE.MeshBasicMaterial && m.material.map)!;
    if (!this.skin) throw Error('Missing administrator atlas');
    this.atlas = (this.skin.material as THREE.MeshBasicMaterial).clone();
    this.skin.material = this.atlas;
    this.atlas.toneMapped = false;
    if (lights) lightOperator(this.atlas,lights.sun,lights.flash,()=>this.hit,lights.lights);
    this.root.add(scene);
    this.root.scale.setScalar(1.65);
    this.tapes = ['L','R'].flatMap((s,i)=>[1,2].map(j=>{
      const bone=this.skin.skeleton.getBoneByName('WA_Tape_'+s+'_0'+j)!;
      return {bone,rest:bone.quaternion.clone(),phase:i*1.24+j*.6,amp:j*.036};
    }));
  }
  reset() { this.time=0; this.hit=0; }
  update(dt:number,_clip:string,hit:number,sun?:THREE.Color) {
    this.time+=dt;
    this.hit=hit;
    if (sun) this.atlas.color.setRGB(.24+.76*sun.r,.35+.72*sun.g,.4+.87*sun.b);
    for (const {bone,rest,phase,amp} of this.tapes) {
      bone.quaternion.copy(rest);
      bone.rotateX(amp*Math.sin(this.time*3.6+phase));
      bone.rotateZ(amp*.65*Math.cos(this.time*2.2+phase));
    }
  }
}
