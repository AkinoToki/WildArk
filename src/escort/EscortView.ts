import * as T from 'three';
import {SquadView} from './SquadView';
import type {Handover} from './Handover';
import { cargoPaint, Finish, PaintedParts } from '../visuals/CargoCase';
import { VineCord } from '../visuals/VineCord';
import { escortPost, guardPoint, street, detour, bendAngle, routes, type EscortStatus } from './route';

const soot=0x24323a, steel=0x446171, enamel=0x336461, milk=0xffefcf, brass=0xe9a340;
const lampXs=[-.49,0,.49];
const lens=(color:number)=>new T.MeshBasicMaterial({color,toneMapped:false});

function trolley() {
  const p=new PaintedParts();
  for(const side of [-1,1]){
    p.bevel([1.94,.12,.12],[-.2,.39,.39*side],soot,.02);
    p.cylinder(.052,.75,[-1.11,.71,.39*side],steel);
    p.box([.08,.54,.13],[.46,.77,.49*side],soot);
    p.box([.08,.54,.13],[-.46,.77,.49*side],soot);
    p.bevel([1.61,.11,.074],[0,.95,.51*side],brass,.017);
    for(const x of [-.68,-.54,-.4])p.box([.065,.14,.014],[x,.62,.52*side],milk,-.32);
  }
  p.add(new T.CylinderGeometry(.05,.05,.91,10).rotateX(Math.PI/2),[-1.11,1.08,0],0x99614a);
  p.bevel([1.58,.27,1.02],[0,.56,0],enamel,.055,Finish.Enamel);
  for(const x of [-.37,.37]){
    p.bevel([.697,.52,.86],[x,.91,0],0xac693d,.03,Finish.Timber);
    p.bevel([.716,.093,.88],[x,1.16,0],0xf3cc8d,.013,Finish.Timber);
    for(const d of [-1,1])p.box([.054,.55,.897],[x+d*.22,.95,0],soot);
    // A pair of lidded lunch tins under the lamp rail.
    p.bevel([.34,.114,.23],[x,1.25,.23],steel,.032);
    p.bevel([.36,.04,.25],[x,1.32,.23],milk,.014,Finish.Enamel);
    p.box([.05,.155,.27],[x,1.28,.23],0xc56038);
  }
  p.bevel([1.44,.11,.25],[0,1.33,-.16],soot,.024);
  for(const x of lampXs){
    for(const y of [1.414,1.787])p.cylinder(.158,.071,[x,y,-.16],brass);
    p.cylinder(.083,.064,[x,1.849,-.16],soot);
    for(const side of [-1,1])p.cylinder(.013,.318,[x+.135*side,1.60,-.16],steel);
  }
  return p;
}

// Four instances share a dished hub and three cream lugs. The angle follows
// distance travelled, so wheels stop turning while the driver waits.
function wheelSet(paint:T.MeshStandardMaterial) {
  const p=new PaintedParts();
  for(const [r,d,col] of [[.305,.14,soot],[.231,.16,brass],[.187,.18,steel],[.082,.2,milk]]){
    p.add(new T.CylinderGeometry(r,r,d,16).rotateX(Math.PI/2),[0,0,0],col);
  }
  for(const a of [0,2*Math.PI/3,4*Math.PI/3]){
    p.add(new T.CylinderGeometry(.019,.019,.208,6).rotateX(Math.PI/2),[.133*Math.cos(a),.133*Math.sin(a),0],milk);
  }
  const wheels=new T.InstancedMesh(p.merge(),paint,4);
  wheels.castShadow=wheels.receiveShadow=true;
  return wheels;
}

// A warm fringe tracked to the number of intact lamps, and soft contact
// under the axle. No extra point lights or shadow cascades on the street.
function lamplight() {
  const pool=new T.Mesh(new T.PlaneGeometry(3.8,2.9),new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{power:{value:1}},
    vertexShader:`varying vec2 p;
      void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 p;
      uniform float power;
      void main(){
        float r=length(p);
        float shade=1.-smoothstep(.33,.62,r);
        float glow=power*(1.-smoothstep(.39,.98,r));
        gl_FragColor=vec4(mix(vec3(1.,.66,.26),vec3(.07,.09,.10),shade),.22*glow+.37*shade);
      }`
  }));
  pool.rotation.x=-Math.PI/2;
  pool.position.y=.066;
  return pool;
}

