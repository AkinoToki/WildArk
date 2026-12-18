import * as THREE from 'three';
import { getBrushField } from '../visuals/BrushField';
import { fieldHorizon, fieldWeather } from '../visuals/WeatherGround';

// Curling banks are placed on the far faces of the cliffs. Their near field
// fades out for any glider flying through, including the ground-level path.
export function makeCloudAir(group:THREE.Group,rand:()=>number) {
  const seconds={value:0}, light={value:1};
  const mist=new THREE.BufferGeometry();
  const pos:number[]=[], coord:number[]=[], strength:number[]=[];
  function bank(x:number,y:number,z:number,w:number,h:number,turn:number,opacity:number) {
    const layer=rand()*13;
    for(const [u,v] of [[-1,-1],[1,-1],[1,1],[1,1],[-1,1],[-1,-1]]){
      pos.push(x+u*w*Math.cos(turn)-v*2.3*Math.sin(turn),y+v*h,z+u*w*Math.sin(turn)+v*2.3*Math.cos(turn));
      coord.push(u,v);
      strength.push(layer,opacity);
    }
  }
  bank(170,4,-66,59,22,0,.85);
  bank(151,11,-51,19,15,.32,.72);
  bank(181,3,-46,30,14,-.08,.91);
  bank(164,3,-41,17,10,-.12,.78);
  bank(203,9,-32,28,20,1.18,.88);
  bank(198,4,-5,32,14,1.55,.83);
  bank(211,7,27,28,19,1.42,.82);
  bank(189,3,21,15,6,1.44,.66);
  bank(152,1,-7,13,8,.48,.52);
  bank(147,4,-37,8,8,-.23,.72);
  mist.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  mist.setAttribute('uv',new THREE.Float32BufferAttribute(coord,2));
  mist.setAttribute('layer',new THREE.Float32BufferAttribute(strength,2));

  const veil=new THREE.Mesh(mist,new THREE.ShaderMaterial({
    uniforms:{ seconds, light, pigment:{value:getBrushField()}, horizon:fieldHorizon, weather:fieldWeather },
    side:THREE.DoubleSide, transparent:true, depthWrite:false, forceSinglePass:true,
    vertexShader:`
      attribute vec2 layer;
      varying vec2 vLocal, vLayer;
      varying vec3 vPosition;
      void main(){
        vLocal=uv;
        vPosition=position;
        vLayer=layer;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform sampler2D pigment;
      uniform float seconds, light;
      uniform vec3 horizon;
      uniform vec4 weather;
      varying vec2 vLocal, vLayer;
      varying vec3 vPosition;
      void main(){
        float dist=distance(cameraPosition,vPosition);
        float fade=smoothstep(2.8,11.,dist)*(1.-smoothstep(63.,115.,dist));
        vec2 p=vec2(vPosition.x+.73*vPosition.z,vPosition.y)*.033+vLayer.x;
        p-=vec2(.012*seconds+.008*weather.w, .024*seconds);
        vec4 wash=texture2D(pigment,p);
        vec4 brush=texture2D(pigment,p*2.61+vec2(.013,-.014)*seconds);
        float shape=wash.r*.64+brush.r*.26+brush.g*.1;
        float mask=1.-dot(vLocal,vLocal)+1.83*(shape-.5);
        float alpha=smoothstep(0.,.71,mask)*(1.-smoothstep(.69,1.,dot(vLocal,vLocal)));
        float rim=smoothstep(.23,.74,shape+.2*vLocal.y);
        vec3 body=mix(horizon*.46,horizon*1.03,rim);
        vec3 tint=mix(vec3(.043,.098,.23),vec3(1.14,1.25,1.41),light);
        vec3 col=mix(body,tint,.2+.32*rim);
        gl_FragColor=vec4(col,alpha*fade*vLayer.y);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  veil.name='逐云台地 · 升雾';
  group.add(veil);

  const flock=new THREE.BufferGeometry();
  const wings:number[]=[], orbits:number[]=[];
  for(let i=0;i<32;i++){
    const phase=rand()*6.28, radius=7+rand()*23, altitude=10+rand()*17, size=.29+rand()*.4;
    for(const side of [-1,1]){
      const vertex=(x:number,y:number,z:number)=>{
        wings.push(x*side*size,y*size,z*size);
        orbits.push(phase,radius,altitude,size);
      };
      vertex(0,0,.21);vertex(.5,.23,.15);vertex(0,0,-.37);
      vertex(0,0,-.37);vertex(.5,.23,.15);vertex(.61,.23,-.11);
      vertex(.5,.23,.15);vertex(1,0,-.38);vertex(.61,.23,-.11);
    }
  }
  flock.setAttribute('position',new THREE.Float32BufferAttribute(wings,3));
  flock.setAttribute('orbit',new THREE.Float32BufferAttribute(orbits,4));
  // One analytically bounded batch covers the entire turn, including the wing tips.
  flock.boundingSphere=new THREE.Sphere(new THREE.Vector3(172,19,-39),36);
  const birds=new THREE.Mesh(flock,new THREE.ShaderMaterial({
    uniforms:{ seconds,light },
    side:THREE.DoubleSide,
    vertexShader:`
      attribute vec4 orbit;
      varying float fade;
      uniform float seconds;
      void main() {
        float a=orbit.x+seconds*2.8/orbit.y;
        vec3 outward=vec3(cos(a),0.,sin(a));
        vec3 along=vec3(-sin(a),0.,cos(a));
        vec3 p=vec3(172.,orbit.z+1.35*sin(2.*a+orbit.w),-39.)+outward*orbit.y;
        float flap=sin(seconds*8.+orbit.x*6.)*smoothstep(.02,.58,sin(seconds*1.3+orbit.y));
        float roll=.34*sin(a+orbit.y);
        p+=outward*position.x+along*position.z;
        p.y+=position.y+roll*position.x+abs(position.x)*(.18+.56*flap);
        fade=1.-smoothstep(48.,87.,distance(p,cameraPosition));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying float fade;
      uniform float light;
      void main(){
        if(fade<.02) discard;
        gl_FragColor=vec4(mix(vec3(.15,.21,.33),vec3(1.5,1.53,1.62),light)*(.58+.48*fade),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  birds.name='逐云台地 · 白鸟';
  group.add(birds);
  return (time:number,daylight:number) => { seconds.value=time; light.value=daylight; };
}
