import type { PerspectiveCamera, WebGLRenderer } from 'three';
import type { GraphicsSettings } from '../core/GraphicsSettings';
import type { WeatherCycle, WeatherKind } from '../core/Weather';
import type { PlayerController } from '../player/PlayerController';
import type { PrtsHud } from '../ui/PrtsHud';
import type { AtmosphereController, TimeOfDayMode } from '../visuals/AtmosphereController';
import { prepareSurfaces } from '../visuals/SurfaceFinish';
import { prepareVfxMasks } from '../visuals/VfxMasks';
import { vistas, type Frame } from '../visuals/VistaCamera';

interface Context {
  renderer:WebGLRenderer;
  settings:GraphicsSettings;
  atmosphere:AtmosphereController;
  weather:WeatherCycle;
  hud:PrtsHud;
  player:PlayerController;
  camera:PerspectiveCamera;
  supportsGi:boolean;
  ready():boolean;
  waitForProps():Promise<void>;
  step(paint:boolean,survey?:()=>void):void;
  applyGraphics():void;
}

// Fixed third-person checkpoints for comparing the same unrepaired field.
// Use as a separate series, e.g. --views vergeStart,rill,breach,seed,corner.
// Only a camera survey. The regular Playwright route drives actual inputs.
const fieldViews:Record<string,readonly [number,number,number,number]>={
  vergeStart:[0,21, .27,.13],
  rill:[-3.8,17.6,.31,.28],
  breach:[-3.65,12.65,.94,.31],
  seed:[-7.1,6.55,.75,.32],
  corner:[107.75,26.2,-.60,.17],
  counter:[108.5,25.65,-.73,.055],
};

