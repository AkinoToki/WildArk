import * as T from 'three';
import { getRegion } from '../world/WorldRegistry';
import type { Landmarks } from '../world/Landmarks';
import { envelope, HERO_PATHS, HeroCamera, matte } from './HeroCameraSpline';
import { VisitTracker, VISIT_IDS, type VisitId } from './VisitTracker';
import { lookout, traveller } from './Lookout';
import { surveyLandscape } from './SurveyLandscape';
import './showcase.css';

const hidden={
  skyPlus:{code:'SKY+',nameZh:'浮空残骸',nameEn:'SKYBORNE RELIC',elevationM:142,anchor:[-380,14,214]},
  deepMine04:{code:'DEPTH 04',nameZh:'深井初见台',nameEn:'QUARRY GALLERY',elevationM:-12,anchor:[490,-12,-144]},
};
export function titleFor(id:VisitId) {
  const spec=id==='skyPlus'||id==='deepMine04'?hidden[id]:getRegion(id);
  const [x,,z]=spec.anchor;
  return {
    id, code:spec.code, nameZh:spec.nameZh, nameEn:spec.nameEn,
    elevation:(spec.elevationM>=0?'+':'')+spec.elevationM.toFixed(1)+'M',
    coordinates:(x<0?'S ':'N ')+Math.abs(x)+'°  '+(z<0?'W ':'E ')+Math.abs(z)+'°',
  };
}

// Own only the shot's objects. Cloned actors keep the field's textures, and
// their skeletons are reused throughout the session, including distant replays.
function disposeShot(scene:T.Scene) {
  const materials=new Set<T.Material>();
  scene.traverse(node=>{
    if(node instanceof T.DirectionalLight) node.shadow.dispose();
    if(!(node instanceof T.Mesh)) return;
    node.geometry.dispose();
    materials.add(node.material);
  });
  materials.forEach(m=>{
    if(m instanceof T.ShaderMaterial) m.uniforms.uField?.value.dispose();
    m.dispose();
  });
  scene.clear();
}

interface Take {
  id:VisitId;
  scene:T.Scene;
  lens:HeroCamera;
  clock:T.IUniform<number>;
  captured:boolean;
}

export class RegionShowcase {
  readonly visits=new VisitTracker();
  private take?:Take;
  private readonly overlay=document.createElement('section');
  private readonly plate=document.createElement('canvas');
  private readonly pair=new T.Group();
  private rabbit?:T.Object3D;
  private admin?:T.Object3D;
  private skip=false;
  private failure=false;
  private get root(){return this.overlay.style;}
  get active(){return !!this.take;}
  get ready(){return !!this.rabbit && !!this.admin && !this.failure;}
  get current(){return this.take?.id;}
  get seconds(){return this.take?.clock.value??0;}

  constructor(private readonly skyline:Landmarks,private readonly renderer:T.WebGLRenderer,
              private readonly clearInput:()=>void) {
    const overlay=this.overlay;
    overlay.className='wa-showcase';
    overlay.setAttribute('aria-label','首访影像');
    overlay.hidden=true;
    overlay.innerHTML=`<div class="wa-film-gate">
      <div class="wa-film-copy" role="status">
        <div class="wa-film-meta"><i></i><span></span></div>
        <h1></h1><div class="wa-film-caption"><b></b><span></span></div>
      </div></div>
      <button type="button" aria-label="跳过首访影像"><kbd>SPACE</kbd> / <kbd>ESC</kbd>　跳过</button>`;
    overlay.prepend(this.plate);
    document.body.append(overlay);
    overlay.querySelector('button')!.onclick=()=>{this.skip=true;};
    // Intercept before InputManager and all the independent menu shortcuts.
    // In particular, Space must never also jump on the first gameplay tick.
    const capture=(e:Event)=>{
      if(!this.active) return;
      if(e instanceof KeyboardEvent) {
        if(e.type==='keydown' && (e.code==='Space'||e.code==='Escape')) this.skip=true;
        if(e.altKey||e.metaKey||e.ctrlKey) return;
        e.preventDefault();
      } else if(e.target instanceof Node && overlay.contains(e.target)) return;
      else if(document.pointerLockElement && e instanceof MouseEvent && e.type==='mousedown' && e.button===0)
        this.skip=true;
      e.stopImmediatePropagation();
    };
    for(const key of ['keydown','keyup','mousedown','mouseup','mousemove','wheel','pointerdown','pointerup'])
      window.addEventListener(key,capture,true);
    this.renderer.domElement.addEventListener('webglcontextlost',()=>this.finish());
  }