function timetableBoard() {
  const p=new PaintedParts();
  p.bevel([.69,.26,.49],[0,.13,0],soot,.047);
  p.cylinder(.072,2.35,[0,1.28,0],steel);
  for(let i=0;i<3;i++)p.cylinder(.08,.105,[0,.51+i*.23,0],brass);
  p.bevel([1.13,1.31,.17],[0,1.948,0],soot,.056);
  p.bevel([1.01,1.189,.2],[0,1.948,0],enamel,.028,Finish.Enamel);
  p.box([1.02,.105,.219],[0,2.44,0],brass);
  p.box([1.02,.044,.219],[0,1.47,0],milk);
  for(const d of [-1,1]){
    // Double-sided enamel 07, legible even when the local font lacks CJK.
    for(const x of [-.33,-.107])p.box([.069,.47,.024],[x*d,2.03,.108*d],milk);
    for(const y of [1.795,2.265])p.box([.292,.069,.024],[-.218*d,y,.108*d],milk);
    p.box([.309,.069,.024],[.202*d,2.265,.108*d],milk);
    p.box([.069,.533,.024],[.227*d,2.036,.108*d],milk,-.37*d);
    for(let i=-2;i<=2;i++)p.box([.094,.105,.02],[.151*i,1.616,.108*d],i===2?steel:brass);
  }
  return p;
}

function snare() {
  const p=new PaintedParts();
  p.bevel([.72,.34,.62],[0,.17,0],steel,.024);
  p.cylinder(.133,.83,[0,.75,0],soot);
  for(const y of [.58,.8,1.02])p.cylinder(.159,.095,[0,y,0],brass);
  p.bevel([.57,.46,.49],[0,1.39,0],enamel,.062);
  p.bevel([.61,.088,.54],[0,1.59,0],milk,.018);
  p.add(new T.CylinderGeometry(.199,.199,.45,10).rotateX(Math.PI/2),[0,1.419,.213],soot);
  return p;
}

export function workScreen(){
  const p=new PaintedParts();
  for(const x of [-1.16,1.16]){
    p.bevel([.39,.25,.84],[x,-.57,0],steel,.025);
    p.box([.14,1.21,.17],[x,-.04,0],soot);
    p.cylinder(.115,.16,[x,.61,0],brass);
  }
  p.bevel([2.7,.95,.22],[0,.03,0],steel,.05);
  for(const sign of [-1,1]){
    p.box([2.6,.09,.025],[0,.39,.13*sign],milk);
    for(let j=-4;j<=4;j++)p.box([.18,.6,.04],[.268*j,-.045,.135*sign],j%2?brass:soot,.38);
  }
  const mesh=p.mesh(cargoPaint());mesh.name='施工围挡 · 北侧绕行';return mesh;
}

export class EscortView {
  readonly root=new T.Group();
  private squad?:SquadView;
  private readonly car=new T.Group();
  private readonly direct=new T.Group();
  private readonly curved=new T.Group();
  private readonly leash=new T.Mesh(new T.RingGeometry(.989,1,96).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({color:0x8affda,transparent:true,opacity:.55,depthWrite:false,toneMapped:false}));
  private readonly wheels;
  private readonly axle=new T.Matrix4();
  private readonly spill=lamplight();
  private readonly post=new T.Group();
  private readonly guard=new T.Group();
  private readonly signal=new T.Mesh(new T.CylinderGeometry(.139,.139,.03,10).rotateX(Math.PI/2),lens(0x8affda));
  private readonly vine=new VineCord();
  private readonly lamps=lampXs.map((x,i)=>{
    const lamp=new T.Mesh(new T.CylinderGeometry(.117,.134,.317,10),lens(0xffe888));
    lamp.name='车灯 '+(i+1);
    lamp.position.set(x,1.6,-.16);
    return lamp;
  });
  private readonly from=new T.Vector3().copy(guardPoint);

