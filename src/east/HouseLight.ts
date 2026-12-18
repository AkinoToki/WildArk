import * as THREE from 'three';
import { desks, tea } from './HouseInterior';
import { STOREY, windowDesk } from './HousePlan';

// Sheet coordinates run from centre to edge. The first two kinds tint the
// surfaces already hit by the main lights. Only the last kind follows the sun.
const enum Sheet { Contact, Pool, Window, Grain }

export function houseLight(parent:THREE.Group){
  const sky={value:1}, clock={value:0}, weight={value:1};
  const verts:number[]=[], coords:number[]=[];
  const quad=(x:number,y:number,z:number,w:number,d:number,type:Sheet,alpha:number,dy=0,dx=0)=>{
    for(const i of [0,2,1,1,2,3]){
      const u=(i%2)*2-1,v=(i>>1)*2-1;
      verts.push(x+u*w*.5+v*dx*.5,y+v*dy*.5,z+v*d*.5);
      coords.push(u,v,type,alpha);
    }
  };

  // Cut the grain around the alternating stair openings instead of drawing
  // a false ceiling above the player on either flight.
  for(let i=0;i<3;i++){
    const y=i*STOREY, floor=y+(i===0?.01:.002);
    if(i===0) quad(76,floor,5,27.7,19.54,Sheet.Grain,1);
    else {
      const gap=i===1?66:71;
      const left=gap-2.1, right=gap+2.1;
      quad((62.15+left)/2,floor,5,left-62.15,19.54,Sheet.Grain,1);
      quad((89.85+right)/2,floor,5,89.85-right,19.54,Sheet.Grain,1);
      quad(gap,floor,-2.885,4.2,3.77,Sheet.Grain,1);
      quad(gap,floor,12.385,4.2,4.77,Sheet.Grain,1);
    }
    for(const x of [68,72,75.97,81.75,86.75])
      quad(x,floor+.002,-3.6,5.22,2.29,Sheet.Contact,.52);
    for(const x of [72,87.83]) quad(x,floor+.002,13.73,2.1,2.1,Sheet.Contact,.55);
    for(const x of [68,72]) quad(x,floor+.003,-3.71,4.1,2.09,Sheet.Pool,.27);
    for(const x of [75.6,84.9]) for(const z of [.75,9.25]){
      quad(x,y+4.174,z,6.4,2.66,Sheet.Pool,.21);
      quad(x,y+3.46,z,4.35,0,Sheet.Pool,.19,.55);
    }
    for(const x of [69.2,71.8,72.81]){
      // From the rear clerestory to the floor, with two thin broken shafts.
      quad(x+2.16,y+1.89,-2.49,x===71.8?2.15:.58,4.46,Sheet.Window,.156,-3.36,4.32);
    }
    for(const x of [62.99,89.01]) quad(x,floor+.003,5,1.7,19.68,Sheet.Contact,.29);
  }
  for(const [x,y,z] of desks) {
    const mat=x<81 && z>1;
    const floor=y+(mat?.055:y===0?.013:.004);
    quad(x,floor,z,6.59,3.02,Sheet.Contact,.53);
    for(const s of [-1,1]) quad(x+2.34*s,floor,z,1.54,2.25,Sheet.Contact,.51);
    quad(x+1.87,y+1.003,z-.21,1.62,1.05,Sheet.Pool,.32);
    quad(x+1.87,y+1.577,z-.52,.62,0,Sheet.Pool,.42,.39);
  }
  const {x:bx,z:bz}=windowDesk;
  quad(bx,.016,bz,4.6,1.98,Sheet.Contact,.68);
  quad(bx-.14,.018,bz-1.15,1.40,1.24,Sheet.Contact,.48);
  quad(bx+1.25,.019,bz,1.28,1.54,Sheet.Contact,.72);
  for(const s of [-1,1]){
    quad(bx-1.58,.019,bz+.535*s,.62,.58,Sheet.Contact,.68);
    for(const q of [-1,1]){
      quad(bx-.14-.343*s+.054*q,.021,bz-1.127-.33*q-.057*s,.36,.32,Sheet.Contact,.62);
    }
  }
  quad(80.15,4.507,13.45,4.95,2.84,Sheet.Pool,.44);
  quad(bx+.702,1.843,bz-.11,.8,0,Sheet.Pool,.50,.45);
  quad(bx+.69,.017,bz-1.14,3.5,1.90,Sheet.Pool,.23);
  quad(78.45,1.004,7.5,1.57,1.09,Sheet.Contact,.65);
  quad(79.07,1.004,7.46,3.31,1.46,Sheet.Pool,.23);
  quad(tea.x,1.005,tea.z,.55,.55,Sheet.Contact,.77);
  const surfaces=new THREE.BufferGeometry();
  surfaces.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
  surfaces.setAttribute('aSheet',new THREE.Float32BufferAttribute(coords,4));
  const glaze=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.DoubleSide,uniforms:{sky,weight},
    vertexShader:`
      attribute vec4 aSheet;
      varying vec4 vSheet;
      varying vec3 p;
      void main(){
        vSheet=aSheet;
        p=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float sky,weight;
      varying vec4 vSheet;
      varying vec3 p;
      void main(){
        vec2 q=abs(vSheet.xy);
        float alpha=vSheet.w;
        vec3 tint=vec3(.019,.017,.016);
        if(vSheet.z<.5) {
          alpha*=1.-smoothstep(.06,1.,length(q*q));
        } else if(vSheet.z<1.5) {
          tint=vec3(1.,.61,.24);
          alpha*=pow(max(0.,1.-dot(q,q)),2.)*(1.25-.39*sky);
        } else if(vSheet.z<2.5) {
          tint=vec3(1.,.92,.66);
          alpha*=sky*smoothstep(.6,3.3,distance(cameraPosition,p))*
            (1.-smoothstep(.03,1.,q.x))*(1.-q.y*q.y)*(1.-.66*vSheet.y);
        } else {
          vec2 boards=p.xz*vec2(.345,2.54);
          boards.x+=floor(boards.y)*.381;
          vec2 id=floor(boards), edge=abs(fract(boards)-.5);
          vec2 width=vec2(.006,.019);
          vec2 pixel=max(fwidth(boards),width);
          vec2 seams=smoothstep(vec2(.5)-pixel,vec2(.5),edge);
          float joint=dot(seams,width/pixel);
          float tone=fract(dot(id,vec2(.713,.349)));
          alpha=(.086+tone*.102+.28*joint+.021*sin(boards.y*23.+sin(boards.x*4.)))*
            (1.-smoothstep(13.,23.,distance(cameraPosition,p)));
        }
        gl_FragColor=vec4(tint,alpha*weight);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  glaze.forceSinglePass=true;
  const sheets=new THREE.Mesh(surfaces,glaze);
  sheets.name='Tree House · lamplight';
  parent.add(sheets);
  // One point batch. Curl a few very soft puffs out of the cup and let
  // slower dust catch the window shafts, without CPU particle updates.
  const particles=new THREE.BufferGeometry();
  const positions:number[]=[], seeds:number[]=[];
  for(let i=0;i<10;i++){
    positions.push(tea.x,tea.y,tea.z);
    seeds.push(i/10,1);
  }
  let seed=122;
  const rand=()=> (seed=seed*16807%2147483647)/2147483647;
  for(let i=0;i<3;i++) for(let n=0;n<49;n++){
    const t=rand();
    positions.push(68.6+rand()*5.4+4.32*t,i*STOREY+3.45-3.06*t,-4.47+4.46*t+rand()*.61);
    seeds.push(rand(),0);
  }
  particles.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  particles.setAttribute('aSeed',new THREE.Float32BufferAttribute(seeds,2));
  const motes=new THREE.Points(particles,new THREE.ShaderMaterial({
    uniforms:{sky,clock,weight},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:`
      uniform float sky,clock,weight;
      attribute vec2 aSeed;
      varying float opacity;
      void main(){
        vec3 p=position;
        float angle=clock+aSeed.x*51.;
        float size;
        if(aSeed.y>.5){
          float t=fract(aSeed.x+clock*.39);
          p+=vec3(.055*t*cos(t*6.+clock)+.09*t,t*.66,.035*sin(t*8.+clock));
          opacity=.16*sin(3.14159*t);
          size=19.+55.*t;
        }else{
          p+=vec3(.13*cos(angle*.48),.25*sin(angle*.55),.21*sin(angle*.4));
          opacity=sky*(.37+.29*sin(angle));
          size=10.+6.*aSeed.x;
        }
        vec4 v=modelViewMatrix*vec4(p,1.);
        gl_PointSize=clamp(size/max(.15,-v.z),1.,38.);
        opacity*=weight*(1.-smoothstep(7.,17.,-v.z))*smoothstep(.15,.55,-v.z);
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`
      varying float opacity;
      void main(){
        vec2 q=gl_PointCoord*2.-1.;
        gl_FragColor=vec4(1.,.88,.68,opacity*pow(max(0.,1.-dot(q,q)),2.));
        #include <colorspace_fragment>
      }`
  }));
  motes.name='Tree House · steam & dust';
  parent.add(motes);
  return (time:number,daylight:number,rain:number,x:number,y:number,z:number)=>{
    const distance=Math.hypot(x-76,y-6.75,z-5);
    weight.value=1-THREE.MathUtils.smoothstep(distance,27,43);
    sky.value=THREE.MathUtils.clamp(daylight,0,1)*(1-.97*THREE.MathUtils.clamp(rain,0,1));
    clock.value=time;
    sheets.visible=weight.value>0;
    motes.visible=distance<32;
  };
}