  setActor(asset:T.Object3D,rabbit:boolean) {
    // The original asset must still reach the field rig if cloning ever fails.
    try {
      if(rabbit) this.rabbit=traveller(asset,true);
      else this.admin=traveller(asset,false);
    } catch(error) {
      this.failure=true;
      console.warn('Survey actors unavailable',error);
      return;
    }
    if(this.rabbit&&this.admin) this.pair.clear().add(this.rabbit,this.admin);
  }

  entries() {
    return VISIT_IDS.map(id=>({...titleFor(id),unlocked:this.visits.has(id)}));
  }

  arrive(id:VisitId|undefined,safe:boolean) {
    const next=this.visits.update(id,safe && !this.active && this.ready);
    return !!next && this.begin(next,false);
  }

  replay(id:VisitId) {
    return this.visits.has(id) && this.begin(id,true);
  }

  private begin(id:VisitId,replay:boolean) {
    if(this.active || !this.ready) return false;
    const scene=new T.Scene(),clock={value:0};
    try {
      surveyLandscape(scene,id,this.skyline,clock);
      scene.add(lookout(id,this.pair));
      const lens=new HeroCamera(HERO_PATHS[id]);
      const info=titleFor(id);
      this.overlay.querySelector('.wa-film-meta span')!.textContent=
        info.code+'  //  ELEV '+info.elevation+'  //  '+info.coordinates;
      this.overlay.querySelector('h1')!.textContent=info.nameZh;
      this.overlay.querySelector('.wa-film-caption span')!.textContent=info.nameEn;
      if(!this.visits.start(id,replay)) {
        this.pair.removeFromParent();
        disposeShot(scene);
        return false;
      }
      this.take={id,scene,lens,clock,captured:false};
      this.clearInput();
      this.skip=false;
      return true;
    } catch(error) {
      this.pair.removeFromParent();
      disposeShot(scene);
      this.failure=true;
      console.warn('Skipping unavailable survey camera',error);
      return false;
    }
  }

  /** Freeze simulation during the cutaway. One still of the actual gameplay
   * camera bridges the two dolly ends without a long flight through buildings.
   * No extra WebGL context, depth capture or second per-frame render. */
  frame(dt:number,aspect:number,paint:boolean,steady:boolean,drawField:()=>void) {
    const take=this.take;
    if(!take) return;
    if(this.skip || take.clock.value+dt>=HERO_PATHS[take.id].durationSec) {
      this.finish();
      drawField();
      return;
    }
    const oldExposure=this.renderer.toneMappingExposure;
    try {
      take.clock.value+=dt;
      if(!paint) return;
      if(!take.captured) {
        if(take.clock.value<.5) {
          drawField();
          const source=this.renderer.domElement;
          this.plate.width=source.width;
          this.plate.height=source.height;
          this.plate.getContext('2d')!.drawImage(source,0,0);
        }
        take.captured=true;
        this.overlay.dataset.region=take.id;
        document.body.classList.add('wa-showing');
        this.overlay.hidden=false;
      }
      const t=take.clock.value;
      const {blend,title}=envelope(t), crop=matte(aspect);
      const camera=take.lens.sample(t,aspect,steady);
      const inset=(v:number)=>v*100*blend+'%';
      this.root.setProperty('--film-y',inset(crop.band));
      this.root.setProperty('--film-x',inset(crop.side));
      this.root.setProperty('--film-alpha',String(title));
      this.root.setProperty('--film-track',(.055+.13*(1-title))+'em');
      this.plate.style.opacity=String(1-blend);
      this.plate.style.transform='scale('+(1+(steady?0:.048*blend))+')';
      this.renderer.toneMappingExposure=1.03;
      this.renderer.render(take.scene,camera);
    } catch(error) {
      console.warn('Returning from unavailable survey camera',error);
      this.finish();
      this.renderer.toneMappingExposure=oldExposure;
      drawField();
    } finally {
      this.renderer.toneMappingExposure=oldExposure;
    }
  }

  private finish() {
    if(!this.take)return;
    const take=this.take;
    this.take=undefined;
    this.overlay.hidden=true;
    document.body.classList.remove('wa-showing');
    this.clearInput();
    this.pair.removeFromParent();
    disposeShot(take.scene);
    this.plate.width=this.plate.height=1;
  }
}
