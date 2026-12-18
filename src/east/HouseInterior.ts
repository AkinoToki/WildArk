import * as THREE from 'three';
import type { HouseTools } from './TreeHouse';
import { ROOF, STOREY } from './HousePlan';
import { PaintedParts } from '../visuals/CargoCase';

const brass=0xab8755, ink=0x2a3738, pine=0x45675d, paper=0xead6ae;
const books=[0xc18f66,0x818c73,0xa14e28,0x364c4d,0xe9d8b3,0x8d6042,0x737f92,0x456258];

// A single atlas keeps each level legible from the landings and from the street.
function wayfinding(shell:THREE.Group){
  if(typeof document==='undefined') return;
  const canvas=document.createElement('canvas');
  canvas.width=1024; canvas.height=512;
  const ctx=canvas.getContext('2d');
  if(!ctx) return;
  ctx.fillStyle='#173434'; ctx.fillRect(0,0,1024,512);
  const vertices:number[]=[],uv:number[]=[];
  const sign=(row:number,x:number,y:number,z:number,width:number,reverse=false,side=false)=>{
    const u=width*(reverse?-1:1)/2;
    const half=width/16;
    for(const index of [0,1,2,2,1,3]){
      const left=index%2===0, lower=index<2;
      const dx=left?-u:u, dy=lower?-half:half;
      vertices.push(x+(side?0:dx),y+dy,z+(side?-dx:0));
      uv.push(left?0:1,1-(row+(lower?1:0))*.25);
    }
  };
  ['TREE HOUSE   /   06','01   ›   ARCHIVES','02   ›   WORKSHOP','03   ›   ROOF GARDEN'].forEach((s,row)=>{
    const y=128*row;
    ctx.fillStyle='#ffcb69';
    ctx.fillRect(10,y+10,12,108);
    ctx.beginPath();ctx.moveTo(106,y+16);ctx.lineTo(155,y+91);ctx.lineTo(57,y+91);ctx.closePath();ctx.fill();
    ctx.fillRect(98,y+83,16,32);
    ctx.fillStyle='#fff0bf';ctx.font='bold 76px sans-serif';
    ctx.fillText(s,190,y+91,800);
    if(row===0){
      sign(0,76,4.165,15.36,4.9);
      sign(0,61.73,3.99,5,6.3,true,true);
    }else{
      sign(row,row===2?68.9:68.1,(row-1)*STOREY+1.52,row===2?-1.04:10.04,2.15,row===2);
    }
  });
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  // Put each sign on the newel to keep the orbit camera clear on the ascent.
  const tag=new THREE.Mesh(g,new THREE.MeshBasicMaterial({map,side:THREE.DoubleSide}));
  tag.name='Tree House · directory'; shell.add(tag);
}

// Align the circular desk props with the steam and the pools of light.
export const tea = {x:79.88, y:1.222, z:7.902};
export const desks: [number,number,number,boolean][] = [
  [80,0,7.5,false], [85,0,.72,true], [80.24,STOREY,2.68,true],
  [79.96,2*STOREY,8.55,false], [85.71,2*STOREY,8.55,false], [81.78,2*STOREY,1.64,true],
];

