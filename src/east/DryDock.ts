import * as T from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { ProceduralMaterialSet } from '../visuals/ProceduralMaterials';
import { TransitFabric } from '../visuals/TransitFabric';
import { SurfacePaint } from '../visuals/Weathering';
import { lightDock } from './DockLight';

type Point = [number, number, number];
const steel = SurfacePaint.Steel;
const enamel = SurfacePaint.Enamel;
const iron = 0x283439, charcoal = 0x192229, teal = 0x41595c, chalk = 0xabb6a7;
const yellow = 0xe1a44e, rust = 0x945334, rubber = 0x101619;
const V = T.Vector3;
const origin = new V(95,3.8,-26);
const list = new T.Quaternion().setFromEuler(new T.Euler(-.093,.515,-.215,'YXZ'));
export const ferryFrame={origin,list};
const point = (x:number,y:number,z:number) => new V(x,y,z).applyQuaternion(list).add(origin);
const up = new V(0,1,0);

function block(physics:PhysicsWorld, center:T.Vector3, size:Point, id:string, q?:T.Quaternion) {
  physics.addStaticBox(center,new V(...size).multiplyScalar(.5),new T.Group(),id,['ClimbableWall'],q);
}

// Painted on the old botanical ferry, above the tidemark. Fold the
// calendula and broken speed lines into the hull batch on both sides.
function seedLine(ship:TransitFabric, side:number) {
  const onWall=(z:number,y:number):Point=>[side*3.807,y-2.215,3.48+z];
  for(let j=0;j<11;j++){
    const a=j*2*Math.PI/11+.24;
    const petal=(d:number,r:number)=>onWall(Math.cos(a+d)*r,Math.sin(a+d)*r);
    ship.face(petal(-.22,.12),petal(-.11,.35),petal(.05,j===2?.26:.37),petal(.21,.14),
      j%3===2?0xe79531:0xffc453,enamel);
  }
  ship.face(onWall(-.1,-.05),onWall(.04,-.11),onWall(.114,.05),onWall(-.044,.12),0x985128,enamel);
  for (const [y,a,b] of [[-.1,-2,-.54],[.044,-1.73,-.47],[-.1,.58,1.22],[.044,.47,1.15]]) {
    ship.face(onWall(a,y),onWall(b,y),onWall(b+.034,y+.071),onWall(a+.12,y+.071),0xb16c34,enamel);
  }
}

// The low-detail bridge stays in place while the detailed prop decodes.
function wheelhouseProxy(){
  const pilot=new TransitFabric();
  const box=pilot.box.bind(pilot);
  box(0,.48,-4.72,5.08,.96,3.58,0x83908e);
  box(0,1.62,-4.72,4.98,1.32,3.46,0x17262f,enamel);
  for (let side of [-1,1]) {
    for (let i=0;i<6;i++) box(i-2.5,1.62,-4.72+side*1.774,.092,1.32,.09,0xb2bcac,steel);
    for (let i=-1;i<2;i++) box(2.54*side,1.62,-4.72+i*1.14,.09,1.32,.075,0xaeb9b3,steel);
    box(2.55*side,.78,-4.72,.04,.09,3.54,yellow,enamel);
    pilot.cable([0,4.32,-4.3],[side*3.25,.08,-6.3],.37,.029);
    box(1.56*side,1,-7.18,.83,2,1.1,iron,steel);
    box(1.56*side,1.53,-7.18,.86,.32,1.12,0xad5536,steel);
  }
  box(0,2.35,-4.72,5.76,.21,4.32,0x809394);
  box(0,2.49,-4.72,5.6,.07,4.16,chalk);
  box(0,3.7,-4.3,.19,3.4,.19,teal,steel);
  box(0,4.48,-4.3,2.61,.13,.16,0xa09577,steel);
  box(0,5.45,-4.3,.28,.27,.28,yellow,enamel);
  box(1.1,2.95,-4.57,.16,.84,.2,iron,steel);
  box(1.1,3.41,-4.57,1.77,.21,.42,chalk,steel);
  pilot.cable([0,5.33,-4.32],[.3,2.32,-8.7],.31,.017);
  const mesh=pilot.mesh(new V());
  mesh.name='归港号 · 驾驶舱远景';
  return mesh;
}

