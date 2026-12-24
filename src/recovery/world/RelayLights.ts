import * as T from 'three';
import { PaintedBatch } from './PaintedBatch';
import { connected, nearBox, relayBox } from '../sim/expedition';
import { minePowered } from '../sim/mineCircuit';
import type { RecoverySnapshot, Vec3Like } from '../sim/types';

// A twin contact indicator mirrors the real switch at H and the shore latch.
// All towers share a single batch. No new local lights or shadow passes.
export class RelayLights {
  readonly group=new T.Group();
  private bulbs: T.Mesh[];
  private dial:T.Mesh;
  private prompt=document.createElement('div');
  constructor(scene:T.Scene,app:HTMLElement){
    const {x,y,z}=relayBox;
    const b=new PaintedBatch(), metal=0x26424b, white=0xc6d3c6, orange=0xe09334;
    const lens=new PaintedBatch();
    for(const d of [-1,1]){
      b.add('box',metal,x+d*.47,y,z,.14,1.4,.18);
      b.add('box',white,x+d*.47,y+.58,z,.15,.09,.2);
    }
    b.add('box',metal,x,y+1.13,z,1.45,1.12,.53);
    b.add('box',white,x,y+1.72,z,1.55,.11,.7);
    for(const d of [-1,1]){
      b.add('box',orange,x,y+.72,z+d*.28,1.45,.14,.035);
      for(let i=-2;i<3;i++)b.add('box',metal,x+i*.25,y+.72,z+d*.31,.09,.14,.02,0,0,-.4);
    }
    b.add('box',metal,x-.49,y+2.64,z,.085,1.84,.1);
    for(let i=0;i<3;i++)b.add('box',white,x-.49,y+2.68+i*.3,z,.97-i*.22,.055,.06);
    for(const [tx,tz] of [[x,z],[-32,-18],[-26,-18],[-20,-18],[-14,-18]]){
      if(tx!==x)b.add('round',metal,tx,y,tz,.105,1.39,.105);
      const h=tx===x?2.02:.85;
      b.add('round',orange,tx,y+h-.18,tz,.32,.09,.32);
      b.add('round',metal,tx,y+h+.18,tz,.32,.09,.32);
      lens.add('round',0xffe9af,tx,y+h,tz,.233,.32,.233);
    }
    const mesh=new T.Mesh(b.bake(),new T.MeshStandardMaterial({vertexColors:true}));
    mesh.receiveShadow=true;
    this.group.add(mesh);
    this.bulbs=[0,1].map(i=>{
      const m=new T.Mesh(new T.BoxGeometry(.49,.28,.57),new T.MeshBasicMaterial());
      m.position.set(x+(i-.5)*.64,y+1.29,z);
      this.group.add(m);return m;
    });
    this.dial=new T.Mesh(lens.bake(),new T.MeshBasicMaterial({vertexColors:true}));
    this.group.add(this.dial);
    this.group.name='04-B · 冰岸回电';
    scene.add(this.group);
    this.prompt.className='wa-outing';
    this.prompt.hidden=true;
    app.querySelector('#wa-hud')!.append(this.prompt);
  }
  update(s:RecoverySnapshot,p:Vec3Like,trial:boolean,available:boolean){
    const on=connected(s);
    this.group.visible=!trial && Math.hypot(p.x-relayBox.x,p.z-relayBox.z)<78;
    this.dial.visible=on;
    (this.bulbs[0].material as T.MeshBasicMaterial).color.set(minePowered(s)?0x80ffe2:0x684634);
    (this.bulbs[1].material as T.MeshBasicMaterial).color.set(s.expedition?.shore?0x80ffe2:0x684634);
    const here=!trial&&available&&nearBox(p);
    this.prompt.hidden=!here;
    if(here){
      const label=on?'北岸航灯已点亮　·　04 井供电中':s.expedition?.shore?
        '岸端已闭合　·　J 追踪 04 井复位':'F　合上转接箱　/　'+(minePowered(s)?'井下已通电':'还需复位 04 井');
      if(this.prompt.textContent!==label)this.prompt.textContent=label;
    }
    return here&&!s.expedition?.shore;
  }
}