function keepsakes({box,shell}:HouseTools){
  // One enamel cup, its ring handle, and the last three seed packets. The
  // recorder occupies the other half of the counter and stays within reach.
  const parts=new PaintedParts();
  const {x,z}=tea;
  parts.cylinder(.175,.021,[x,1.011,z],ink);
  parts.cylinder(.157,.014,[x,1.028,z],paper);
  parts.add(new THREE.CylinderGeometry(.116,.091,.184,16),[x,1.127,z],0xfce6c2);
  parts.add(new THREE.CylinderGeometry(.119,.119,.018,16),[x,1.213,z],pine);
  parts.add(new THREE.CylinderGeometry(.103,.103,.004,16),[x,tea.y,z],0x9a502b);
  parts.add(new THREE.TorusGeometry(.058,.014,6,14),[x+.12,1.132,z],paper);
  for(const [u,v,h] of [[79.33,7.48,1],[80.1,7.24,1],[79.37,7.97,1],[80.57,2.81,5.518]]){
    parts.box([.409,.023,.409],[u,h+.012,v],0xbc7337);
    parts.box([.376,.009,.29],[u,h+.026,v],paper);
    parts.box([.274,.006,.022],[u,h+.032,v+.109],ink);
    for(let i=0;i<6;i++) {
      const t=i*Math.PI/3;
      parts.cylinder(.041,.009,[u+.053*Math.sin(t),h+.035,v-.029+.053*Math.cos(t)],0xffbc29);
    }
    parts.cylinder(.038,.01,[u,h+.041,v-.029],0x954629);
  }
  // Shallow propagation trays sit inside the rear mullions. Keep every tray
  // within the glass wall clearance, away from the walking line at z=-2.6.
  for(let i=0;i<3;i++) {
    const y=STOREY*i;
    for(const x of [68,72]){
      for(const side of [-1,1]) box(x+side*1.46,y+1.48,-4.69,.056,2.96,.055,pine);
      for(let row=0;row<2;row++){
        const base=y+.68+row*1.19;
        box(x,base,-4.71,3.17,.08,.405,0x95603d);
        box(x,base+1.075,-4.71,2.92,.062,.16,ink);
        box(x,base+1.033,-4.71,2.81,.026,.11,0xffe5ad,'light');
        for(let j=0;j<6;j++){
          const at=x-1.18+j*.468;
          const angle=(j*7+row*11+i*3+x)*1.37;
          const h=.315+.122*Math.sin(angle);
          box(at,base+.163,-4.71,.32,.245,.297,(j+row)%3===1?0xce905f:0xe1cfa7);
          box(at,base+.278,-4.71,.342,.041,.32,0x896342);
          box(at,base+.161,-4.557,.168,.056,.02,paper);
          // Folded shoots lean out from the soil towards the window.
          for(const s of [-1,1]) {
            const tilt=.45+.2*Math.cos(angle+s);
            const leaf=new THREE.OctahedronGeometry().scale(.093,h*.6,.085);
            parts.add(leaf,[at+s*h*.25,base+.264+h*.4,-4.71],s===1 ? 0x97ba4d : 0x497250,-s*tilt);
          }
          if((j+row+i)%3===1){
            box(at,base+.53,-4.71,.027,.51,.026,pine);
            parts.add(new THREE.IcosahedronGeometry(.101),[at,base+.776,-4.71],0xfab931,.22);
            parts.cylinder(.043,.056,[at,base+.853,-4.71],0xcc7021);
          }
        }
      }
      box(x,y+2.963,-4.71,3.09,.081,.298,ink);
    }
  }

  const props=new THREE.Mesh(parts.merge(),new THREE.MeshLambertMaterial({vertexColors:true,emissive:0x251608}));
  props.name='Tree House · calendula & tea';
  props.receiveShadow=true;
  shell.add(props);

  // Woven entrance mat repeats the brass tree from the directory.
  box(76,.015,13.26,3.57,.012,2.01,0xb99159);
  box(76,.026,13.26,3.46,.011,1.92,0x37544f);
  for (const side of [-1,1]) for(let j=0;j<2;j++)
    box(76+side*(1.58-.081*j),.035,13.26,.031,.009,1.91,paper);
  for(let i=0;i<9;i++) box(76,.035,12.65+i*.098,.104+.125*i,.008,.1,0xd9ae68);
  box(76,.035,13.63,.173,.008,.291,0xd9ae68);
}

