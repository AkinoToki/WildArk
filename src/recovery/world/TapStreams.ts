import * as T from 'three';
import type { StudioHouse } from '../sim/studio';
import { furnitureYaw } from '../sim/furniturePose';
import { maxDraws } from '../sim/flow';

// Reuse one dynamic buffer for all active taps; the simulation owns the water.
export function tapStreams(room:T.Group,s:StudioHouse,level:number) {
  if(!s.items.some(f=>f.level===level && ['sink','shower'].includes(f.kind))) return;
  const geom=new T.BufferGeometry();
  const positions=new T.BufferAttribute(new Float32Array(6*32*maxDraws),3).setUsage(T.DynamicDrawUsage);
  geom.setAttribute('position',positions);
  const mist=new T.LineSegments(geom,new T.LineBasicMaterial({color:0xb0efff,transparent:true,opacity:.8,depthWrite:false}));
  mist.name='卫浴出水';
  mist.frustumCulled=mist.visible=false;
  mist.raycast=()=>{};
  room.add(mist);
  return (time:number)=>{
    let n=0;
    for(const j of s.rain?.delivery?.flow?.runs??[]){
      const f=s.items[j.i];
      if(!j.rate || !f || f.level!==level || f.kind==='wc') continue;
      const shower=f.kind==='shower',yaw=furnitureYaw(f);
      const count=shower?Math.ceil(j.rate*.8):3;
      for(let i=0;i<count;i++){
        const a=i*2.4+yaw, t=(time*1.6+i*.618)%1;
        for(const u of [t, Math.min(1,t+.105)]){
          const radius=shower?(.06+.02*(i%4))*(1+u*1.7):.008;
          positions.setXYZ(n++,f.x+Math.sin(a)*radius,shower?1.86-1.7*u:1.076-.2*u,f.z+Math.cos(a)*radius);
        }
      }
    }
    mist.visible=!!n;
    geom.setDrawRange(0,n);
    if(n) positions.needsUpdate=true;
  };
}
