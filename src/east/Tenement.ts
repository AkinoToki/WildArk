import {courtSun,crownLight} from './CourtSun';
import * as T from 'three';
import { urbanPass } from './CityPass';
import { streetFloor as floor } from './CityVolumes';
import wallWeather from './TenementWeather.glsl?raw';
import { CanyonBatch, type P, rot } from './CanyonBatch';
import { SurfacePaint as Paint } from '../visuals/Weathering';
import { fieldWeather, rainAccess, rainRoof } from '../visuals/WeatherGround';
import { shallowWater, streetUniforms } from './StreetWater';
import tramRain from './TramRain.glsl?raw';

const enamel=Paint.Enamel, metal=Paint.Steel;
const sill=0x958e79, frame=0x667470, oxidised=0x415854, pipe=0x635448, recess=0x213039;
type Place=(u:number,y:number,depth:number)=>P;
const bands=[0x84675c,0x91786b,0x825d52,0x876e63];

/** A strip of joined-up flats. One quad per window or air conditioner.
 * Frames, reveals and projecting details still get real depth at grazing angles. */
export class Tenement {
  constructor(private readonly detail:CanyonBatch,private readonly lamps:T.IUniform<number>) {}
  private state=3912;
  private roll=()=> (this.state=this.state*16807%2147483647)/2147483647;

  private pane(at:Place,x:number,y:number,v:number,w:number,h:number,kind:0|1|2){
    this.detail.pane([
      at(x-w/2,y-h/2,v),at(x+w/2,y-h/2,v),at(x-w/2,y+h/2,v),at(x+w/2,y+h/2,v),
    ],this.roll(),kind);
  }

