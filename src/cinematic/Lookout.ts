import * as T from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { PaintedBatch } from '../recovery/world/PaintedBatch';
import { HERO_PATHS } from './HeroCameraSpline';
import { randomStream } from './SurveyLandscape';
import type { VisitId } from './VisitTracker';

// Snapshot the two supplied rigs before the gameplay mixers take their first
// step. Share texture and geometry, never pose, hit tint, or collision state.
export function traveller(asset:T.Object3D, rabbit:boolean) {
  const model=clone(asset);
  model.updateMatrixWorld(true);
  model.traverse(mesh=>{
    if(!(mesh instanceof T.SkinnedMesh)) return;
    mesh.frustumCulled=false;
    if(mesh.material instanceof T.MeshBasicMaterial) {
      mesh.material=mesh.material.clone();
      mesh.material.toneMapped=false;
      mesh.material.color.setRGB(.86,.9,1);
    }
  });
  for(const sign of [-1,1]) {
    const limb=sign===1?'Left':'Right';
    const arm=model.getObjectByName('mixamorig'+limb+'Arm');
    if(!arm?.parent) continue;
    const parent=arm.parent.getWorldQuaternion(new T.Quaternion());
    const turn=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),-sign*(rabbit?.21:.39));
    arm.quaternion.premultiply(parent.clone().invert().multiply(turn).multiply(parent));
  }
  model.scale.multiplyScalar(rabbit?1.98:1.65);
  model.rotation.y=Math.PI+(rabbit?-.38:-.13);
  return model;
}

const metal=0x34434f, shade=0x1e2b37, yellow=0xe6a43a, white=0xa9bdc1;
function girders(b:PaintedBatch, cable:boolean, side:number) {
  const x=side*5.65;
  b.add('box',metal,x,2,-7.3,.86,11,.79,.21,0,-.074*side);
  b.add('box',shade,x-side*.4,2,-7.2,.13,11,1.04,.21,0,-.074*side);
  b.add('box',yellow,x,2.51,-7.3,1.01,.38,.94,.21,0,-.074*side);
  b.limb([x,2,-7.3],[side*3.3,7,-6.5],.32,metal,'box');
  for(let i=0;i<3;i++) {
    b.add('box',white,x-side*.2,3.24+i*.25,-6.84,.5,.08,.075,.2);
  }
  if(!cable)return;
  for(const dx of [0,.31]) {
    const tip=(t:number):[number,number,number]=>[x+side*dx-9*t*side,6.6-6*t*(1-t)+.8*t,-8.2];
    for(let i=0;i<12;i++) b.limb(tip(i/12),tip((i+1)/12),.049,shade);
  }
}
function branch(b:PaintedBatch, autumn:boolean, rand:()=>number, s:number) {
  const bark=0x433337;
  const colors=autumn?[0x742327,0xb13621,0xe75420,0xf78c27]:[0x203939,0x305947,0x56804c,0x839c4b];
  const root=s*6.45;
  b.limb([root,-.3,-8.7],[s*5.7,4.8,-8.1],.63,bark);
  b.limb([s*5.9,3.3,-8.2],[s*3.55,5.45,-8],.2,bark);
  for(let k=0;k<9;k++) {
    const x=s*(2.85+rand()*3.7), y=6.56-Math.abs(x)*.44+.4*rand(), z=-8.6+rand();
    b.limb([s*5.7,4.82,-8.1],[x,y,z],.093,bark);
    for(let j=0;j<5;j++) {
      const r=rand();
      b.add('canopy',colors[j%3],x+rand()-.5,y+.33*rand(),z+rand()-.5,1.2+r,.58+r*.39,1.31+r,.4,r*.46,r*.34);
    }
    for(let j=0;j<11;j++) {
      const u=rand()-.5;
      b.add('bud',colors[Math.floor(rand()*4)],x+u*2.66,y-.92*rand()+.24,z+rand()-.2,
        .21,.34+rand()*.21,.115,rand(),.41,u*2+.45);
    }
  }
}

