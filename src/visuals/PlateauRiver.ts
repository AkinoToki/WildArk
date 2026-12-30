import * as T from 'three';
import { MILL_BRIDGE as bridge } from '../world/MillBridge';
import { CHUNK_SIZE, riverHalfWidth, riverWaterY, riverX, roadDistance,
  sampleWorldHeight, type GroundPoint } from '../world/WorldTerrain';
import { PUMP_POS } from '../power/PowerSites';
import { paintedDeck, type SkyUniforms } from './SkyField';
import { planet } from './Planet';
import skyRadiance from './SkyRadiance.glsl?raw';
import shoreWash from './ShoreWash.glsl?raw';

// Absolute pattern coordinates and floor samples keep the current in phase
// as the camera crosses region origins. Both neighbours bake the same row.
const crossSection = [-1,-.974,-.873,-.63,0,.63,.873,.974,1];
export function makeRiver(tile:GroundPoint) {
  const count=crossSection.length, rows=CHUNK_SIZE/2+1;
  const p=new T.BufferAttribute(new Float32Array(rows*count*3),3);
  const flow=new T.BufferAttribute(new Float32Array(rows*count*4),4);
  const indices=new Uint16Array((rows-1)*(count-1)*6);
  let cursor=0;
  for(let row=0;row<rows;row++) {
    const z=tile.z+row*2, cx=riverX(z), r=riverHalfWidth(z);
    for(let j=0;j<count;j++){
      const x=cx+crossSection[j]*r;
      const bank=r*(1-Math.abs(crossSection[j]));
      const floor=sampleWorldHeight(x,z);
      // Roll the very edge down into the gravel instead of showing the
      // 6.5–12 cm lip from a grazing viewpoint on the other bank.
      const surface=riverWaterY(roadDistance(x,z,true));
      const k=row*count+j;
      p.setXYZ(k,x-tile.x,bank===0 ? floor+.004 : surface,row*2);
      flow.setXYZW(k,x,z,floor,bank);
      if(!row || !j)continue;
      indices.set([k-count-1,k-1,k-count,k-count,k-1,k],cursor);
      cursor+=6;
    }
  }
  return new T.BufferGeometry().setAttribute('position',p)
    .setAttribute('riverSurvey',flow).setIndex(new T.BufferAttribute(indices,1));
}