// One weathered mesh in the coordinate system of the old upper deck.
// Build the hull from sheer lines so the bow curves in both planes.
function ferry(parent:T.Group, physics:PhysicsWorld) {
  const ship = new TransitFabric();
  const box = ship.box.bind(ship);
  const beam = ship.beam.bind(ship);
  const face = ship.face.bind(ship);
  // z, half breadth, forward rise.
  const stations:Point[] = [[-11,3,0],[-9.4,4.03,0],[-7,4.22,0],[4,4.22,0],
    [7,4.12,0],[8.6,3.8,.07],[10,3.05,.25],[11.3,1.63,.53],[12.2,.14,.78]];
  const strakes:Point[] = [[-6,.68,0x2c2223],[-4.9,.92,0x813e29],[-4.44,.98,0x363f40],
    [-3.83,1,teal],[-3.67,1.02,iron],[-3.49,1.02,0xb69e6d],[-3.42,1,0x566565],[-2.92,1,iron]];
  const rail:Point[] = [[-8,2.9,0],[-7.1,3.62,0],[-5,3.78,0],[4.95,3.78,0],
    [6.54,3.5,0],[7.76,2.75,0],[8.51,1.63,0],[8.82,.59,0],[8.82,0,0]];
  for (const side of [-1,1]) {
    const at = (st:Point,h:number,w=1):Point => [st[1]*w*side,h+st[2],st[0]];
    for (let i=1;i<stations.length;i++) {
      const a=stations[i-1], b=stations[i];
      for (let k=1;k<strakes.length;k++) {
        const [y,w,c]=strakes[k], [l,v]=strakes[k-1];
        face(at(a,l,v),at(b,l,v),at(b,y,w),at(a,y,w),c,steel);
      }
      face(at(a,-2.92),at(b,-2.92),at(b,-2.92,0),at(a,-2.92,0),0x4d5b5b,steel);
      beam(at(a,-2.91),at(b,-2.91),.19,.18,iron);
      // The old handrail is torn off at the stair landing.
      for (const y of [0,.4,.79]) {
        if (i===3 && side>0) continue;
        beam(at(a,y-2.92),at(b,y-2.92),.05,.05,0x857961);
      }
      if (i!==3||side<0) for (let n=0;n<b[0]-a[0];n+=1.3) {
        const p=new V(...at(a,-2.92)).lerp(new V(...at(b,-2.92)),n/(b[0]-a[0]));
        beam(p.toArray(),p.addScaledVector(up,.79).toArray(),.055,.055,teal);
      }
    }
    // Curved wrap-around salon. Dark windows are recessed in pale metal mullions.
    for (let i=1;i<rail.length;i++) {
      const a=rail[i-1], b=rail[i];
      const band=(y:number,h:number,color:number,scale=1) =>
        face(at(a,y,scale),at(b,y,scale),at(b,y+h,scale),at(a,y+h,scale),color,enamel);
      band(-2.92,1.13,chalk);
      band(-1.79,1.47,0x14232a,.997);
      band(-.32,.31,0xb6b5a0);
      band(-2.63,.095,teal,1.002);
      band(-2.55,.22,0x748982,1.002);
      beam(at(a,-.155),at(b,-.155),.34,.21,teal);
      beam(at(a,-1.79),at(b,-1.79),.11,.06,0x748982);
      beam(at(a,-.03),at(b,-.03),.26,.06,chalk);
      face(at(a,0),at(b,0),at(b,0,0),at(a,0,0),0x728180,steel);
      const from=new V(...at(a,-1.8)), to=new V(...at(b,-1.8));
      const pieces=Math.ceil(from.distanceTo(to)/1.47);
      for (let j=0;j<pieces;j++) {
        const p = from.clone().lerp(to,j/pieces);
        beam(p.toArray(),p.clone().addScaledVector(up,1.53).toArray(),.12,.12,0x89968a);
        if (i!==3) continue;
        const length=(b[0]-a[0])/pieces;
        box(side*3.79,-.62,p.z+length*.5,.04,.03,length,0x434b49,steel);
        if ((j+side)%3===0)
          beam([p.x,-1.75,p.z],[p.x,-.69,p.z+length],.105,.064,rust);
        else if (j%2) box(side*3.79,-1.37,p.z+length*.47,.025,.74,length*.78,0x27414a,enamel);
        const wash=.3+.56*Math.sin(j*2.4)*Math.sin(j*2.4);
        box(side*3.795,-1.84-wash*.5,p.z,.02,wash,.044,0x775543);
        for (let k=0;k<3;k++) {
          box(side*3.791,-1.83-wash*.23,p.z+.03+k*.03,.014,wash*(.43-k*.12),.026,0x99664e);
        }
        // High glints along the remaining panes, with broken diagonal gaps.
        if (j%3!==1) {
          const s0=p.z+.08, s1=s0+length*.59;
          face([3.789*side,-.49,s0],[3.789*side,-.89,s0],
            [3.789*side,-.58,s1],[3.789*side,-.49,s1],0x365056,enamel);
        }
      }
    }
    seedLine(ship,side);
    for (const z of [-8.2,-5.3,5.2,8.1]) {
      const x=side*4.3,y=-3.43;
      for (let j=0;j<12;j++) {
        const p=(n:number):Point=>[x,y+.5*Math.sin(n*Math.PI/6),z+.5*Math.cos(n*Math.PI/6)];
        beam(p(j),p(j+1),.26,.27,rubber);
      }
      beam([side*4,y+1,z+.11],[x,y+.39,z],.06,.06,rust);
    }
    // Torn roof handrails. Keep the walk across the brow clear.
    for (const [a,b] of [[-7,-2],[5,6.6]]) {
      for (let j=0;j<=4;j++) box(side*3.48,.37,a+(b-a)*j/4,.058,.74,.059,teal,steel);
      for (const h of [.36,.76]) beam([side*3.48,h,a],[side*3.48,h,b],.067,.06,teal);
    }
    for (let i=0;i<4;i++) {
      box(side*2,.1,3.95+i*.38,1.4,.21,.31,iron,steel);
      box(side*2,.215,3.95+i*.38,1.3,.033,.17,teal,steel);
    }
  }
  box(0,-1.5,-7.96,5.9,2.92,.13,teal,steel);
  box(0,-3.73,-10.94,6,1.69,.15,teal,steel);
  box(0,-3.45,12.21,.3,3.2,.08,rust,steel);
  for(let j=-3;j<=7;j++){
    box(0,.004,j*.82,5.7,.008,.018,teal,steel);
    for(const s of [-1,1]) {
      box(s*2.93,.022,j*.82,.048,.043,.05,iron,steel);
      if(j%2===0) box(s*3.18,.009,j*.82,.083,.017,.57,0xb5b390,enamel);
    }
  }
  for(const s of [-1,1]){
    box(s*2.49,.1,6.3,.51,.21,.39,teal,steel);
    box(s*2.49,.34,6.3,.19,.31,.2,iron,steel);
    box(s*2.49,.54,6.3,.36,.11,.35,rust,steel);
  }
  ship.ivy(-1.13,2.42,-2.52,1.47,1,2.4);
  ship.ivy(-2.21,.05,7.98,1.69,1,1.5);
  const mesh = ship.mesh(new V());
  mesh.position.copy(origin);
  mesh.quaternion.copy(list);
  mesh.name='归港号 · 失事渡轮';
  const pilot=wheelhouseProxy();
  mesh.add(pilot);
  parent.add(mesh);

  block(physics,point(0,-2.35,-.35),[7.52,4.7,14.5],'归港号 · 甲板',list);
  block(physics,point(0,-2.35,7.60),[5.58,4.7,1.53],'归港号 · 前甲板',list);
  block(physics,point(0,-2.35,8.55),[2.63,4.7,.51],'归港号 · 前甲板',list);
  block(physics,point(0,-4.23,9.17),[5.94,2.74,2.51],'归港号 · 船首',list);
  block(physics,point(0,-4.04,10.99),[3.36,3.01,1.47],'归港号 · 船首',list);
  block(physics,point(0,-3.96,-9.25),[6.4,2.06,3.47],'归港号 · 船尾',list);
  block(physics,point(0,1.26,-4.72),[5.18,2.52,3.81],'归港号 · 驾驶舱',list);
  block(physics,point(0,3.94,-4.3),[.23,2.83,.23],'归港号 · 桅杆',list);

  // Gangway pivots at the low edge of the listed deck. Its visible floor
  // and the top of its collision box share exactly the same frame.
  const q=list.clone().multiply(new T.Quaternion().setFromAxisAngle(new V(0,0,1),-.184));
  const length=9.47;
  const foot = point(3.72,0,2);
  const brow = new TransitFabric();
  brow.box(length/2,-.17,0,length,.34,3.18,0x677574,steel);
  for (const side of [-1,1]) {
    brow.box(length/2,.022,side*1.45,length,.04,.17,yellow,enamel);
    brow.box(length/2,-.2,side*1.57,length,.47,.11,iron,steel);
    for(let i=0;i<9;i++) {
      brow.box(i+.44,.05,side*1.45,.33,.023,.173,iron,steel);
      brow.box(i+.58,.027,0,.047,.044,2.58,0x4a5050,steel);
    }
  }
  const ramp=brow.mesh(new V());
  ramp.name='归港号 · 登船舷梯';
  ramp.position.copy(foot);
  ramp.quaternion.copy(q);
  parent.add(ramp);
  block(physics,new V(length/2,-.17,0).applyQuaternion(q).add(foot),[length,.34,3.18],ramp.name,q);
  return [mesh.material,ramp.material,pilot.material];
}

