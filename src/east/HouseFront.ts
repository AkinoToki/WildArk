import { MeshPhongMaterial } from 'three';
import { fieldHorizon, fieldWeather } from '../visuals/WeatherGround';
import type { HouseTools } from './TreeHouse';

// Let the upper panes pick up the sky. Keep the lowest few metres clear
// from either side, especially along the walk to the front desk.
export function houseGlass(){
  const m=new MeshPhongMaterial({specular:0xbde3d9,shininess:77,opacity:.13,transparent:true,depthWrite:false});
  m.onBeforeCompile=shader=>{
    shader.uniforms.skyTint=fieldHorizon;
    shader.uniforms.season=fieldWeather;
    shader.vertexShader='varying vec3 vPane;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvPane=(instanceMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader='varying vec3 vPane;uniform vec3 skyTint;uniform vec4 season;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',`
      float level=fract(vPane.y/4.5);
      float rake=1.-abs(dot(normal,normalize(vViewPosition)));
      float outside=smoothstep(0.,4.,max(abs(cameraPosition.x-76.)-14.,abs(cameraPosition.z-5.)-10.));
      float sky=smoothstep(.2,.94,level)*.16+.09*rake;
      float sheen=outside*(sky+.04+season.y*.06);
      float band=sin((vPane.x-vPane.z)*.68+vPane.y*.93);
      diffuseColor.a+=sheen*(.8+.27*smoothstep(.34,.39,band));
      outgoingLight=mix(outgoingLight,skyTint*vec3(.51,.76,.81),.31+outside*.31);
      #include <opaque_fragment>`);
  };
  return m;
}

// The archive gained a projecting potting gallery; the top floor has woven
// shades on its west end. All fixed parts use the four existing wall batches.
export function southGallery({box,solid}:HouseTools){
  const dark=0x263e3b, zinc=0x819084, brass=0xc18e53, warm=0xffdf99;
  const x=68.57,y=4.5,z=16.18;
  solid(x,y-.113,z,8.75,.226,2.23,'树庭 · 育苗廊台');
  box(x,y-.115,z,8.75,.23,2.23,dark);
  box(x,y-.027,z,8.65,.055,2.13,0xb78755,'wood');
  for(const offset of [-4.3,-1.42,1.42,4.3]){
    box(x+offset,y-.69,z-.1,.145,.145,2.42,zinc,'paint',-.52);
    box(x+offset,y-.28,z,.16,.12,2.22,dark);
  }
  for(let k=0;k<8;k++)box(x-4.32+k*1.234,y+.53,17.24,.052,1.06,.057,zinc);
  for(const h of [.14,.61,1.04]){
    box(x,y+h,17.24,8.72,.062,.067,h>1?brass:zinc);
    for(const a of [-1,1])box(x+a*4.32,y+h,z,.067,.065,2.14,zinc);
  }
  solid(x,y+.54,17.24,8.72,1.08,.08,'树庭 · 廊台栏杆');
  for(const a of [-1,1])solid(x+a*4.32,y+.54,z,.08,1.08,2.14,'树庭 · 廊台栏杆');
  for(const side of [0,1]){
    const cx=side?70.78:65.96;
    box(cx,y+.21,17.09,2.86,.42,.42,0x7d5337);
    box(cx,y+.43,17.09,2.94,.069,.48,zinc);
    box(cx,y+.47,17.09,2.80,.02,.38,0x49392c);
    box(cx,y-.23,17.30,2.73,.055,.06,0xffd18a,'light');
  }
  // Sun screen struts on the archive, with two sloping corners folded up.
  for(const [u,h] of [[68,1.32],[72,.77],[87.95,1.68]]){
    const top=u>80?7.99:12.56;
    const rows=Math.ceil(h/.13);
    for(let i=0;i<rows;i++){
      box(u,top-i*.13,14.66,3.65,.104,.085,i%3===0?0xb09266:0xd6b27a,'paint',-.33);
    }
    for(const a of [-1.4,1.4])box(u+a,top-h*.5,14.59,.024,h,.027,dark);
    box(u,top-rows*.13,14.67,3.74,.08,.10,brass);
  }
  // A lit archive cabinet with translucent specimen folders behind the glass.
  const sx=80.15,sy=4.5;
  solid(sx,sy+1.39,13.86,3.25,2.78,.61,'树庭 · 标本柜');
  box(sx,sy+1.36,13.62,3.24,2.72,.14,0xa26c43);
  for(const u of [-1.6,0,1.6]) box(sx+u,sy+1.37,13.9,.09,2.74,.59,dark);
  for(let j=0;j<4;j++){
    const v=sy+.21+j*.68;
    box(sx,v,13.9,3.28,.056,.61,0xb77847);
    box(sx,v+.602,13.89,3.14,.031,.21,warm,'light');
    for(let k=0;k<15;k++){
      if((k+j*2)%7===0||k===7) continue;
      const h=.27+.17*Math.abs(Math.cos(54*k+12*j));
      const u=sx-1.405+k*.202;
      box(u,v+h/2+.031,13.91,.16,h,.38,[0xb89062,0xd8bc7e,0x965737,0x4e6f65][(k+j)%4]);
      box(u,v+h*.73,14.109,.115,.065,.015,0xefdaaa);
    }
  }
  // Insulated rain downpipes, bracket collars and a pair of repaired joints.
  for(const u of [66.13,86.18]){
    box(u,6.71,15.41,.114,13.47,.122,0x576b61);
    for(let k=0;k<6;k++)box(u,1.02+k*2.23,15.414,.18,.084,.18,brass);
    box(u+.22,13.36,15.41,.6,.112,.12,zinc);
  }
}