// One surface, no reflection render or sampled depth buffer. Share the
// dome's clock and palette by reference so a pause also stops the foam.
export class PlateauRiverMaterial extends T.ShaderMaterial {
  constructor(){
    super({
      name:'Maplevale shallows',
      transparent:true,depthWrite:false,fog:true,
      uniforms:{
        ...T.UniformsUtils.clone(T.UniformsLib.fog),
        uPier:{value:new T.Vector4(bridge.x,bridge.z,bridge.shoeWidth/2,bridge.shoeDepth/2)},
        uSpan:{value:new T.Vector3(bridge.halfSpan,bridge.deck,bridge.width/2)},
        uIntake:{value:new T.Vector2(riverX(PUMP_POS[2]),PUMP_POS[2])},
        waCloudTime:{value:0},uBanks:{value:null},uPlanet:planet,uCloud:{value:new T.Color(0xfff9ee)},
        uTime:{value:0},uPigment:{value:null},uWeather:{value:new T.Vector4()},
        uHorizon:{value:new T.Color(0xc8daef)},uZenith:{value:new T.Color(0x4e92cc)},
        uSunDir:{value:new T.Vector3(0,1,0)},uSunColor:{value:new T.Color(0xffedd1)},
        uSkyOptics:{value:new T.Vector4(0,0,1,0)},
      },
      vertexShader:`
        attribute vec4 riverSurvey;
        varying vec4 vSurvey;
        varying vec3 vRiver;
        #include <fog_pars_vertex>
        void main(){
          vSurvey=riverSurvey;
          vec4 world=modelMatrix*vec4(position,1.);
          vRiver=world.xyz;
          vec4 mvPosition=viewMatrix*world;
          gl_Position=projectionMatrix*mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader:`
        ${skyRadiance}
        ${paintedDeck}
        ${shoreWash}
        #include <fog_pars_fragment>
        varying vec4 vSurvey;
        varying vec3 vRiver;
        uniform float uTime,waCloudTime;
        uniform vec2 uIntake;
        uniform vec4 uPier;
        uniform vec3 uSpan;
        float pierEdge(vec2 point) {
          vec2 face=abs(point-uPier.xy)-uPier.zw;
          return length(max(face,0.))+min(0.,max(face.x,face.y));
        }
        uniform vec3 uCloud,uSunDir,uSunColor,uHorizon,uZenith;
        uniform sampler2D uPigment;
        uniform vec4 uWeather;

        void main(){
          vec2 q=vSurvey.xy;
          float pixel=length(fwidth(q));
          float t=uTime+.47*uWeather.w;
          float column=waDepth(vRiver.y,vSurvey.z);
          float intake=length(q-uIntake)-.255;
          float pier=pierEdge(q);
          float bank=min(min(vSurvey.w,intake),pier);
          float flood=smoothstep(.051,.117,column);
          float deck=smoothstep(.06,6.28,bank);
          float depth=flood*deck;
          // Two oblique, low-frequency currents break up the sky. A broad
          // water-colour stroke is still distinguishable in pixel mode.
          vec2 axis=mat2(.947,-.322,.322,.947)*q;
          vec2 wash=texture2D(uPigment,axis*vec2(.052,.022)-t*vec2(.011,.016)).rg;
          vec2 gross=texture2D(uPigment,axis.yx*vec2(.078,.21)-t*vec2(.052,.013)+wash*.049).rg;
          float phase=dot(q,vec2(.64,1.07))-2.03*t+wash.r*3.2;
          float clarity=1.-smoothstep(.12,.88,pixel);
          vec2 lean=(wash-.5)*vec2(.09,.057)+(gross-.5)*clarity*vec2(.15,.073);
          lean.x+=.028*sin(phase);
          vec3 normal=normalize(vec3(lean.x,1.,lean.y));
          vec3 view=normalize(cameraPosition-vRiver);
          vec3 ray=reflect(-view,normal);
          float mu=clamp(dot(ray,uSunDir),-1.,1.);
          float night=uSkyOptics.y,day=max(0.,1.-night-uSkyOptics.x);
          float sun=(1.-night)*(1.-.73*uWeather.x);
          float grazing=pow(1.-clamp(dot(view,normal),0.,1.),3.2);
          vec3 sky=skyRadiance(max(0.,ray.y),mu,uHorizon,uZenith,uSunColor);
          sky=giant(sky,ray,uSunDir,uPigment,2.);
          if(ray.y>.065 && ray.y<.535) {
            vec4 marks=bankPaint(ray,waCloudTime,wash-.5);
            float amount=smoothstep(.066,.29,ray.y)*(1.-.72*uWeather.x);
            sky=mix(sky,uCloud*(.68+.54*marks.g),.31*amount*marks.r);
          }
          vec3 tint=mix(vec3(.085,.155,.29),mix(uSunColor,uHorizon,.37),1.-night);
          vec3 pool=mix(vec3(.041,.358,.289),vec3(.036,.13,.19),depth)*tint;
          vec3 banks=sky*vec3(.24,.36,.43);
          sky=mix(banks,sky,smoothstep(.029,.29,ray.y+.23*(wash.r-.5)));
          // The reflected face is bounded by its actual footprint. Fall
          // back to sky outside the pier or above its concrete cap.
          vec2 direction=mix(vec2(-1.),vec2(1.),step(vec2(0.),ray.xz))*max(vec2(.0001),abs(ray.xz));
          vec2 reach=(uPier.xy-q-sign(direction)*uPier.zw)/direction;
          float entry=max(reach.x,reach.y);
          float side=pierEdge(q+entry*direction);
          float reflected=step(0.,entry)*(1.-smoothstep(.02,.36,side))
            *(1.-smoothstep(uSpan.y-3.,uSpan.y,entry*ray.y));
          vec2 crossing=q+ray.xz*(uSpan.y-1.1-vRiver.y)/max(.001,ray.y);
          vec2 edge=abs(crossing-uPier.xy)-uSpan.xz;
          float girder=1.-smoothstep(.0,1.6,max(edge.x,edge.y));
          sky=mix(sky,sky*vec3(.29,.4,.5),max(.76*girder,reflected));
          vec3 water=mix(pool,sky,.14+.39*grazing);
          water*=.89+.16*wash.r+.102*gross.x;
          float gleam=smoothstep(.61,.87,.57*gross.y+.43*wash.g+.14*cos(phase));
          water+=uSunColor*(1.48*pow(max(mu,0.),136.)+.219*gleam*clarity)*(.35+.65*sun);
          float foam=waShoreWash(bank,column,phase,.64*wash.r+.36*gross.g,pixel);
          vec3 white=mix(uHorizon,uSunColor,.5)*(.71+day*.56);
          water=mix(water,white,min(1.,foam));
          float opacity=clamp(.41+.47*depth+.23*grazing+foam,.29,.98);
          gl_FragColor=vec4(water,opacity*smoothstep(.0,.08,vSurvey.w));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
  }

  bindSky(sky:SkyUniforms) {
    for(const key of ['uTime','uSunDir','uSunColor','uHorizon','uZenith','uPigment',
      'uWeather','uSkyOptics','waCloudTime','uPlanet','uBanks','uCloud'] as const)
      this.uniforms[key]=sky[key];
  }
}