  elevation(shell:CanyonBatch,at:Place,along:boolean,side:number,
    width:number,floors:number,painted:boolean) {
    const fine=this.detail,rand=this.roll, H=floors*floor;
    const cols=Math.round(width/(painted?2.72:3.16)), bay=width/cols;
    const put=(batch:CanyonBatch,x:number,y:number,v:number,w:number,h:number,d:number,c:number,mat=Paint.Concrete)=>
      batch.box(at(x,y,v),along?[w,h,d]:[d,h,w],c,rot(),mat);
    const wall=put.bind(null,shell), trim=put.bind(null,fine);
    const line=(a:P,b:P,t:number,c:number)=>fine.rod(at(...a),at(...b),t,c);
    const stucco=painted?0x9f9883:0x849087;
    const seam=painted?0x604d48:0x536662;
    const colour=()=>painted?bands[Math.floor(rand()*bands.length)]:rand()>.42?0x5a7370:0x6e8178;
    // A single scar folds around the street corner. Keep the contact wall,
    // footings, roof and main posts continuous through the missing infill.
    const scar=painted?2:floors>6?1:3;
    const lastScar=Math.min(scar+1,floors-2);
    const reverse=!along && !painted && floors<6;
    for(let col=0;col<=cols;col++){
      const u=col*bay-width*.5;
      wall(u,H*.5,.16,col===0||col===cols?.34:.18,H,.36,stucco);
      if(col%3===1){
        wall(u,H*.49,.38,.107,H*.98,.125,pipe,metal);
        for(let i=0;i<floors;i++)trim(u,i*floor+.65,.392,.152,.112,.14,frame,metal);
      }
    }
    for(let row=0;row<floors;row++){
      const y=row*floor;
      const awningColumn=(row+1)%cols;
      const broken=row>=scar && row<=lastScar;
      const lost=broken ? Math.min(cols-1,(along?2:1)+(row===scar+1?1:0)) : 0;
      const first=reverse?0:lost, end=reverse?cols-lost:cols;
      const retained=width-bay*lost, mid=(reverse?-1:1)*bay*lost*.5;
      wall(mid,y+.53,.138,retained+.12,1.08,.34,row===0?0x51615d:colour());
      wall(mid,y+3.23,.13,retained,.31,.34,stucco);
      wall(mid,y+.065,.305,retained+.31,.155,.34,seam);
      wall(mid,y+1.066,.317,retained+.19,.106,.284,sill);
      trim(mid,y+3.03,.22,retained,.068,.25,recess,metal);
      if(lost){
        const dir=reverse?-1:1, length=bay*lost;
        const edge=dir*(-width*.5+length);
        const site=(u:number,h:number,v:number)=>at(edge-dir*u,y+h,v);
        // Recessed rooms, snapped shear wall and slips of the original render.
        wall(edge-dir*length*.5,y+floor*.5,.029,length,floor,.05,0x17222b,metal);
        shell.flake(site(0,0,.31),site(.82,.35,.45),site(0,2.61,.33),stucco,Paint.Concrete);
        shell.flake(site(.21,.02,.36),site(1.49,.09,.49),site(.28,.81,.32),sill,Paint.Concrete);
        if(row===lastScar){
          // Teeth of the overhanging lintel and a loose cable against the void.
          const cord=(s:number)=>site(s*length,floor-.18-4.8*s*(1-s),.49+.22*s);
          for(let i=0;i<lost*2;i++){
            const u=i*bay*.5;
            shell.flake(site(u,floor,.24),site(Math.min(length,u+bay*.63),floor,.3),
              site(u+.36,2.38+.34*(i%3),.39),i%2?seam:stucco,Paint.Concrete);
            fine.rod(cord(i/(lost*2)),cord((i+1)/(lost*2)),.044,pipe);
          }
          fine.ivy.grow((s,t)=>site(length-s*bay*.94,floor+.12-t*3.08,.82));
        }
        for(let i=0;i<lost;i++){
          const u=(i+.41)*bay;
          fine.rod(site(u,.06,.14),site(u+.21,floor,.13),.12,0x314149);
          // Bent curtain wall fragments, set back from the exposed pillars.
          const j=i*bay;
          fine.flake(site(j,.02,.084),site(j+bay,.08,.084),site(j+bay*.84,1.57+.67*(i%2),.107),
            i%2?0x1d2c34:0x283740,metal);
          fine.rod(site(j,2.21,.21),site(j+bay,2.75-i*.37,.18),.068,0x465159);
          fine.rod(site(j+.54,2.34-i*.06,.21),site(j+1.16,.29,.27),.056,frame);
        }
        if(row===scar){
          wall(edge-dir*length*.5,y+.08,.39,length,.23,.8,0x655f51);
          for(let j=0;j<lost*2;j++)fine.stone(site((j+.55)*bay*.5,.28,.51),
            [.98,.32+rand()*.52,.72],j%2?0x676b65:0x434d4c,rot(.2,j,.32),Paint.Concrete);
        }
        if(row===lastScar){
          // A cantilever is still anchored on one end. Bars protrude past
          // its snapped underside, hanging against the unlit floor below.
          const fall=along?2.42:1.63, run=length*.73, angle=dir*Math.atan2(fall,run);
          const span=Math.hypot(run,fall)+.19;
          shell.box(site(run*.5,-fall*.5,.59),along?[span,.32,1.13]:[1.13,.32,span],
            0x7d796e,along?rot(0,0,angle):rot(-angle),Paint.Concrete);
          fine.rod(site(0,-.17,1.16),site(run+.43,-fall-.31,1.21),.091,0x493e37);
          fine.rod(site(.37,.15,.78),site(run*.72,floor,.49),.16,0x546063);
          for(let k=0;k<4;k++)fine.rod(site(run-.24,-fall+.15,.58+k*.16),
            site(run+.62+k*.15,-fall-.32-k*.19,.41+k*.27),.04,pipe);
          fine.ivy.grow((s,t)=>site(s*run*.46,.24-s*fall*.46-t*2.32,1.19));
        }
      }
      for(let col=first;col<end;col++){
        const u=(col+.5)*bay-width*.5;
        const type=rand(), w=bay-.23;
        if((row===0&&col%3===1)||type<.09){
          wall(u,y+2.05,.075,bay-.14,2,.21,stucco);
          for(let l=0;l<5;l++)trim(u,y+2.14+l*.097,.21,w*.58,.066,.072,oxidised,metal);
          continue;
        }
        this.pane(at,u,y+2.045,.099,w,1.965,type>.91?1:0);
        const paint=rand()>.35?frame:oxidised;
        trim(u,y+2.56,.175,w,.066,.142,paint,metal);
        trim(u-w*.17,y+2.04,.165,.063,1.96,.12,paint,metal);
        trim(u+w*.17,y+2.04,.165,.053,1.96,.12,paint,metal);
        if(type>.73){
          const p=u-.34*w;
          line([p-.23,y+2.53,.21],[p-.23,y+2.18,.42],.042,frame);
          line([p+.23,y+2.53,.21],[p+.23,y+2.18,.42],.042,frame);
          trim(p,y+2.18,.42,.51,.042,.048,frame,metal);
        }
        if(row>0 && (col===awningColumn || (row+col*2)%6===2)){
          // Alternating canvas awnings. A true slanted lip, with a pale
          // edge and two diagonal struts cut out against the empty rooms.
          const a=rand()>.58?0xb28055:0x416d64;
          const p=at(u,y+2.93,.69);
          fine.box(p,along?[w,.073,.96]:[.96,.073,w],a,
            along?rot(side*.26):rot(0,0,-side*.26),enamel);
          trim(u,y+2.75,1.135,w,.14,.06,a,enamel);
          trim(u,y+2.67,1.135,w,.036,.06,sill,enamel);
          for(const s of [-1,1])line([u+s*w*.41,y+2.42,.27],[u+s*w*.41,y+2.78,1.1],.039,oxidised);
        }
        if(row>0 && (row+2*col)%3===1 && (row*3+col)%5!==1){
          const dx=u+w*.231;
          trim(dx,y+.69,.59,.91,.601,.48,rand()>.5?0x918f80:0x79847f,metal);
          this.pane(at,dx,y+.69,.838,.862,.54,2);
          for(const s of [-1,1])trim(dx+s*.31,y+.36,.59,.066,.07,.56,pipe,metal);
          line([dx+.47,y+.56,.52],[dx+.62,y+.32,.34],.039,pipe);
        }
        if((row*3+col)%5===1) {
          trim(u,y+1.19,.56,w*.82,.135,.52,oxidised,metal);
          for(let j=0;j<5;j++){
            const f=rand(),a=at(u+(rand()-.5)*w*.7,y+1.29,.61);
            fine.stone(a,[.48,.31+f*.39,.35],f>.51?0x8eaa50:0x4e753e,rot(.12,f*4),Paint.Growth);
          }
          fine.ivy.grow((s,t)=>at(u+(s-.5)*w*.84,y+1.27-2.93*t,.87));
        }
        if(row>0 && (row+col)%5===2){
          for(const s of [-1,1])line([u+s*w*.43,y+2.12,.25],[u+s*w*.43,y+2.15,1.1],.039,pipe);
          trim(u,y+2.14,1.06,w*.92,.04,.045,oxidised,metal);
          if(type<.69)for(let i=0;i<2;i++){
            const x=u+w*(-.22+.24*i);
            const a=at(x-.22,y+2.17,1.08),b=at(x+.22,y+2.17,1.08);
            const c=at(x+.24,y+1.55-i*.23,1.2),d=at(x-.19,y+1.6-i*.24,1.21);
            fine.flake(a,b,c,i?0x476475:0xa29784,enamel);
            fine.flake(a,c,d,i?0x576c77:0xb8ac93,enamel);
          }
        }
      }
    }
    wall(0,H+.27,.15,width+.18,.52,.56,stucco);
    // Stagger surviving planters. The same ivy mesh moves with the valley wind.
    for(let j=0;j<2;j++) {
      const x=(j-.5)*width*.59, span=width*(.15+rand()*.19), drop=1.6+rand()*3.14;
      trim(x,H+.58,.24,span,.29,.56,oxidised,metal);
      for(let k=0;k<6;k++) {
        fine.stone(at(x+span*(k/6-.43),H+.82,.24),[.69,.53+rand()*.6,.63],
          k%2?0x72943d:0x5c7b45,rot(k*.11,k),Paint.Growth);
      }
      fine.ivy.grow((s,t)=>at(x+(along?side:-side)*(s-.5)*span,H+.79-drop*t,.73));
    }
  }

