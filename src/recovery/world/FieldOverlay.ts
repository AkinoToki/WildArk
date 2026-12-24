import * as T from 'three';
import { PaintedBatch } from './PaintedBatch';
import { fieldSites, layers, names, nearSites, tint, tracePlan, type Site } from './FieldService';
import { studioFloor, upperFloor } from '../sim/studioStairs';
import type { HomesteadState } from '../sim/homestead';
import type { StudioHouse } from '../sim/studio';
import type { Vec3Like } from '../sim/types';
import { meter } from '../sim/homePower';
import { isolated } from '../sim/pipeGuard';

type Plan = ReturnType<typeof tracePlan>;
const rim = new T.TorusGeometry(0.5,0.064,5,24);
const amber = 0xffbb50, red = 0xff543d;
function drawLines(plan:Plan, visible:Site[], survey:boolean, muted:boolean) {
  const b = new PaintedBatch(), color = tint[plan.layer];
  if(survey) {
    for (const [a,c] of plan.edges) {
      const on = !muted && a.linked && c.linked;
      const x = (a.p.x+c.p.x)/2, z = (a.p.z+c.p.z)/2, turn = a.p.z===c.p.z ? 0 : Math.PI/2;
      b.add('box',0x102a34,x,.044,z,.51,.03,.116,turn);
      if(on) b.add('box',color,x,.068,z,.5,.022,.056,turn);
      else for(const i of [-1,1]) b.add('box',amber,x+i*(a.p.x-c.p.x)*.22,.068,z+i*(a.p.z-c.p.z)*.22,.14,.022,.045,turn);
    }
    for(const {p,linked,part} of plan.nodes) {
      const size = part==='pipe'||part==='wire' ? .094 : .175;
      b.add('hex',linked && !muted ? color : amber,p.x,.08,p.z,size,.048,size);
      if(part==='stack'||part==='panel') {
        b.add('round',0x344753,p.x,.27,p.z,.14,.4,.14);
        for(const y of [.15,.38,.47]) b.add('round',linked && !muted ? color : amber,p.x,y,p.z,.166,.034,.166);
      }
    }
  }
  for (const t of visible) {
    const {x,z,height:y}=t;
    const c = t.fault?red:t.closed?amber:color;
    b.add('round',0x243740,x,y/2,z,.076,y,.076);
    b.add('hex',0xd4aa6f,x,y-.088,z,.154,.08,.154);
    b.add(rim,c,x,y,z,.34,.34,.34,0,Math.PI/2);
    b.add('box',c,x,y,z,.32,.04,.048,t.closed?Math.PI/2:0);
    b.add('hex',0xfff6db,x,y+.03,z,.084,.042,.084);
    if(t.fault) {
      b.add(rim,t.fault===1&&!t.spray?amber:red,x,.085,z,.57,.57,.57,0,Math.PI/2);
      b.add('box',red,x,y+.39,z,.075,.26,.075);
      b.add('bud',0xffeabb,x,y+.175,z,.10,.10,.10);
    }
  }
  return b.bake();
}

