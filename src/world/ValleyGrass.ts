import * as T from 'three';
import type { FrameWorkBudget } from '../core/FrameWorkBudget';
import { sampleWorldHeight,riverHalfWidth,riverX,type GroundPoint } from './WorldTerrain';
import { inVillage, villagePaths } from './VillagePlan';
import { GROVE } from './GrovePlan';

// Compact brush stamps, broad blades, just a few daisies in each patch.
// A single instanced batch per district is built lazily and reused on return.
function tussock(flowers:boolean) {
  const positions:number[]=[], colors:number[]=[], indices:number[]=[];
  const tint=new T.Color();
  function point(x:number,y:number,z:number,col:number) {
    positions.push(x,y,z);
    tint.setHex(col);
    colors.push(tint.r,tint.g,tint.b);
  }
  for(let j=0;j<14;j++) {
    const angle=j*2.4,s=Math.sin(angle),c=Math.cos(angle),r=Math.sqrt(j/14)*.38;
    const x=r*c,z=r*s,h=.235+.175*Math.sin(j*1.7)**2-r*.22;
    const i=positions.length/3;
    point(x-.094*s,-.03,z+.094*c,0x456333);
    point(x+.094*s,-.03,z-.094*c,0x5d7e38);
    point(x+c*.115,h,z+s*.115,j%3===1?0xc6cd5f:0x9eb942);
    indices.push(i,i+1,i+2);
  }
  if(flowers)for(let j=0;j<3;j++){
    const x=j*.21-.27,z=Math.sin(j*4.1)*.29,h=.326+.088*j;
    const k=positions.length/3;
    point(x-.018,0,z,0x547331);point(x+.018,0,z+.019,0x658435);point(x,h,z,0x718f33);
    indices.push(k,k+1,k+2);
    for(let p=0;p<5;p++){
      const a=p*Math.PI*.4,s=Math.sin(a),c=Math.cos(a);
      const i=positions.length/3;
      point(x,h,z,0xfbad26);
      point(x+c*.105-s*.051,h+.031+.051*s,z+s*.105+c*.051,0xfffaea);
      point(x+c*.118+s*.05,h+.031+.051*s,z+s*.118-c*.05,0xfffdeb);
      indices.push(i,i+1,i+2);
    }
  }
  const g=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(positions,3))
    .setAttribute('color',new T.Float32BufferAttribute(colors,3)).setIndex(indices);
  const normals=new Float32Array(positions.length);
  for(let j=1;j<normals.length;j+=3)normals[j]=1;
  return g.setAttribute('normal',new T.BufferAttribute(normals,3));
}
function free(x:number,z:number) {
  if(Math.abs(x-riverX(z))<riverHalfWidth(z)+.29 || inVillage(x,z))return false;
  if(x>143.8 && x<171.8 && z< -284.8 && z> -326.6)return false;
  if(Math.abs(x-176.4)<1.72 && z> -330.5)return false;
  if(x>=163.8 && x<176 && Math.abs(z+283.2)<.86)return false;
  if(x>=161 && x<176 && Math.abs(z+329)<1.4)return false;
  if(Math.abs(x-161)<1.42 && z< -329 && z> -342)return false;
  if(x>177.9 && x<184.5 && z< -313 && z> -325)return false;
  if(Math.abs(x-187)<1.61 && z< -313 && z> -334)return false;
  return (x-199)**2+(z+327)**2>30;
}
type Field={x:number;z:number;group?:T.Group;job?:Generator<void,T.Group>};
export class ValleyGrass {
  private readonly fields:Field[]=[{x:165,z:-312},{x:440,z:-105},{x:-142,z:-291},{x:328,z:299}];
  private readonly shapes=[tussock(false),tussock(true)];
  private readonly time={value:0};
  private readonly actor={value:new T.Vector2()};
  private readonly mat=new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true});
  constructor(private scene:T.Scene,private budget?:FrameWorkBudget) {
    this.mat.customProgramCacheKey=()=>'valley-verge';
    this.mat.onBeforeCompile=s=>{
      s.uniforms.uActorPos=this.actor;
      s.uniforms.uGrassTime=this.time;
      s.vertexShader='uniform vec2 uActorPos;uniform float uGrassTime;\n'+s.vertexShader.replace('#include <project_vertex>',`
        vec4 pos=instanceMatrix*vec4(transformed,1.);
        vec2 away=pos.xz-uActorPos;
        float push=1.-smoothstep(.14,.96,length(away));
        float h=max(0.,pos.y-instanceMatrix[3].y);
        pos.xz+=h*(1.65*push*away+vec2(.14,.036)*sin(pos.x*.91+pos.z*.39+uGrassTime*2.7));
        pos.y-=h*.75*push;
        vec4 mvPosition=modelViewMatrix*pos;
        gl_Position=projectionMatrix*mvPosition;`);
      s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_begin>',`
        #include <normal_fragment_begin>
        normal*=faceDirection;
      `);
    };
  }
  private *assemble(field:Field) {
    const farm=field===this.fields[0];
    let seed=34300+field.x;
    const rand=()=>(seed=seed*16807%2147483647)/2147483647;
    const group=new T.Group();
    const meshes=this.shapes.map((g,i)=>{
      const m=new T.InstancedMesh(g,this.mat,i?650:farm?6600:1600);
      m.count=0;m.receiveShadow=true;
      group.add(m);
      return m;
    });
    const o=new T.Object3D(),color=new T.Color();
    const patch=(cx:number,cz:number,num:number,radius:number,flower:boolean)=>{
      for(let j=0;j<num;j++){
        const a=rand()*6.28,d=radius*Math.sqrt(rand());
        const x=cx+Math.cos(a)*d,z=cz+Math.sin(a)*d;
        if(!free(x,z))continue;
        const m=meshes[flower && j%5===0?1:0];
        if(m.count>=m.instanceMatrix.count)continue;
        o.scale.set(1,.61+.71*rand(),1).multiplyScalar(.77+.56*rand());
        o.rotation.y=rand()*6.28;
        o.position.set(x,sampleWorldHeight(x,z),z);
        o.updateMatrix();
        m.setColorAt(m.count,color.setScalar(.7+rand()*.46));
        m.setMatrixAt(m.count++,o.matrix);
      }
    };
    if(farm) {
      for(let i=0;i<220;i++) {
        const x=[173.2,179.7,142.25,158+14*Math.cos(i)][i%4];
        const z=i%4===3 ? -281+1.48*Math.sin(i) : -277-52*rand();
        patch(x,z,17,2.07,i%5===0);
        if(i%10===0)yield;
      }
      for(let i=0;i<180;i++) {
        const x=i%4===0 ? 96+rand()*6 : 140+57*rand(),z=-279-87*rand();
        patch(x,z,27,2+rand()*2,i%5===0);
        if(i%10===0)yield;
      }
    }
    if(!farm){
      const id=field===this.fields[1]?'quarry04':field===this.fields[2]?'outpost07':'whitecove';
      for(const [x1,x2,z1,z2] of villagePaths[id]) {
        const alongX=x2-x1>z2-z1;
        for(const sign of [-1,1])for(let j=0;j<10;j++){
          const x=alongX?T.MathUtils.lerp(x1,x2,rand()):sign<0?x1-.9:x2+.9;
          const z=alongX?(sign<0?z1-1:z2+1):T.MathUtils.lerp(z1,z2,rand());
          patch(x,z,12,1.75,j%4===0);
        }
        yield;
      }
    }
    for(const t of GROVE)if((t.x-field.x)**2+(t.z-field.z)**2<75**2){
      patch(t.x,t.z,54,2.45,true);
      yield;
    }
    return group;
  }
  update(feet:GroundPoint,origin:GroundPoint,dt:number){
    this.time.value+=dt;
    this.actor.value.set(feet.x,feet.z);
    for(const f of this.fields){
      const near=(feet.x-f.x)**2+(feet.z-f.z)**2<142**2;
      if(near && !f.group){
        const task=f.job??=this.assemble(f);
        while(!this.budget||this.budget.remaining('background')>0){
          const step=this.budget?this.budget.measure('background',()=>task.next()):task.next();
          if(step.done){
            f.group=step.value;
            f.job=undefined;
            this.scene.add(f.group);
            break;
          }
        }
      }
      if(f.group){
        f.group.visible=near;
        f.group.position.set(-origin.x,0,-origin.z);
      }
    }
  }
}