// Interrupted crane rails high over the basin. Decreasing soffit heights
// frame strips of sky between the spans when seen along the channel.
function gantry(parent:T.Group, physics:PhysicsWorld) {
  const yard=new TransitFabric();
  const beam=yard.beam.bind(yard), box=yard.box.bind(yard);
  const slab=(a:Point,b:Point,w:number,h:number,color:number)=>{
    beam(a,b,w,h,color,SurfacePaint.Concrete);
    const p=new V(...a), d=new V(...b).sub(p);
    const right=up.clone().cross(d).normalize(), along=d.clone().normalize();
    const u=along.clone().cross(right);
    const q=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(right,u,along));
    block(physics,p.clone().addScaledVector(d,.5),[w,h,d.length()],'船坞 · 起重栈桥',q);
    for (let i=-1;i<=1;i++) {
      const from=p.clone().addScaledVector(right,.45*w*i).addScaledVector(u,-h*.5);
      beam(from.toArray(),from.clone().add(d).toArray(),.33,.58,iron);
      if (i!==0) {
        for(let j=0;j<13;j++){
          const post=from.clone().addScaledVector(d,j/13).addScaledVector(u,h);
          beam(post.toArray(),post.clone().addScaledVector(u,1.1).toArray(),.12,.12,steelBlue);
        }
        const top=from.clone().addScaledVector(u,h+1.11);
        beam(top.toArray(),top.clone().add(d).toArray(),.12,.17,iron);
      }
    }
    for (let i=0;i<14;i++) {
      const ctr=p.clone().addScaledVector(d,i/14).addScaledVector(u,-h*.51);
      beam(ctr.clone().addScaledVector(right,-.49*w).toArray(),
        ctr.clone().addScaledVector(right,.49*w).toArray(),.14,.28,teal);
    }
  };
  const steelBlue=0x45545a;
  for (let i=0;i<4;i++) {
    const x=71+i*14,h=11.7+i*3.6;
    slab([x-4,h-2.92,-10.7],[x+4,h+2.92,-45.6],i===3?7:10.2,3.67,0x566060);
    for (const s of [-1,1]) {
      const xp=x+s*3.8,z=-28-s*16.7,ht=h+s*2.81;
      box(xp,ht*.5,z,3.69,ht,3.66,steelBlue);
      block(physics,new V(xp,ht*.5,z),[3.69,ht,3.66],'船坞 · 龙门墩');
      box(xp,1.42,z,4.23,2.84,4.16,iron);
      box(xp,2.63,z,4.27,.22,4.2,0xb48c49);
      box(xp,ht-2.4,z,6.69,1.83,4.78,teal);
      for (const sx of [-1,1]) beam([xp+sx*1.51,ht-6.5,z],[xp+sx*4.25,ht-1.81,z-s*3.5],.87,1.44,iron);
    }
  }
  // Canted ribs behind the catwalk converge to a vanishing point over the stern.
  for(let i=0;i<3;i++) {
    const h=5.85+i*4.57;
    slab([64.6,h-2.57,-9.8],[64.6,h+2.57,-46.3],4.2,3.68,0x344345);
  }
  for (const z of [-11.16,-45]) {
    box(93,4.22,z,56,8.44,1.64,0x464e50);
    block(physics,new V(93,4.22,z),[56,8.44,1.64],'船坞 · 防波堤');
    const sign=z<-30?1:-1;
    for (let j=0;j<6;j++) {
      box(93,j*.96+1,z+sign*.93,55.9,.13,.28,teal);
      if (j%2) yard.ivy(72+j*7,8.44,z+sign*.92,1.7+j*.51,sign,3.7);
    }
    for (let j=0;j<3;j++) {
      for(let k=0;k<2;k++) yard.cable([70+j*14,10+j*2,z+sign*2],
        [84+j*14,12+j*2,z+sign*2],2.33+k,.043);
    }
  }
  // Exposed ends of missing cross braces interrupt the skylight at
  // different intervals. Leave a clear opening above the mast and brow.
  for(const [x,y,z,length] of [[92,14.5,-29.4,2.7],[106,17.8,-25.8,3.92],[78,10.4,-21.3,3.25]]) {
    const edge=x-.23*(z+28)-2.25;
    const end:Point=[edge+length,y-.61,z-.52*length];
    beam([edge-1,y,z+.52],end,.36,.22,iron);
    beam([edge-1,y-1.42,z+.52],[edge+length*.58,y-.4,z-.30*length],.15,.16,rust);
    yard.cable(end,[edge-1.7,y-.96,z+3.4],1.27,.038);
  }
  yard.cable([83,12.4,-11],[90.4,14,-45],3.9,.077);
  yard.cable([82,12.4,-11],[90,14,-45],4.21,.037);
  for(let i=0;i<52;i++) {
    const x=69+(i*2.75)%50,z=i%2?-41.1:-14.5;
    box(x,.12,z+.4*Math.sin(i*7),.4+Math.sin(i)*.15,.47,.35,steelBlue);
  }
  const mesh=yard.mesh(new V());
  mesh.name='船坞 · 断跨起重栈桥';
  parent.add(mesh);
}

export function buildDryDock(group:T.Group,physics:PhysicsWorld,_mats:ProceduralMaterialSet) {
  const receivers=ferry(group,physics);
  gantry(group,physics);
  return lightDock(group,receivers);
}