// One mesh per active floor plus one selection ring and a shared spray buffer.
// No physics bodies, per-house update loop, save fields or material per fitting.
export class FieldOverlay {
  readonly root = new T.Group();
  private plan?: Plan;
  private key='';
  private focus='';
  private layer=0;
  private armedUntil=0;
  private clock=0;
  private drawing=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({
    vertexColors:true,transparent:true,opacity:.92,depthWrite:false,toneMapped:false
  }));
  private cursor=new T.Mesh(rim,new T.MeshBasicMaterial({color:0xfff8c2,transparent:true,depthWrite:false,depthTest:false,toneMapped:false}));
  private drops=new T.InstancedMesh(new T.OctahedronGeometry(.5),new T.MeshBasicMaterial({color:0x91faff,toneMapped:false}),144);
  private matrix=new T.Matrix4();
  active=false;
  constructor(scene:T.Scene) {
    this.root.name='住宅 · 现场检修';
    this.cursor.rotation.x=-Math.PI/2;
    this.cursor.renderOrder=131;
    this.drawing.renderOrder=130;
    this.drops.frustumCulled=false;
    this.root.visible=false;
    this.root.add(this.drawing,this.cursor,this.drops);
    scene.add(this.root);
  }
  hide() {
    this.root.visible=false;
    this.plan=undefined;
    this.active=false;
    this.focus='';
    this.layer=0;
    this.armedUntil=0;
  }
  update(h:HomesteadState,s:StudioHouse,l:number,p:Vec3Like,dt:number,toggle:boolean,step:number,cycle:number) {
    if (this.plan && this.plan.home!==s) this.hide();
    if (toggle) {
      this.active=!this.active;
      this.focus='';
      this.layer=0;
      this.armedUntil=0;
    }
    const r=s.rain;
    if(!this.active && !r?.guard?.fault && !Object.values(r?.service?.sites??{}).some(q=>q.fault)) {
      this.hide();
      return;
    }
    if(this.active && cycle) {
      this.layer=(this.layer+cycle+layers.length)%layers.length;
      this.focus='';
    }
    const layer=layers[this.layer], plan=tracePlan(s,l,layer);
    const sites=fieldSites(h,plan);
    const alarms = layer==='cold'?sites:fieldSites(h,tracePlan(s,l,'cold'));
    const visible=this.active
      ? layer==='cold'?sites:[...sites,...alarms.filter(t=>t.fault && !t.id.startsWith('item'))]
      : sites.filter(t=>t.fault);
    const muted=layer==='power'?!!r?.plant?.trip || r?.board?.main===false:layer!=='drain' && isolated(s);
    const key=[this.active,muted,...visible.map(t=>[t.id,t.x,t.z,t.closed,t.fault,t.spray].join(':'))].join('/');
    if(this.plan!==plan || key!==this.key) {
      this.drawing.geometry.dispose();
      this.drawing.geometry=drawLines(plan,visible,this.active,muted);
      this.drawing.material.depthTest=!this.active;
      this.drawing.visible=this.drawing.geometry.attributes.position.count>0;
      this.key=key;
      this.plan=plan;
    }
    const floor=l?upperFloor:studioFloor;
    this.root.visible=true;
    this.root.position.set(s.at.x,s.at.y+floor,s.at.z);
    this.root.rotation.y=s.at.turn*Math.PI/2;
    this.clock+=dt;
    let n=0;
    for(const t of alarms) if(t.spray) {
      for(let i=0;i<18 && n<144;i++) {
        const u=(this.clock*2.8+i/18)%1, a=i*2.4;
        this.matrix.makeScale(.032,.088,.032).setPosition(t.x+Math.cos(a)*u*.38,
          .04+t.height*(1-u*u)+.09*Math.sin(u*Math.PI),t.z+Math.sin(a)*u*.38);
        this.drops.setMatrixAt(n++,this.matrix);
      }
    }
    this.drops.visible=!!n;
    this.drops.count=n;
    if(n) this.drops.instanceMatrix.needsUpdate=true;
    const options=this.active && Math.abs(p.y-floor)<.24 ? nearSites(plan,sites,p):[];
    const start=Math.max(0,options.findIndex(o=>o.id===this.focus));
    const index=options.length?(start+step+options.length)%options.length:0;
    const selected=options[index];
    if (selected?.id!==this.focus || cycle || step) this.armedUntil=0;
    this.focus=selected?.id??'';
    if (selected?.action.confirm) {
      if (this.clock<this.armedUntil) {
        const run=selected.action.run;
        selected.action={title:'确认试漏 · 需重新检修',run:()=>{this.armedUntil=0;return run();}};
      } else selected.action={title:selected.action.title,run:()=>{
        this.armedUntil=this.clock+4;
        return '';
      }};
    }
    this.cursor.visible=!!selected;
    if(selected) {
      const t=selected.site;
      this.cursor.position.set(t.x,t.height+.045,t.z);
      this.cursor.scale.setScalar(.48+.035*Math.sin(5*this.clock));
    }
    if(!this.active) return;
    const count=muted?0:plan.nodes.filter(n=>n.linked).length;
    const info=plan.manual?'连通 '+count+'/'+plan.nodes.length:'自动连接 · 仅显示端点';
    const load=layer==='power'?' · '+(meter(s)?.draw??0)+' W':'';
    const label=(l+1)+'F　'+names[layer]+'　'+info+load;
    const hint=selected?selected.site.name+' · '+selected.site.detail+(options.length>1?'　← → '+(index+1)+'/'+options.length:''):
      sites.length?'靠近标记操作':'本层无可操作接口';
    const fault=alarms.find(t=>t.fault && !t.id.startsWith('item'));
    const other=Object.entries(r?.service?.sites??{}).find(([,q])=>q.fault);
    const status=fault?fault.name+' · '+Math.hypot(fault.x-p.x,fault.z-p.z).toFixed(1)+' m':
      other?(Number(other[0][0])+1)+'F 支路故障':r?.guard?.fault?'1F 主管故障':muted?'上游隔离':'无管网告警';
    return {selected,label,hint,color:tint[layer],layer,status};
  }
}
