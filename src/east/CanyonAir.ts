import * as THREE from 'three';
import { fieldWeather } from '../visuals/WeatherGround';
import { exchange } from './Exchange';
import { getBrushField } from '../visuals/BrushField';

/** Four sun-shafts, foot mist, ash and a small flock. Nothing samples
 * scene colour/depth, so this works on the direct renderer as well. */
export function canyonAir(parent:THREE.Group,rand:()=>number) {
  const time={value:0}, light={value:1};
  exchange(parent,light);
  const positions:number[]=[],attributes:number[]=[];
  const corners=[[0,0],[1,0],[1,1],[1,1],[0,1],[0,0]];
  const veil=(x:number,y:number,z:number,w:number,h:number,rise:number,mist:number)=>{
    for(const [u,v] of corners) {
      const span=(u-.5)*w*(1-.51*v*(1-mist));
      positions.push(x+span-v*rise,y+v*h,z-span-v*rise*.94);
      attributes.push(u,v,mist);
    }
  };
  for(let i=0;i<4;i++) veil(122.6+i*.54,-.48,23.8-i*.91,i===0?5.9:1.24,12.9,17.7,0);
  for(let i=0;i<7;i++) veil(116+i*4,-.9,i%2===0?20:26,9+rand()*4,3.5+rand()*2,0,1);
  // An oblique wash behind the bare limbs, with the sun higher on the
  // north side. Keep this in the same batch as the low street mist.
  for(const [u,v] of corners){
    positions.push(140+5*v,-2+30*v,32-15*v+27*(u-.5));
    attributes.push(u,v,3);
  }
  // The sun crosses the road through the notch between the north blocks.
  // Extend the same shaft to the cobbles. A world-space mask puts stationary
  // penumbrae under the dangling vines without adding another light.
  for(const [u,v] of corners){
    const z=15+16*v;
    positions.push(121.6+.89*(z-23)+11*(u-.5),.052,z);
    attributes.push(u,v,2);
  }
  const ribbons=new THREE.BufferGeometry();
  ribbons.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  ribbons.setAttribute('v',new THREE.Float32BufferAttribute(attributes,3));
  const material=new THREE.ShaderMaterial({
    uniforms:{time,light,brush:{value:getBrushField()}},
    // Screen blend lights the shaded verges without clipping the white cliffs.
    transparent:true,depthWrite:false,side:THREE.DoubleSide,
    blending:THREE.CustomBlending,blendSrc:THREE.OneMinusDstColorFactor,blendDst:THREE.OneFactor,
    vertexShader:`
      attribute vec3 v;
      varying vec3 cell;
      varying vec3 p;
      void main() {
        p=position;
        cell=v;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec3 cell;
      varying vec3 p;
      uniform float time,light;
      uniform sampler2D brush;
      void main(){
        vec2 uv=cell.xy;
        float sheet=cell.z;
        float d=length(cameraPosition-p);
        float coast=smoothstep(1.,7.,d)*(1.-smoothstep(36.,70.,d));
        if(sheet>2.5){
          vec4 stroke=texture2D(brush,vec2(uv.y*.44,uv.x*1.64));
          float dust=texture2D(brush,uv-vec2(time*.006,0.)).r;
          float stripe=smoothstep(.31,.73,stroke.r+.15*(stroke.g-.5));
          float width=abs(uv.x-.5);
          float edge=1.-smoothstep(.13,.49,width);
          float heights=smoothstep(.10,.47,uv.y)*(1.-smoothstep(.6,.99,uv.y));
          // Fade the backlight out before a flying viewer crosses this plane.
          float aperture=smoothstep(0.,13.,140.-cameraPosition.x);
          float rays=(.09+.107*stripe+.051*dust)*heights*light*aperture;
          gl_FragColor=vec4(vec3(.91,.96,1.)*(2.25*rays*edge*coast),0.);
          return;
        }
        if(sheet>1.5) {
          vec2 surface=p.xz*.092;
          vec4 leaves=texture2D(brush,surface+.002*vec2(sin(time),cos(time*.76)));
          float noise=texture2D(brush,p.xz*.46).r;
          float band=abs(uv.x-.5+.12*(leaves.g-.5)+.14*(noise-.5));
          float footprint=(1.-smoothstep(.07,.34,band))*(1.-smoothstep(.24,.49,abs(uv.y-.5)));
          float canopy=smoothstep(.29,.67,.59*leaves.r+.41*noise);
          gl_FragColor=vec4(vec3(1.,.91,.48)*(footprint*(.23+.63*canopy)*light*coast),0.);
          return;
        }
        float shaft=smoothstep(.015,.147,uv.y)*(1.-smoothstep(.24,1.,uv.y));
        float height=mix(shaft,sin(uv.y*3.14159),sheet);
        float shape=sin(uv.x*3.14159)*height;
        float drift=texture2D(brush,vec2(uv.x-.013*time,uv.y*.28+p.x*.01)).r;
        float opacity=shape*shape*coast*mix(.078+drift*.174,.019+drift*.130,sheet);
        vec3 tint=mix(vec3(1.,.96,.82),vec3(.73,.87,1.),sheet);
        gl_FragColor=vec4(tint*opacity*mix(1.2*light,.22+1.19*light,sheet),0.);
      }`
  });
  material.forceSinglePass=true;
  const opening=new THREE.Mesh(ribbons,material);
  opening.name='断环高架 · 光隙';
  parent.add(opening);

  const ash=new THREE.BufferGeometry();
  const specks=Float32Array.from({length:144*3},(_,i)=>i%3===0?113+rand()*17:i%3===1?rand()*9:16+rand()*14);
  ash.setAttribute('position',new THREE.BufferAttribute(specks,3));
  const pollen=new THREE.PointsMaterial({color:0xffedc2,transparent:true,size:.041,depthWrite:false});
  const dust=new THREE.Points(ash,pollen);
  parent.add(dust);

  const wings=new THREE.BufferGeometry();
  const gulls=Array.from({length:13},()=>[rand()*6.28,rand()*2,rand()*2,rand()*2]);
  const coords=new THREE.BufferAttribute(new Float32Array(gulls.length*72),3);
  coords.setUsage(THREE.DynamicDrawUsage);
  wings.setAttribute('position',coords);
  wings.boundingSphere=new THREE.Sphere(new THREE.Vector3(128,10,23),12);
  const white=new THREE.MeshBasicMaterial({color:0xe1eff1,side:THREE.DoubleSide});
  parent.add(new THREE.Mesh(wings,white));
  const sides=[-1,1];
  return (seconds:number,daylight:number)=>{
    time.value=seconds;
    light.value=THREE.MathUtils.clamp(daylight,0,1)*(1-fieldWeather.value.z*.93);
    pollen.opacity=.16+.71*light.value;
    dust.position.set(Math.sin(seconds*.35),.46*Math.sin(seconds*.49),Math.sin(seconds*.54));
    white.color.setRGB(.047+.92*light.value,.073+.84*light.value,.12+.74*light.value);
    let i=0;
    for(const [phase,r,h,f] of gulls){
      const a=phase+seconds*(.44+.066*r);
      const x=130+Math.cos(a)*(4+r),z=23+Math.sin(a)*(3+r*.66);
      const y=6.9+h*2.97+1.22*Math.sin(a*2.0+h);
      const flap=.24*Math.sin(phase+(5.2+f)*seconds)*Math.max(.12,Math.sin(a*3));
      const c=Math.cos(a),b=Math.sin(a);
      // A gull's forearm rises into the air before the primaries fold.
      // The bank shows a white arc even when the camera faces its orbit.
      for(const s of sides) {
        const u=s*.194, v=s*.424;
        const elbow=y+.16+flap*.44-.076*s;

        // Two tapered panels and a swept tip. The slim body continues
        // along the tangent to the flight path, clear of the wing pivots.
        coords.setXYZ(i++,x-.072*b,y,z+.072*c);
        coords.setXYZ(i++,x+u*c,elbow,z+u*b);
        coords.setXYZ(i++,x+.106*b,y-.013,z-.106*c);
        coords.setXYZ(i++,x+u*c,elbow,z+u*b);
        coords.setXYZ(i++,x+u*c+.114*b,elbow-.041,z+u*b-.114*c);
        coords.setXYZ(i++,x+.106*b,y-.013,z-.106*c);
        coords.setXYZ(i++,x+u*c,elbow,z+u*b);
        coords.setXYZ(i++,x+v*c+.147*b,y+.08+flap-.126*s,z+v*b-.147*c);
        coords.setXYZ(i++,x+u*c+.114*b,elbow-.041,z+u*b-.114*c);
        coords.setXYZ(i++,x-.147*b,y+.023,z+.147*c);
        coords.setXYZ(i++,x+.046*s*c,y-.035,z+.046*s*b);
        coords.setXYZ(i++,x+.194*b,y+.016,z-.194*c);
      }
    }
    coords.needsUpdate=true;
  };
}
