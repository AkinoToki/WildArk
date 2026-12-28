import * as T from 'three';

/** Bake the painted surface into XZ pixel planes in bind space. A cell stores
 * the source triangle and barycentrics, so a stack can reuse its atlas, rig,
 * lighting and palette without a texture readback or another animation clock. */
export function sliceSurface(source: T.BufferGeometry, resolution: number) {
  const { position, normal, uv, color, skinIndex, skinWeight, paintFinish } = source.attributes;
  const bounds = new T.Box3().setFromBufferAttribute(position as T.BufferAttribute);
  const extent = bounds.getSize(new T.Vector3());
  const size = Math.max(extent.x,extent.y,extent.z) / resolution;
  if (!(size > 0) || !Number.isFinite(size) || !Number.isInteger(resolution) || resolution>80) return;
  const dims = extent.toArray().map(v=>Math.max(1,Math.ceil(v/size)));
  const [nx,ny,nz]=dims;
  const origin = bounds.getCenter(new T.Vector3()).addScaledVector(new T.Vector3(nx,ny,nz),-size/2);
  const volume=nx*ny*nz;
  const face=new Int32Array(volume).fill(-1);
  const score=new Float32Array(volume).fill(Infinity);
  const us=new Float32Array(volume), vs=new Float32Array(volume);
  const index=source.index;
  const at=(i:number)=>index ? index.getX(i) : i;
  const a=new T.Vector3(), b=a.clone(), c=a.clone();
  const point=(v:T.Vector3,i:number)=>v.fromBufferAttribute(position,at(i)).sub(origin).divideScalar(size);
  // Subpixel coverage also catches narrow ears, handles and painted corner stripes.
  for(let i=0;i<(index?.count??position.count);i+=3){
    point(a,i); point(b,i+1); point(c,i+2);
    const steps=Math.max(1,Math.ceil(1.65*Math.max(a.distanceTo(b),a.distanceTo(c),b.distanceTo(c))));
    b.sub(a); c.sub(a);
    for(let j=0;j<=steps;j++)for(let k=0;k<=steps-j;k++){
      const u=j/steps,v=k/steps;
      const X=a.x+b.x*u+c.x*v,Y=a.y+b.y*u+c.y*v,Z=a.z+b.z*u+c.z*v;
      const x=Math.min(nx-1,Math.max(0,Math.floor(X)));
      const y=Math.min(ny-1,Math.max(0,Math.floor(Y)));
      const z=Math.min(nz-1,Math.max(0,Math.floor(Z)));
      const slot=x+nx*(z+nz*y);
      const d=(X-x-.5)**2+(Y-y-.5)**2+(Z-z-.5)**2;
      if(d<=score[slot]){score[slot]=d;face[slot]=i;us[slot]=u;vs[slot]=v;}
    }
  }
  const cube=new T.BoxGeometry(1,1,1);
  const dir=[1,-1,nx*nz,-nx*nz,nx,-nx];
  const coords:number[]=[],normals:number[]=[],indices:number[]=[],tex:number[]=[],colors:number[]=[],finish:number[]=[];
  const joints:number[]=[],weights:number[]=[];
  const layerOffsets:number[]=[];
  const skinned=skinIndex&&skinWeight;
  for(let y=0;y<ny;y++){
    layerOffsets.push(indices.length);
    for(let z=0;z<nz;z++)for(let x=0;x<nx;x++){
      const t=x+nx*(z+y*nz), f=face[t];
      if(f<0)continue;
      const u=us[t],v=vs[t],w=1-u-v;
      const A=at(f),B=at(f+1),C=at(f+2);
      const sample=(attr:T.BufferAttribute|T.InterleavedBufferAttribute,i:number)=>
        attr.getComponent(A,i)*w+attr.getComponent(B,i)*u+attr.getComponent(C,i)*v;
      const joint=w>=u&&w>=v ? A : u>=v ? B : C;
      // Preserve the original painted planes on skin. The slight face bias
      // keeps the step readable without zebra stripes on rounded heads.
      const soft=skinned&&normal ? new T.Vector3(sample(normal,0),sample(normal,1),sample(normal,2)).normalize() : undefined;
      const edge=[x===nx-1,x===0,y===ny-1,y===0,z===nz-1,z===0];
      for(let side=0;side<6;side++){
        // Keep caps at articulated seams. Slabs remain solid at grazing angles.
        const other=face[t+dir[side]];
        if(!edge[side]&&other>=0&&(!skinned||other===f))continue;
        const first=coords.length/3;
        for(let j=0;j<4;j++){
          const p=cube.attributes.position,n=cube.attributes.normal,l=side*4+j;
          const s=skinned?1.055:1;
          coords.push(origin.x+(x+.5+p.getX(l)*s)*size,origin.y+(y+.5+p.getY(l)*s)*size,
            origin.z+(z+.5+p.getZ(l)*s)*size);
          if(soft)normals.push(soft.x+.17*n.getX(l),soft.y+.17*n.getY(l),soft.z+.17*n.getZ(l));
          else normals.push(n.getX(l),n.getY(l),n.getZ(l));
          if(uv)tex.push(sample(uv,0),sample(uv,1));
          if(color)colors.push(sample(color,0),sample(color,1),sample(color,2));
          if(paintFinish)finish.push(paintFinish.getX(A));
          if(skinned)for(let h=0;h<4;h++){
            joints.push(skinIndex.getComponent(joint,h)); weights.push(skinWeight.getComponent(joint,h));
          }
        }
        for(let j=0;j<6;j++)indices.push(first+cube.index!.getX(6*side+j)-4*side);
      }
    }
  }
  cube.dispose();
  if(!indices.length)return;
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(coords,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  if(uv)g.setAttribute('uv',new T.Float32BufferAttribute(tex,2));
  if(color)g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  if(paintFinish)g.setAttribute('paintFinish',new T.Float32BufferAttribute(finish,1));
  if(skinned){
    g.setAttribute('skinIndex',new T.Uint16BufferAttribute(joints,4));
    g.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
  }
  g.setIndex(indices);
  g.userData.layers=layerOffsets;
  return g;
}

/** Borrow geometry only while drawing. Collision, hand anchors, ray queries and
 * original meshes are never permanently changed. Repeated props share a bake. */
export class PixelLayers {
  private readonly cache=new Map<T.BufferGeometry,T.BufferGeometry|null>();
  private readonly meshes:T.Mesh[]=[];
  private readonly sources:T.BufferGeometry[]=[];
  private readonly center=new T.Vector3();
  private readonly frustum=new T.Frustum();
  private readonly projectionView=new T.Matrix4();
  // Prop meshes come and go during construction. Release their baked copies
  // and return the vertex budget without waiting for a display mode switch.
  private readonly release=({target}: {target:T.BufferGeometry})=>{
    target.removeEventListener('dispose',this.release);
    const baked=this.cache.get(target);
    this.cache.delete(target);
    if(baked){
      if(!baked.attributes.skinIndex)this.vertices-=baked.attributes.position.count;
      baked.dispose();
    }
  };
  private vertices=0;
  draw(scene:T.Scene,player:T.Group,view:T.Camera,render:()=>void){
    let budget=2;
    const {center,frustum,projectionView}=this;
    view.updateMatrixWorld();
    frustum.setFromProjectionMatrix(projectionView.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse));
    const swap=(obj:T.Object3D)=>{
      if(!(obj instanceof T.Mesh)||obj instanceof T.InstancedMesh||obj.morphTargetInfluences?.length)return;
      const g:T.BufferGeometry=obj.geometry;
      if(!g.attributes.position||g.attributes.position.count>90000)return;
      const skin=obj instanceof T.SkinnedMesh;
      if(!skin){
        if(!g.attributes.paintFinish||!g.attributes.color||g.attributes.color.itemSize!==3)return;
        if(!g.boundingSphere)g.computeBoundingSphere();
        const s=g.boundingSphere!;
        if(s.radius>4||s.radius<.2)return;
        obj.updateWorldMatrix(true,false);
        if(center.copy(s.center).applyMatrix4(obj.matrixWorld).distanceToSquared(view.position)>32**2||!frustum.intersectsObject(obj))return;
      }
      let baked=this.cache.get(g);
      if(baked===undefined){
        if(!skin&&(!budget||this.vertices>350000))return;
        if(!skin)budget--;
        baked=sliceSurface(g,skin?54:26)??null;
        if(baked&&!skin)this.vertices+=baked.attributes.position.count;
        this.cache.set(g,baked);
        g.addEventListener('dispose',this.release);
      }
      if(!baked)return;
      this.meshes.push(obj);this.sources.push(g);
      obj.geometry=baked;
    };
    try{
      if(player.visible)player.traverseVisible(o=>{if(o instanceof T.SkinnedMesh)swap(o);});
      scene.traverseVisible(o=>{if(!(o instanceof T.SkinnedMesh))swap(o);});
      render();
    }finally{
      for(let i=0;i<this.meshes.length;i++)this.meshes[i].geometry=this.sources[i];
      this.meshes.length=this.sources.length=0;
    }
  }
  dispose(){
    for(const target of this.cache.keys())this.release({target});
    this.vertices=0;
  }
}
