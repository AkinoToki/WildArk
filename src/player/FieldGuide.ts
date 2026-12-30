import {archive} from '../core/Playtest';
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { meadowHeight } from '../physics/MeadowReactions';
import type { HighlandTrials } from '../sandbox/HighlandTrials';
import { AdminRig } from '../visuals/AdminRig';
import { AstraOperator } from '../visuals/AstraOperator';
import type { OperatorLights } from '../visuals/OperatorLighting';
import type { PlayerController } from './PlayerController';
import './guide.css';

type Route = Pick<HighlandTrials,'lake'|'rift'|'tower'>;
export function briefing(route:Route,east:boolean,astra:boolean) {
  if (east) return '旧城停电的那晚，有人把信藏进了四只黄匣。按 J 打开路线图，我们沿街去找。';
  if (!route.lake) return '听见湖面下的回声了吗？那是泵塔还在等船。去 Z-02，让三处机关重新运转，栈桥就能升起来。';
  if (!route.rift) return '回车能听到旧城广播。想继续探索，就去 Z-01 的岩墙。试试把巨石定影，连续敲击，再让它撞开裂缝。';
  if (!route.tower) return '还差风车那一盏。去 Z-04，用藤蔓卡住叶轮，等它停稳，再登上哨塔。';
  return astra ? '三盏灯都亮了。今晚就去东边的树屋吧，那里能看见整座城。' : '三盏灯连成了一条航线。但 Z-05 还传来一段陌生的信号……去祭坛见见 Astra 吧。';
}

const key='wildark.guide.v1';
export function guideRecruited() {
  try { return archive().getItem(key)==='1'; } catch { return false; }
}
export class FieldGuide {
  readonly operator: AstraOperator;
  readonly npc: AdminRig;
  recruited=false;
  private readonly card=document.createElement('aside');
  private page=0;
  private time=0;
  private readonly neck;
  private readonly base;
  private readonly east:boolean;

  constructor(app:HTMLElement,scene:THREE.Scene,asset:GLTF,player:PlayerController,lights:OperatorLights,start:string) {
    this.recruited=guideRecruited();
    this.east=start==='east';
    const copy=clone(asset.scene);
    this.npc=new AdminRig(copy,lights);
    this.operator=new AstraOperator(player,asset,lights,new AdminRig(asset.scene,lights));
    const bones=this.npc.skin.skeleton;
    this.neck=bones.getBoneByName('mixamorigNeck')!;
    this.base=this.neck.quaternion.clone();
    // Fold the arms in bind space before turning to the visitor.
    for (const sign of [-1,1]) {
      const arm=bones.getBoneByName(sign===1?'mixamorigLeftArm':'mixamorigRightArm')!;
      const parent=arm.parent!.getWorldQuaternion(new THREE.Quaternion());
      const turn=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),-sign*.39);
      arm.quaternion.premultiply(parent.clone().invert().multiply(turn).multiply(parent));
    }
    const [x,z]=this.east?[63,31]:start==='lake'?[-24.4,14.4]:[1.85,19.65];
    this.npc.root.position.set(x,meadowHeight(x,z),z);
    scene.add(this.npc.root);
    this.card.className='wa-guide';
    this.card.hidden=true;
    this.card.setAttribute('aria-live','polite');
    this.card.innerHTML='<b>管理员　/　FIELD GUIDE</b><p></p><span></span>';
    app.append(this.card);
  }

  hide() { this.card.hidden=true;this.page=0; }
  frame(dt:number,sun:THREE.Color,feet:THREE.Vector3,enabled:boolean,active:boolean,press:boolean,route:Route,astra:boolean) {
    const root=this.npc.root;
    const distance=root.position.distanceTo(feet);
    root.visible=!active && distance<85;
    if (root.visible) {
      this.time+=dt;
      this.npc.update(dt,'Idle',0,sun);
      this.neck.quaternion.copy(this.base);
      this.neck.rotateX(.032*Math.sin(this.time*2.1));
      if (distance<8) root.rotation.y=Math.atan2(feet.x-root.position.x,feet.z-root.position.z);
    }
    const near=enabled && !active && distance<3.65;
    this.card.hidden=!near;
    if (!near) { this.page=0;return false; }
    if (press && ++this.page===3) {
      this.recruited=true;
      try { archive().setItem(key,'1'); } catch { /* session only */ }
      this.page=0;
    }
    const message=this.page===1 ? (this.recruited?'':'终于接通了。')+briefing(route,this.east,astra) : this.page===2 ?
      '电台留给你。只要按 U，我就能接替你。再按一次，就换你带路。' :
      this.recruited ? '随时可以出发。' : '终于接通了……你也在找回家的路吗？';
    const action=this.page===1?'F　继续':this.page===2?'F　确认同行':this.recruited?'U　切换管理员　·　F　询问路线':'F　交谈';
    this.card.classList.toggle('compact',this.page===0);
    const line=this.card.querySelector('p')!, hint=this.card.querySelector('span')!;
    if(line.textContent!==message) line.textContent=message;
    if(hint.textContent!==action) hint.textContent=action;
    return press;
  }
}