// These additional cameras are only staged in the title's virtual player rig.
const extra:Record<string,Frame>={
  fig:{position:[46,2.1,27],target:[78,11,6],fov:48},
  join:{position:[86,2.3,24],target:[124,27,20],fov:60},
  verge:{position:[82,2.6,29],target:[95,0,25],fov:49,traveller:[88,27,-1.4]},
  under:{position:[143,2.25,23.8],target:[115,4,23],fov:52,traveller:[136,23.8,1.57]},
  garden:{position:[129.8,57.6,22],target:[118.9,49,36],fov:46},
  chute:{position:[115,28,17],target:[116.6,46,31],fov:46},
  bank:{position:[125.1,51.6,32.4],target:[116.6,50.5,39],fov:60},
  court:{position:[137.4,1.5,22.7],target:[207,39,24.1],fov:65,traveller:[146,20.2,-1.38],surfaceY:.02},
  crest:{position:[158,14.18,-24.2],target:[184,38,80],fov:56,traveller:[161.8,-17.7,-2.84],surfaceY:13},
  rampart:{position:[177,17,-27],target:[210,32,52],fov:58},
  overlap:{position:[136,24,22],target:[225,53,20],fov:44},
  gulfwide:{position:[167,14,-23],target:[196,33,79],fov:55,traveller:[166.7,-17.2,-3.04],surfaceY:13},
  downstreet:{position:[122.3,1.34,22.25],target:[202,26,28],fov:59,traveller:[130.7,23.45,-1.56],surfaceY:.01},
  ridge:{position:[179,17,11],target:[206,51,78],fov:62},
  arcade:{position:[115.7,1.2,22.6],target:[145,9.2,24.9],fov:61,traveller:[122.4,24,-1.55],surfaceY:.02},
  skywalk:{position:[132,21.3,25.4],target:[219,38,23.2],fov:48},
  spine:{position:[118,2.4,22],target:[224,25,22],fov:53},
  brink:{position:[174,11,9],target:[207,33,82],fov:54},
  high:{position:[95,32,26],target:[172,29,28],fov:61},
  // Keep these inspection cameras fixed across versions, even if a public
  // vista changes framing. The roofline sits just above the grassy overlook.
  district:{position:[163,14.68,-23],target:[202,17,100],fov:44,traveller:[163,-17.39,-3.02],surfaceY:13},
  avenue:{position:[125.2,3.4,21.1],target:[132.6,10.6,28.91],fov:62},
  balcony:{position:[126.61,6.75,19.2],target:[136.6,9.8,31.8],fov:56},
  wheel:{position:[99.7,5.69,-25],target:[93,5.5,-29.8],fov:52},
  viaduct:{position:[104.2,5.4,27.2],target:[114.4,11,21.5],fov:53},
  dockWide:{position:[120,1.6,-17],target:[94,7,-26],fov:48},
  gulf:{position:[86,22,28],target:[187,20,44],fov:47},
  lobby:{position:[76,2.62,13.4],target:[77,1.46,6],fov:67},
  window:{position:[81.4,2.35,10.96],target:[85.45,1.17,13.55],fov:49},
  roof:{position:[72.7,16.14,12.4],target:[80.5,16.3,5],fov:65,traveller:[78,8.5,-.51],surfaceY:13.5},
  desk:{position:[75.6,2.01,11],target:[80.5,1.33,7.53],fov:55},
};
export function mountReview(ctx:Context) {
  const {renderer,settings,player,camera,hud,step}=ctx;
  const canvas=renderer.domElement;
  renderer.info.autoReset=false;
  const shots:Record<string,Frame>={...extra};
  vistas.forEach(({near,far},i)=>{ shots[String(i+1)]=near;shots[(i+1)+'f']=far; });
  let walking=false, field=false;
  let survey:(()=>void)|undefined;
  // Replay the measured S6 eye for the street still. The new clearance for
  // projecting sills moves the live boom by 24 cm. Player walks stay free.
  const streetEye=()=>{
    camera.position.set(103.69816123,3.86961435,32.74241493);
    camera.lookAt(107.75,1.75,26.2);
  };
  const pass=(n:number)=>{for(let i=0;i<n;i++) step(false);};
  function sample() {
    renderer.info.reset();
    step(true,survey);
    const {calls,triangles,points}=renderer.info.render;
    return {calls,triangles,points};
  }
  const review={
    ready:ctx.ready,
    async setup(time:TimeOfDayMode,weather:WeatherKind,gi:boolean) {
      if(gi && !ctx.supportsGi) throw Error('GI+ unsupported on this device');
      Object.assign(settings,{high:true,clouds:true,resolution:'native',fps:0,gi:false});
      ctx.applyGraphics();
      await Promise.all([prepareSurfaces(),prepareVfxMasks(),ctx.waitForProps()]);
      hud.vista.active=true;
      hud.vista.index=0;
      ctx.atmosphere.setMode(time);
      ctx.weather.select(weather);
      pass(330);
      sample();
      if(gi){ settings.gi=true; ctx.applyGraphics(); }
      return [canvas.width,canvas.height];
    },
    // The real controller resolves the boom and stair obstructions on every tick.
    walk() {
      if(walking)return;
      walking=true;
      hud.vista.active=false;
      document.querySelector<HTMLButtonElement>('#wa-east-btn')!.click();
      player.position.set(76,0,21);
      player.yaw=0;
      player.pitch=.08;
      camera.position.set(76.35,3.18,28.8);
      pass(32);
    },
    take(id:string,frames:number) {
      survey=id==='corner' ? streetEye : undefined;
      if(fieldViews[id]){
        if (!field) {
          field=true;
          hud.vista.active=false;
          document.querySelector<HTMLButtonElement>('#wa-deploy-btn')!.click();
        }
        const [x,z,yaw,pitch]=fieldViews[id];
        player.position.set(x,0,z);
        player.velocity.set(0,0,0);
        player.yaw=yaw;
        player.pitch=pitch;
        player.group.rotation.y=yaw;
        camera.position.set(x,2,z);
        pass(42);
      }else if(walking){
        const [x,z,angle,ticks]=id.split(',').map(Number);
        const from=player.position.clone(),start=player.yaw;
        for(let i=1;i<=ticks;i++){
          const t=i/ticks;
          player.position.set(from.x+(x-from.x)*t,0,from.z+(z-from.z)*t);
          player.yaw=start+(angle-start)*t;
          step(false);
        }
      }else{
        if(!shots[id]) throw Error('Unknown frame '+id);
        // Override only the local review instance, not the shared Vista data.
        Object.defineProperty(hud.vista,'shot',{configurable:true,value:shots[id]});
        pass(5);
      }
      const metrics=sample();
      const position=camera.position.toArray();
      const view=[...camera.quaternion.toArray(),camera.fov,camera.zoom];
      const image=canvas.toDataURL('image/png');
      const times:number[]=[];
      if(frames){
        const gl=renderer.getContext();
        gl.finish();
        for(let i=0;i<frames;i++) {
          const start=performance.now();
          sample();
          gl.finish(); // serialised CPU+GPU diagnostic, not a gameplay FPS estimate
          times.push(performance.now()-start);
        }
      }
      return {image,position,view,...metrics,times};
    },
  };
  Object.assign(window,{waReview:review});
}