export function lookout(id:VisitId, actors:T.Group) {
  const path=HERO_PATHS[id], rand=randomStream(id.charCodeAt(0)*37+id.length*751);
  const root=new T.Group(), b=new PaintedBatch();
  root.position.fromArray(path.ledge);
  root.rotation.y=path.bearing;
  const rock=path.frame==='stone', wild=rock||path.frame==='maple'||path.frame==='fir';
  const grass=id==='maplevale'?0x968946:0x697a46;
  const blades=new PaintedBatch();
  const dark=id==='singularity'||id==='deepMine04';
  const side=id==='outpost07'||id==='whitecove'||id==='highlands'||id==='deepMine04'?1:-1;
  // The pair occupies the lower third. Leave a clean opening through the
  // handrail and a narrow sliver of ground visible beneath both boots.
  const x=id==='maplevale'||id==='highlands'?1.95:id==='singularity'?-2:.28;
  const z=-15.8;
  b.add('box',shade,0,-.56,-12,34,.86,12);
  if(wild) {
    b.add('box',dark?0x505768:grass,0,-.275,-12.2,34,.51,11.9);
    for(let i=0;i<105;i++){
      const dx=rand()*31-15.5;
      if(Math.abs(dx-x)<2.48) continue;
      const zz=-13.6-4.4*rand();
      const h=.35+rand()*1.05;
      b.add('rock',dark?0x41475b:0x63715a,dx,-.2,zz,1.6,h,1.8,rand(),rand(),.19);
    }
    const blade=dark?[0x215585,0x3384a1,0x576288]:[0x648240,grass,0x97a953,0xd2bf65];
    for(let i=0;i<355;i++) {
      const dx=rand()*24-12, zz=-10-8*rand();
      if(Math.abs(dx-x)<1.8 || Math.abs(dx-x)<3 && zz>z)continue;
      const c=blade[Math.floor(rand()*blade.length)];
      const height=(.21+rand()*.51)*Math.min(1,Math.abs(dx-x)*.21);
      for(let j=0;j<4;j++) {
        blades.add('bud',c,dx+rand()*.43,.34*height,zz+.3*rand(),.135,height*(1+rand()*.44),.11,rand(),rand()-.3,.85*rand()-.5);
      }
      if(i%5===0) blades.add('bud',dark?0x7fefff:0xffeaaf,dx,height,zz,.11,.19,.12,0,0,-.3);
    }
  }
  const floor=wild?0x929589:0x697680;
  for(let i=-2;i<=2;i++) {
    b.add('box',floor,x+i*1.48,-.127,z+1,1.465,.25,4.55);
    b.add('box',metal,x+i*1.48,.002,z-1,1.465,.012,.058);
    if(!wild) b.add('box',yellow,x+i*1.48,.004,z-.85,1.465,.016,.073);
  }
  if(!wild) for(let i=-10;i<=10;i++) b.add('box',floor,i*1.46,-.104,-12.36,1.45,.18,10.34);
  for(const s of [-1,1]) {
    const start=x+s*(wild?5.3:3.6);
    for(let k=0;k<4;k++) {
      const h=.87+k*.08;
      b.add('box',metal,start+k*s*3,h*.5,-17,.14,h,.15);
      b.add('box',yellow,start+k*s*3,h-.23,-17,.16,.21,.17);
    }
    b.limb([start,.91,-17],[start+9*s,1.15,-17],.115,white,'box');
    b.limb([start,.47,-17],[start+9*s,.71,-17],.095,metal,'box');
  }
  if(rock) {
    for(let i=0;i<3;i++) {
      const xx=side*(6.7+i*.5);
      b.add('box',0x384857,xx,1.33-i*.28,-9.4-i*2,2.5,3.4-i*.55,2.8,.2,.04,side*-.13);
      b.add('box',white,xx,3.04-i*.54,-9.4-i*2,2.69,.26,2.93,.2,.04,side*-.13);
    }
    if(dark) for(let i=0;i<5;i++)
      b.add('bud',i%2?0x178ae5:0x235aba,-5.35+i*.4,.62,-7-i*1.1,.79,4.9-i*.6,1.05,.3,.12,-.34);
    else {
      // Let the trunk rise behind the concrete coping.
      branch(b,false,rand,side);
      b.add('box',metal,side*6.74,1.38,-8.29,2.69,3.27,.31,.2,.04,side*-.13);
      for(const h of [.65,2.15,2.35]) b.add('box',h<1?white:yellow,
        side*6.71,h,-8.08,2.58,.12,.1,.2,.04,side*-.13);
    }
  } else if(wild) branch(b,path.frame==='maple',rand,side);
  else girders(b,path.frame==='cable',side);
  const material=new T.MeshLambertMaterial({vertexColors:true});
  root.add(new T.Mesh(b.bake(),material));
  if(wild) {
    // Shared upward lighting avoids flickering shadow stripes on thin blades.
    const geometry=blades.bake();
    const {position,normal}=geometry.attributes;
    for(let i=0;i<normal.count;i++) {
      const up=.5+.5*T.MathUtils.smoothstep(position.getY(i),0,.5);
      normal.setXYZ(i,normal.getX(i)*.35,up,normal.getZ(i)*.35);
    }
    root.add(new T.Mesh(geometry,material));
  }
  actors.position.set(x,.012,z);
  root.add(actors);
  actors.children.forEach((child,i)=>{
    child.position.set(i?.85:-.81,0,i?-.28:.08);
    for(const contact of [true,false]) {
      const shadow=new T.Mesh(new T.CircleGeometry(1,24),
        new T.MeshBasicMaterial({color:0x14203a,transparent:true,opacity:contact?.4:.22,depthWrite:false}));
      shadow.rotation.x=-Math.PI/2;
      shadow.position.set(x+child.position.x+(contact?0:.53),.017,z+child.position.z+(contact?0:.25));
      shadow.scale.set(contact?.44:1.14,contact?.22:.31,1);
      if(!contact) shadow.rotateZ(-.47);
      root.add(shadow);
    }
  });
  return root;
}