  private lightCourt(shader:Parameters<T.Material['onBeforeCompile']>[0]){
    if(urbanPass!=='paint')return;
    shader.uniforms.courtLamps=this.lamps;
    shader.fragmentShader='uniform float courtLamps;\n'+courtSun+shader.fragmentShader.replace(
      '#include <opaque_fragment>',crownLight+'\n#include <opaque_fragment>');
  }

  finishWall(material:T.MeshLambertMaterial) {
    if(urbanPass!=='paint') return;
    const before=material.onBeforeCompile,key=material.customProgramCacheKey();
    material.customProgramCacheKey=()=>key+'-tenement-wall';
    material.onBeforeCompile=(shader,renderer)=>{
      before.call(material,shader,renderer);
      this.lightCourt(shader);
      // Exclude the banked highway, tumbled masonry and vehicles in this batch.
      shader.fragmentShader=shader.fragmentShader.replace('void main() {',wallWeather+'\nvoid main() {')
        .replace('#include <alphamap_fragment>',`
          #include <alphamap_fragment>
          if(abs(vSurfacePaint-2.)<.5 && max(abs(vWeatherNormal.x),abs(vWeatherNormal.z))>.999) {
            WallWash w=wallWash(vWeatherPosition);
            vec3 plaster=diffuseColor.rgb;
            plaster*=mix(vec3(1.),vec3(.21,.29,.32),w.damp);
            plaster=mix(plaster,vec3(.34,.34,.293),.54*w.chalk);
            diffuseColor.rgb=mix(plaster,w.leaves,w.ivy);
          }
          // Both maintenance vehicles share the wall draw. Limit the rain
          // streaks and broken reflected skyline to their two cab bays.
          vec3 cab=vWeatherPosition;
          if(vSurfacePaint>3.5 && cab.y<3.71 && cab.x>108.85 && cab.x<119.58 &&
            (abs(cab.z-17.24)<2.9 || abs(cab.z-28.98)<3.1)) {
            vec2 plate=vec2(cab.x+.72*cab.z,cab.y);
            vec4 scum=texture2D(uPigment,plate*vec2(.46,1.25));
            vec4 stain=texture2D(uPigment,plate*vec2(1.64,.186)+scum.r*.021);
            float grit=smoothstep(.51,.72,.48*scum.g+.52*stain.r+.23*scum.a);
            if(vSurfacePaint>4.5) {
              vec3 eye=normalize(cameraPosition-cab);
              vec3 dir=reflect(-eye,normalize(vWeatherNormal));
              float rake=dir.y-.33*dir.x+.12*stain.g;
              float shard=smoothstep(.03,.07,fract(1.9*rake+.14*stain.r+.24*scum.g));
              float sky=smoothstep(-.08,.42,rake+.31*(stain.r-.5));
              vec3 window=vec3(.124,.189,.229)*(.19+.45*sky+.27*scum.r);
              totalEmissiveRadiance+=window*waRockSky*(.29+shard*.82)*(1.-.52*grit);
              diffuseColor.rgb*=.52;
            } else {
              float paint=smoothstep(.025,.16,max(diffuseColor.r,diffuseColor.g));
              diffuseColor.rgb*=.69+.46*stain.r+.31*scum.g;
              diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.173,.069,.036),grit*paint*.63);
              totalEmissiveRadiance+=waRockSky*vec3(.029,.039,.049)*(.41+.59*scum.g)*paint;
            }
          }`);
    };
  }

