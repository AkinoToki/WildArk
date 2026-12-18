import * as T from 'three';
import { PaintedParts, cargoPaint } from '../visuals/CargoCase';
import { garden, letters, type Letters } from './Letters';

const yellow=0xf2ad26, graphite=0x20292b;
function recorder() {
  const p=new PaintedParts();
  p.bevel([.83,.44,.46],[0,.24,0],yellow,.054);
  p.box([.76,.086,.48],[0,.07,0],graphite);
  p.box([.52,.25,.47],[-.085,.257,0],0x283638);
  for(const sign of [-1,1]){
    p.box([.16,.068,.475],[.28,.32,0],0xffefbe);
    p.box([.05,.18,.07],[.22*sign,.51,0],graphite);
    for(let i=0;i<5;i++)p.box([.066,.017,.488],[.28,.15+i*.025,0],graphite);
    p.add(new T.CylinderGeometry(.087,.087,.492,12).rotateX(Math.PI/2),
      [sign*.125-.08,.256,0],0xcdd8c8);
    p.add(new T.CylinderGeometry(.043,.043,.5,8).rotateX(Math.PI/2),
      [sign*.125-.08,.256,0],0x141516);
  }
  p.box([.49,.05,.07],[0,.6,0],graphite);
  return p.merge();
}

// A single batch of leaning stems and radial, folded calendula petals.
function marigolds() {
  const verts:number[]=[], tints:number[]=[];
  const tint=new T.Color();
  let seed=387;
  const rnd=()=> (seed=Math.imul(seed,16807)>>>0)/4294967296;
  type Point=[number,number,number];
  const face=(a:Point,b:Point,c:Point,col:number)=>{
    verts.push(...a,...b,...c);
    tint.setHex(col);
    for(let i=0;i<3;i++) tints.push(tint.r,tint.g,tint.b);
  };
  for(let i=0;i<132;i++) {
    const x=(rnd()-.5)*3.08,z=(rnd()-.5)*1.49,h=.27+rnd()*.5;
    const tip:Point=[x+.11*rnd(),h,z-.08];
    face([x-.018,0,z],[x+.018,0,z],tip,0x386331);
    for(let k=0;k<5;k++) {
      const a=i*23.4+k*2.4;
      const dx=.27*Math.sin(a),dz=.27*Math.cos(a);
      face([x,k*h*.14,z],[x+dx*.5+.21*dz,k*h*.14+.13,z+dz*.5-.21*dx],
        [x+dx,k*h*.14+.17,z+dz],k%2 ? 0x779432 : 0x4c7e38);
    }
    const r=.057+rnd()*.078, angle=rnd()*6.28;
    for (let j=0;j<10;j++){
      const p=(k:number):Point=>{
        const dx=Math.cos(angle+k*.628),dz=Math.sin(angle+k*.628);
        return [tip[0]+r*dx,tip[1]+r*(.4+.29*dz-.37*dx),tip[2]+r*dz];
      };
      face(tip,p(j),p(j+.96),i%4===0 ? 0xffefb6 : j%2 ? 0xffae29 : 0xffdf63);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(tints,3));
  geo.computeVertexNormals();
  const flowers=new T.Mesh(geo,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,emissive:0x231309}));
  flowers.position.set(garden.x,garden.y+.43,garden.z);
  return flowers;
}

export function signalGarden(group:T.Group) {
  const planter = new PaintedParts();
  const {x,y,z}=garden;
  planter.box([3.38,.4,1.8],[x,y+.2,z],0x57605b);
  planter.box([3.5,.08,1.88],[x,y+.338,z],0xc29f61);
  planter.box([3.23,.09,1.64],[x,y+.384,z],0x332421);
  for(const {x,y,z} of letters.slice(1)){
    planter.box([.96,.15,.65],[x,y+.077,z],0x323b3d);
    planter.box([.7,.51,.51],[x,y+.35,z],0x566164);
    planter.box([.85,.048,.55],[x,y+.59,z],0xe9ddc2);
  }
  const material=cargoPaint();
  const housing=planter.mesh(material);
  const units=new T.InstancedMesh(recorder(),material,letters.length);
  const indicators=new T.InstancedMesh(new T.OctahedronGeometry(.176),new T.MeshBasicMaterial({toneMapped:false}),5);
  indicators.frustumCulled=false;
  const m=new T.Object3D(), points=[...letters,garden].map(({x,y,z},i)=>new T.Vector3(x,y+(i===0?.006:.611),z));
  for(let i=0;i<4;i++) {
    m.position.copy(points[i]);
    m.rotation.y=i===0 ? -.28 : i===1 ? -.74 : i===2 ? 0 : .84;
    m.updateMatrix();units.setMatrixAt(i,m.matrix);
  }
  units.castShadow=units.receiveShadow=true;
  const flowers=marigolds();
  const count=220;
  const dust=new T.InstancedMesh(new T.PlaneGeometry(.072,.039),new T.MeshBasicMaterial({color:0xffdc71,side:T.DoubleSide}),count);
  const petals=new T.Sphere(new T.Vector3(82,17,6.5),10);
  dust.boundingSphere=petals;
  group.add(housing,units,indicators,flowers,dust);
  let scale=0;
  const tint=new T.Color();
  return (book:Letters,alive:boolean,time:number,dt:number,markers:boolean,eye:T.Vector3,frustum:T.Frustum)=>{
    scale=T.MathUtils.damp(scale,alive?1:0,alive?2.7:12,dt);
    flowers.visible=scale>.005;
    flowers.scale.y=scale;
    dust.visible=alive && book.complete && eye.distanceToSquared(petals.center)<55*55 && frustum.intersectsSphere(petals);
    if(dust.visible) {
      for(let i=0;i<count;i++) {
        const t=(i*.618+time*.125)%1, a=33.43*i+t*5, r=1+5*t;
        m.position.set(81+Math.cos(a)*r+t*3,13.97+t*6+.4*Math.sin(3*a),6.5+Math.sin(a)*r);
        m.scale.setScalar(Math.sin(t*Math.PI)*1.25);
        m.rotation.set(a*3,a,4*a);
        m.updateMatrix();dust.setMatrixAt(i,m.matrix);
      }
      dust.instanceMatrix.needsUpdate=true;
    }
    indicators.visible=markers;
    if(!markers) return;
    points.forEach((p,i)=>{
      const on = i===4 ? book.bloomed : book.found.has(i);
      m.position.copy(p);m.position.y+=1.25+.102*Math.sin(time*2+i);
      m.rotation.set(0,time*1.6,0);
      m.scale.set(.89,1.72,.89).multiplyScalar(on?.54:1);
      m.updateMatrix();
      indicators.setMatrixAt(i,m.matrix);
      indicators.setColorAt(i,tint.setHex(on?0x5ef5dc:0xffed62));
    });
    indicators.instanceMatrix.needsUpdate=indicators.instanceColor!.needsUpdate=true;
  };
}