export function furnishHouse(tools:HouseTools){
  const {box,solid,shell}=tools;
  let seed=91;
  const roll=()=> (seed=seed*16807%2147483647)/2147483647;
  const shelf=(x:number,y:number,z:number)=>{
    box(x,y+1.45,z,3.83,2.9,.45,0x624331);
    solid(x,y+1.45,z,3.87,2.9,.7,'树庭 · 资料柜');
    for(let h=0;h<=5;h++) {
      const base=y+.11+h*.54;
      box(x,base,z+.18,3.76,.068,.48,0xffdc9e,'wood');
      if(h===5) break;
      for(let j=0;j<23;j++){
        if(roll()>.91) continue;
        const size=.22+.23*roll();
        const at=x-1.73+j*.157;
        box(at,base+.037+size*.5,z+.264,.14,size,.232,books[Math.floor(roll()*books.length)]);
        if(j%5===0) box(at,base+.15,z+.383,.111,.039,.023,paper);
      }
    }
  };
  const desk=(x:number,y:number,z:number,archive=false)=>{
    solid(x,y+.5,z,5.5,1,1.55,'树庭 · 工作台');
    box(x,y+.94,z,5.5,.12,1.55,0xffdda8,'wood');
    box(x,y+.82,z,5.05,.12,1.4,ink);
    for(const side of [-1,1]){
      const edge=x+2.34*side;
      box(edge,y+.4,z,.61,.8,1.38,0x6a5746);
      for(let j=0;j<3;j++){
        box(edge,y+.145+.26*j,z+.69,.56,.242,.04,0xad805a);
        box(edge,y+.22+.26*j,z+.718,.19,.03,.045,ink);
      }
    }
    if(!archive){
      // Keep the left half of the ground-floor counter clear for the recorder.
      for(const at of y===0?[x+1.37]:[x-1.25,x+1.25]){
        solid(at,y+1.47,z-.17,1.27,.92,.17,'树庭 · 终端');
        box(at,y+1.15,z-.17,.16,.31,.1,ink);
        box(at,y+1.027,z-.17,.57,.056,.41,ink);
        box(at,y+1.59,z-.17,1.32,.75,.1,ink);
        box(at,y+1.59,z-.11,1.249,.68,.018,0x325468,'light');
        for(let i=0;i<6;i++){
          const width=.125+roll()*.438;
          box(at-.56+width/2,y+1.83-i*.08,z-.099,width,.021,.009,i===1?0xe1b06a:0x77c9c1,'light');
        }
        box(at,y+1.023,z+.32,.97,.056,.34,ink);
        box(at,y+1.056,z+.37,.79,.016,.034,0x94aaa6);
        box(at+.65,y+1.04,z+.33,.14,.088,.19,pine);
        // A chair is tucked against its station, leaving the recorder accessible.
        box(at,y+.57,z+1.15,.81,.135,.72,pine);
        box(at,y+1.06,z+1.47,.78,.911,.13,0x394841,'paint',.14);
        box(at,y+.32,z+1.15,.12,.49,.12,ink);
        for(const sign of [-1,1]) {
          box(at,y+.132,z+1.15,.086,.083,.88,ink,'paint',0,sign*.782);
          for(const s of [-1,1]) box(at+.286*s,y+.087,z+1.15+.286*sign,.088,.107,.081,ink);
          box(at+sign*.382,y+.82,z+1.21,.053,.061,.51,ink);
          box(at+sign*.382,y+.69,z+1.21,.046,.31,.066,ink);
        }
        solid(at,y+.711,z+1.17,.79,1.42,.76,'树庭 · 转椅');
        box(at-.8,y+1.018,z-.184,.52,.022,.64,paper,'paint',0,.11);
        box(at-.8,y+1.032,z-.17,.47,.014,.58,0xc0c9b1,'paint',0,-.16);
        for(let line=0;line<4;line++) box(at-.86,y+1.041,z-.31+.06*line,.28,.006,.015,0x554c3a,'paint',0,-.16);
      }
    }else{
      box(x,y+1.01,z,2.5,.016,1.19,paper);
      for(let i=0;i<5;i++) box(x+1.93,y+1.07+i*.10,z,.54,.10,.97,books[i]);
    }
    // Freestanding brass reading lamp.
    const a=x+2.36;
    const lamp=z-.528;
    box(a,y+1.04,lamp,.44,.084,.37,ink);
    box(a,y+1.43,lamp,.052,.78,.052,brass);
    box(a-.235,y+1.8,lamp,.52,.048,.057,brass);
    box(a-.49,y+1.725,lamp,.33,.22,.33,pine);
    box(a-.49,y+1.61,lamp,.31,.038,.31,0xffda8b,'light');
  };
  function bench(x:number,y:number,z:number){
    solid(x,y+.49,z,3.9,.98,.94,'树庭 · 长椅');
    box(x,y+.42,z,3.9,.18,.94,0xbb975d,'wood');
    for(const s of [-1,1]) box(x+1.64*s,y+.18,z,.14,.36,.86,ink);
    box(x,y+.77,z-.42,3.9,.46,.1,pine);
    for(const j of [-1,0,1]) box(x+j*1.235,y+.59,z,1.182,.16,.77,0x829174);
  }
  for(let i=0;i<3;i++){
    const y=i*STOREY;
    const X=i===1?68.9:68.1, Z=i===1?-1:10;
    box(X,y+.76,Z,.09,1.52,.088,ink);
    box(X,y+1.52,Z,2.24,.327,.061,ink);
    for(const x of [75.6,84.9]) for(const z of [.75,9.25]){
      for(const dx of [-1.4,1.4]) box(x+dx,y+3.87,z,.023,.64,.023,ink);
      box(x,y+3.53,z,3.52,.087,.21,ink);
      box(x,y+3.471,z,3.33,.041,.174,0xffe5b3,'light');
    }
    // Trusses, copper cable trays and floor seams.
    for(const z of [-1,4,10]) box(81.5,y+4.057,z,16.9,.238,.32,ink);
    for(const x of [78.31,78.6]) box(x,y+3.842,5,.07,.084,20,brass);
    for(let j=0;j<8;j++) box(81.6,y+.012,-3.5+j*2.39,16.33,.011,.016,0x8a7257);
    // Fourteen-centimetre bands around the woven meeting-room rugs.
    const mid=i===1 ? 2.68 : i===2 ? 8.55 : 7.5;
    box(80.72,y+.02,mid,7.55,.022,4.76,0x695a46);
    box(80.72,y+.033,mid,7.38,.014,4.59,0xb79869);
    box(80.72,y+.042,mid,7.31,.009,4.48,0x516862);
    for(const side of [-1,1]) for(let j=0;j<3;j++)
      box(80.72,y+.05,mid+(2.06-.072*j)*side,7.28,.009,.021,paper);
    const a=81.75;
    box(a,y+1.94,-4.45,5.72,3.88,.64,0xcebc96);
    solid(a,y+1.94,-4.45,5.72,3.88,.68,'树庭 · 留言墙');
    box(a,y+2.17,-4.09,4.8,2.12,.081,brass);
    box(a,y+2.17,-4.03,4.65,2,.061,0x466962);
    for(let j=0;j<9;j++){
      const px=a-1.9+.48*j;
      const p=y+1.8+roll()*.68;
      box(px,p,-3.992,.393,.58,.022,j%3===1?0xd7a664:paper,'paint',0,0,(roll()-.5)*.22);
      box(px,p+.22,-3.968,.065,.063,.041,0x9f4927);
      box(px,p+.018,-3.974,.24,.125,.022,j%2===0?0x719091:0x7f8d5f);
    }
    bench(81.75,y,-3.31);
    shelf(86.75,y,-4.4);
    shelf(75.97,y,-4.4);
  }
  for(const [x,y,z,archive] of desks) desk(x,y,z,archive);
  bench(80.38,4.5,7.84);
  shelf(85.52,4.5,5);
  shelf(85.52,4.5,9.22);
  keepsakes(tools);
  bench(86.4,ROOF,3.2);
  wayfinding(shell);
}