  finish(material:T.MeshLambertMaterial) {
    const before=material.onBeforeCompile,key=material.customProgramCacheKey();
    material.customProgramCacheKey=()=>key+'-tenement-'+urbanPass;
    material.onBeforeCompile=(shader,renderer)=>{
      before.call(material,shader,renderer);
      this.lightCourt(shader);
      if(urbanPass==='paint') shader.fragmentShader=shader.fragmentShader.replace(
        'void main() {','#define WA_WALL_WASH\n'+wallWeather+rainAccess+shallowWater+tramRain+'\nvoid main() {');
      Object.assign(shader.uniforms,streetUniforms);
      shader.uniforms.uRainRoof=rainRoof;
      shader.uniforms.houseLamps=this.lamps;
      shader.uniforms.houseWeather=fieldWeather;
      shader.fragmentShader='uniform vec4 houseWeather; uniform float houseLamps;\n'+shader.fragmentShader.replace(
        '#include <opaque_fragment>',`
        // Worn mineral aggregate between the rails. Break the painted
        // lines into chips where water has lifted the old enamel.
        #ifdef WA_WALL_WASH
        if(vWeatherPosition.y<.08 && vWeatherPosition.x>97.9 && vWeatherPosition.x<143.8
           && abs(vWeatherPosition.z-23.)<3.65){
          vec2 road=vWeatherPosition.xz;
          vec4 grit=texture2D(uPigment,road*.53);
          vec4 stain=texture2D(uPigment,road*vec2(.077,.23));
          float wear=stain.r+.38*(grit.g-.5)+.18*(grit.b-.5);
          if(vSurfacePaint>4.5 && wear<.41)discard;
          if(vSurfacePaint<3.5){
            float track=abs(abs(road.y-23.)-.76);
            float scuff=1.-smoothstep(.04,.44,track+.18*(grit.r-.5));
            outgoingLight=mix(outgoingLight,outgoingLight.g*vec3(.98,.91,.82),.39+.46*scuff);
            outgoingLight*=.55+.68*wear+.37*grit.a;
            outgoingLight+=waRockSky*(.012+.034*grit.a)*(.47+wear);
          }
          outgoingLight=rainOnTramway(outgoingLight,vWeatherPosition,vSurfacePaint,grit,stain,houseWeather,houseLamps);
        }
        #endif
        if(vSurfacePaint>5.5){
          vec4 cell=vec4(vColor.rgb,vSurfacePaint-6.);
          vec3 site=vWeatherPosition;
          vec3 sky=waRockSky;
          vec2 uv=cell.xy;
          float seed=cell.z;
          float night=smoothstep(.05,.93,houseLamps*1.2-1.+seed);
          float span=fwidth(uv.x);
          vec3 ink;
          if(cell.w>1.5){
            vec2 p=(uv-vec2(.65,.5))*vec2(1.6,1.);
            float fan=1.-smoothstep(.33,.37,length(p));
            float ring=sin(76.*length(p));
            float grill=smoothstep(.4,.57,fract(uv.y*11.));
            float line=step(uv.x,.24)*grill;
            ink=vec3(.41,.403,.356)*(1.-.55*line-fan*(.7+.14*ring-.06*grill));
            #ifdef WA_WALL_WASH
              vec3 rust=texture2D(uPigment,uv*vec2(.84,.31)+seed).rgb;
              float edge=1.-smoothstep(.04,.38,min(uv.y,1.-uv.y));
              float oxide=smoothstep(.49,.76,rust.r+.2*rust.g+.21*edge)*(1.-fan);
              ink=mix(ink,vec3(.14,.088,.059),oxide*.73);
            #endif
            ink*=sky*.74;
          }else{
            // Fine glazing bars live in the same quad. Fade them when they
            // fall below pixel size without moving the broken pane edges.
            vec2 q=vec2(fract(uv.x*9.),uv.y);
            float detail=1.-smoothstep(.024,.086,span);
            float mullion=1.-smoothstep(.047,.051+3.*span,min(q.x,1.-q.x));
            mullion*=1.-smoothstep(.018,.063,span);
            float sash=step(.72,uv.y);
            vec3 normal=normalize(cross(dFdx(site),dFdy(site)));
            vec3 dir=reflect(normalize(site-cameraPosition),normal);
            #ifdef WA_WALL_WASH
              WallWash w=wallWash(site);
              float frost=w.wear;
            #else
              float frost=.5;
            #endif
            float view=smoothstep(-.48,.27,dir.y+.09*(frost-.5));
            float pane=fract(floor(uv.x*9.)*.391+seed+.411*sash);
            vec3 glass=vec3(.019,.045,.057)+vec3(.076,.119,.133)*view*(.32+mix(.5,pane,detail));
            glass*=.55+.6*frost+.32*houseWeather.y;
            float blinds=step(.66,seed)*step(uv.y,.62)*step(.25,uv.x);
            glass+=vec3(.075,.073,.067)*blinds*(.86+.14*sin(uv.y*132.));
            float lit=step(.816,seed)*(.25+.75*step(.333,uv.x));
            #ifdef WA_WALL_WASH
              // Missing panes are grouped by the same large damp shape.
              // The surviving shards reflect a thin irregular lip of sky.
              float cut=fract(pane*5.32+seed);
              float slope=mix(-.81,.82,cut);
              float edge=.18+.63*fract(cut*3.7)+slope*(q.x-.5)
                       +.27*abs(q.x*2.-1.)+.12*(frost-.5);
              float torn=detail*step(.74,pane+.47*w.damp+.53*cell.w)*step(lit,.1);
              float lip=q.y-edge;
              float hole=torn*(1.-smoothstep(-span,span,lip));
              glass=mix(glass,vec3(.189,.189,.162),.51*w.chalk);
              glass=mix(glass,vec3(.004,.008,.012),hole);
              glass+=vec3(.112,.124,.136)*torn*(1.-smoothstep(.0,.015+span,abs(lip)));
            #endif
            vec3 lamp=mix(vec3(.88,.312,.068),vec3(.98,.65,.26),pane);
            float pool=.28+.65*(1.-smoothstep(.1,.6,distance(uv,vec2(.65,.41))));
            ink=mix(glass*sky,vec3(.13,.16,.15)*sky,mullion*.7);
            ink+=lamp*pool*lit*(1.-mullion*.86)*(.03+night*.91);
            #ifdef WA_WALL_WASH
              ink=mix(ink,w.leaves*sky,w.ivy);
            #endif
          }
          outgoingLight=ink;
        }
        #include <opaque_fragment>`);
    };
  }
}
