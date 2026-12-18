import {CanyonBatch,rot,type P} from './CanyonBatch';
import {canal} from './CourtPlan';
import {SurfacePaint as Paint} from '../visuals/Weathering';

// The shortest growth hugs the footpath to the left of the inlet. Taller
// tufts collect at the parapet and in the wind shadow of the fan room.
export function courtGarden(batch:CanyonBatch){
  let seed=781;
  const random=()=>(seed=seed*16807%2147483647)/2147483647;
  const pick=(colors:number[])=>colors[Math.floor(random()*colors.length)];
  const shade=[0x485932,0x777e3c,0x718141,0x4a6839];
  const light=[0xc1bd62,0x9dac50,0x879c44,0xb8bd72,0xe0ca72];
  const {floor:y}=canal;
  function tuft(x:number,z:number,r:number,h:number,lit:boolean) {
    const tone=lit?light:shade;
    for(let j=0;j<11;j++) {
      const a=j*2.4+random()*.57, l=r*random(), u=Math.cos(a),v=Math.sin(a);
      const X=x+l*u,Z=z+l*v;
      const height=h*(.48+.58*random())*(1-l*.33/r);
      const w=.033+.085*r;
      const base:P=[X-w*v,y,Z+w*u], heel:P=[X+w*v,y,Z-w*u];
      const tip:P=[X+height*(.31+.73*u),y+height,Z+height*.54*v];
      batch.flake(base,heel,tip,pick(tone));
      if(j===1 && random()>.60) {
        const [a,b,c]=tip;
        batch.flake([a-.041,b,c],[a,b+.06,c-.039],[a+.055,b+.015,c+.047],random()<.31?0xff9947:0xffedb1);
      }
    }
  }
  function bush(x:number,z:number,r:number) {
    for(let k=0;k<5;k++){
      const a=k*2.4,R=r*(.31+.24*random());
      const u=x+Math.cos(a)*r*.51,v=z+Math.sin(a)*r*.51;
      const lift=r*(.42+random()*.54);
      batch.rod([x,y,z],[u,y+lift,v],r*.046,0x42382b);
      batch.stone([u,y+lift,v],[R*1.6,R*1.1,R*1.6],pick(shade),rot(.2,a,.3),Paint.Growth);
      for(let i=0;i<28;i++){
        const t=i*2.4,l=R*Math.sqrt(random()),dx=Math.cos(t),dz=Math.sin(t);
        const X=u+l*dx,Z=v+l*dz,H=y+lift+R*(.77-.64*l/R+random()*.29),s=.34*R;
        batch.flake([X-s*dz,H,Z+s*dx],[X+s*dz,H,Z-s*dx],
          [X+s*1.7*dx,H+s*(random()-.1),Z+s*1.7*dz],pick(i%3===0?light:shade));
      }
    }
  }
  for(let i=0;i<1040;i++){
    const x=113.89+random()*11.6,z=31.05+random()*12.23;
    if(Math.abs(x-canal.x)<1.11 || (x>117.95 && x<123.37 && z>34 && z<41.06))continue;
    const edge=x<115.43||x>124.4||z<31.84||z>41.5;
    const trail=Math.abs(x-120.58+.34*Math.sin(z*1.9))<.77 && z<34.3;
    const cover=.4*Math.sin(3*x+z)+.2*Math.cos(5*z-x)+.4*random();
    if(!edge && cover<(trail?.73:.06))continue;
    tuft(x,z,.11+.19*random(),.07+(edge?.38:.19)*random(),cover>.32);
  }
  for(const [x,z,r] of [[125,32,.59],[123.86,33.78,.8],[125,37,1.19],[118.36,32.86,.48],
    [114.7,33,.45],[114.48,37.1,.62],[115,41.8,.77],[122.8,42,.97],[120,42.46,.66]]){
    bush(x,z,r);
  }
  for(const [x,z,w,d] of [[124.4,30.14,2.57,4.3],[121.75,30.31,1.38,2.16],
    [118.6,30.17,1.35,3.4],[114.46,30.07,1.51,1.2]]){
    batch.box([x,y-.13,30.59],[w+.1,.28,1.06],0x687162);
    batch.ivy.ledge(x,y+.02,z,w,d,-1);
    for(let k=0;k<14;k++){
      batch.stone([x+w*(random()-.5),y,z+.07+random()*.68],[.54,.25,.74],pick(shade),rot(0,random(),.15),Paint.Growth);
    }
  }
  batch.ivy.grow((u,t)=>[113.55,y-6.4*t,34+u*4]);
  batch.ivy.grow((u,t)=>[125.84,y-3.1*t,36-u*2]);
}