  constructor(scene:T.Scene) {
    const paint=cargoPaint();
    this.root.name='暖窗 · 末班车';
    this.car.name='三灯手推车';
    this.wheels=wheelSet(paint);
    this.car.add(trolley().mesh(paint),this.wheels,this.spill,...this.lamps);
    this.post.name='旧城 · 候车牌 07';
    // Offset from the indicated interaction spot so the sign stays beside
    // the operator instead of covering the head at zero marker distance.
    this.post.position.set(escortPost.x-1.18,0,escortPost.z-1.07);
    this.post.rotation.y=.62;
    const beacon=new T.Mesh(new T.BoxGeometry(1.21,.078,.26),lens(0xffe497));
    beacon.position.y=2.63;
    this.post.add(timetableBoard().mesh(paint),beacon);
    this.guard.rotation.y=-1.18;
    this.guard.name='桥洞 · 牵制岗';
    this.guard.position.copy(guardPoint).setY(0);
    this.signal.position.set(0,guardPoint.y,.45);
    this.guard.add(snare().mesh(paint),this.signal);
    // Brass sleepers at both stops and chevrons stamped along the safe lane.
    const marks=new PaintedParts();
    for(const x of [street.from,street.to]){
      for(const side of [-1,1])marks.box([2.6,.018,.1],[x,.043,street.z+side*.96],brass);
    }
    marks.box([.14,.024,2.01],[street.to-.87,.05,street.z],milk);
    const straight=new PaintedParts(),curve=new PaintedParts();
    for(let x=street.from+1.7;x<street.to-1;x+=2){
      for(const side of [-1,1]){
        const progress=(x-street.from)/(street.to-street.from);
        straight.add(new T.BoxGeometry(.105,.023,.46).rotateY(-.6*side),[x,.05,street.z+.18*side],milk);
        curve.add(new T.BoxGeometry(.127,.025,.54).rotateY(-.6*side+bendAngle(progress)),
          [x,.06,detour(progress)+.21*side],brass);
      }
    }
    this.direct.add(straight.mesh(paint));this.curved.add(curve.mesh(paint));
    this.root.add(this.direct,this.curved,this.leash);
    this.root.add(this.car,this.guard,this.post,this.vine,marks.mesh(paint));
    scene.add(this.root);
  }

  draw(cart:T.Vector3, run:EscortStatus|undefined, parked:boolean, lamps:number, captive?:T.Vector3, crew?:Handover, next=false) {
    if(crew&&run){
      if(!this.squad){this.squad=new SquadView();this.root.add(this.squad.root);}
      this.squad.draw(crew,cart,run.elapsed);
    }else if(this.squad)this.squad.root.visible=false;
    this.root.visible=true;
    this.curved.visible=run?.pace==='bend';
    this.direct.visible=!this.curved.visible;
    this.car.rotation.y=this.curved.visible?bendAngle(run!.progress):0;
    this.leash.visible=!!run&&!crew;
    if(run&&!crew){
      this.leash.position.copy(cart).setY(.062);
      this.leash.scale.setScalar(routes[run.pace].radius);
      this.leash.material.color.setHex(run.waiting?0xff7942:0x8affda);
    }
    if(this.car.position.x!==cart.x||this.car.position.z!==cart.z) {
      this.car.position.copy(cart);
      this.axle.makeRotationZ((street.from-cart.x)/.305);
      for(let i=0;i<4;i++)this.wheels.setMatrixAt(i,this.axle.setPosition(i%2 ? .55 : -.55,.31,i<2 ? .47 : -.47));
      this.wheels.instanceMatrix.needsUpdate=true;
    }
    this.spill.material.uniforms.power.value=lamps/3;
    this.post.visible=(!parked||next) && !run;
    this.guard.visible=!!run?.guard;
    this.signal.material.color.setHex(run?.guardRemaining ? 0x407769 : 0x8affda);
    if(run && captive)this.vine.follow(this.from,captive,.27,run.elapsed);
    else this.vine.visible=false;
    this.lamps.forEach((light,i)=>{
      light.material.color.setHex(i>=lamps ? 0x444c50 :
        run?.striking && Math.cos(run.elapsed*16)>0 ? 0xff7942 : 0xffe888);
    });
  }
}
