import { SurfacePaint as Paint } from '../visuals/Weathering';
import { CanyonBatch,rot,type P } from './CanyonBatch';
import { canal,deck } from './CourtPlan';

const ink=0x14232c, zinc=0x748182,steel=0x364855,oxide=0x87563d, ochre=0xe3b857;
const metal=Paint.Steel;

export function courtGantry(detail:CanyonBatch) {
  const {outer:x,y,rear:z,edge,inner}=deck;
  const panel=(u:number,v:number,l:number,w:number,color:number,level=.009)=>
    detail.box([x+u,y+level,z+v],[l,.014,w],color,rot(),metal);
  // Removable cover plates with alternating lips, four tie downs and a
  // drain grating. Keep the centre of the walkway clear all the way back.
  for(let i=0;i<4;i++) {
    const u=.65+1.23*i;
    panel(u,1.44,1.217,2.8,ink);
    panel(u,1.44,1.17,2.73,[0x42505b,0x3a4a53,0x475862,0x48515a][i],.019);
    for(const du of [-.47,.47])for(const v of [.2,2.68]) {
      detail.tire([x+u+du,y+.031,z+v],[.067,.022,.067],i===1?oxide:zinc,rot());
    }
    panel(u,.285,.72,.038,i%2 ? 0xb68950:ochre,.028);
  }
  panel(3.72,1.42,1.98,1.07,ink,.032);
  for(let k=0;k<22;k++)panel(2.78+k*.09,1.42,.024,1.03,zinc,.049);
  for(const v of [.94,1.42,1.9])panel(3.72,v,1.97,.03,steel,.056);
  for(const v of [z+.08,edge-.08]) {
    detail.box([x+2.5,y-.19,v],[5.04,.17,.21],ink,rot(),metal);
    detail.box([x+2.5,y-.113,v],[5.06,.044,.24],zinc,rot(),metal);
  }
  // A wrecked rail on the far side of the seat. The short pennant
  // is caught on a stump. Leave a clear silhouette around the operator.
  const pole=x+3.21;
  for(const [u,h] of [[pole,.78],[inner,.92],[x+.05,.14]]) {
    detail.box([u,y+.045,edge-.1],[.25,.09,.19],ink,rot(),metal);
    detail.rod([u,y,edge-.1],[u+.05,y+h,edge-.1],.064,zinc);
    detail.box([u+.04,y+h-.075,edge-.1],[.093,.08,.09],oxide,rot(),metal);
  }
  for(const h of [.39,.76])detail.rod([pole+.05,y+h,edge-.1],[inner+.2,y+h+.13,edge-.1],.045,steel);
  const rag=(t:number,f:number):P=>[pole+.04-1.08*t,y+.82+.08*Math.sin(t*5)-t*.18-f*.17*(1-t*.41),edge-.12+.23*t+.05*Math.sin(10*t+f)];
  for(let i=0;i<7;i++){
    const t=i/7,s=(i+1)/7;
    detail.flake(rag(t,0),rag(s,0),rag(s,1),i%3?0xc84e34:0x932d20,Paint.Enamel);
    detail.flake(rag(s,1),rag(t,1),rag(t,0),0xa23628,Paint.Enamel);
  }
  for(let k=0;k<3;k++){
    const wire=(t:number):P=>[x+.18+4.95*t,y-.26-(4.8-1.18*k)*t*(1-t),z+.04-.32*Math.sin(t*3+k*.5)];
    for(let j=0;j<13;j++)detail.rod(wire(j/13),wire((j+1)/13),k===0?.043:.024,k===2?oxide:ink);
  }
  for(let i=0;i<2;i++) {
    const wire=(t:number):P=>[x+.2+i*.35-.57*Math.sin(2.2*t),y-.12-t*(2.1-i*.9),z+.09-.23*Math.sin(t*5)];
    for(let j=0;j<9;j++)detail.rod(wire(j/9),wire((j+1)/9),i===0?.032:.017,ink);
  }
  // Sleeved outlet and lifting bands around the supply column.
  const {spout,inlet,lip,end}=canal;
  detail.tire([canal.x,spout+.04,inlet],[1.24,.18,1.24],zinc,rot());
  detail.tire([canal.x,spout-.039,inlet],[.93,.07,.93],ink,rot());
  for(let i=0;i<4;i++){
    detail.box([119.22,50.02+i*2.43,inlet],[1.27,.15,1.27],i===2?oxide:zinc,rot(),metal);
    detail.box([119.22,50.18+i*2.43,inlet],[1.21,.045,1.21],ink,rot(),metal);
  }
  detail.tire([119.72,53.61,inlet-.6],[.13,.13,7.91],oxide,rot(Math.PI/2));
  for(const side of [-1,1]){
    const u=canal.x+side*(canal.width/2+.09);
    for(let i=0;i<10;i++){
      const v=lip+(end-lip)*i/10+.12;
      detail.box([u,canal.floor+.184,v],[.21,.017,.072],ink,rot(),metal);
      detail.box([u,canal.floor+.191,v+.061],[.185,.019,.036],zinc,rot(),metal);
    }
  }
}
