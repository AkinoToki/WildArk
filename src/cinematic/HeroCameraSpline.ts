import { CatmullRomCurve3, MathUtils, PerspectiveCamera, Vector3 } from 'three';
import type { VisitId } from './VisitTracker';
import { HERO_FOCAL_MM, focalLengthToFov } from './Lens';

type Triple = [number,number,number];
export interface HeroCameraSpline {
  durationSec:number;
  eyeSpline:Triple[];
  lookAtSpline:Triple[];
  /** Survey position and heading of the ledge, relative to the landmark. */
  ledge:Triple;
  bearing:number;
  frame:'maple'|'fir'|'truss'|'stone'|'cable';
  light:'morning'|'sunset'|'alpine'|'storm'|'mine';
}

// Each dolly travels in metres across a real overlook, with a small rise
// above the near edge. The aim moves separately, keeping the horizon steady.
function path(distance:number, lift:number, angle:number, pan:number, tilt:number,
              slide:number, rise:number, frame:HeroCameraSpline['frame'],
              light:HeroCameraSpline['light']):HeroCameraSpline {
  const bearing=angle+pan;
  const x=distance*Math.sin(angle), z=distance*Math.cos(angle);
  const right=Math.cos(bearing), back=Math.sin(bearing);
  const at=(dx:number,y:number,dz:number):Triple=>
    [x+right*dx+back*dz,lift+y,z-back*dx+right*dz];
  return {
    durationSec:4.2, ledge:[x,lift,z], bearing,frame,light,
    eyeSpline:[at(-slide*.86,1.78-rise,.92),at(-slide*.37,1.74-rise*.25,.39),
      at(slide*.32,1.79+rise*.22,-.29),at(slide*.78,1.82+rise*.52,-.82)],
    lookAtSpline:[at(-slide*1.44,1.76+distance*(tilt-.017),-distance),
      at(-slide*.19,1.76+distance*tilt,-distance),
      at(slide*.57,1.76+distance*(tilt+.006),-distance)],
  };
}

export const HERO_PATHS:Record<VisitId,HeroCameraSpline> = {
  frostlake:   path(120,  3.6, -.27,.251,.132, .95,.42,'fir',   'morning'),
  outpost07:   path(211,  8.4,  .34,.289,.159,-.81,.4,'truss', 'alpine'),
  maplevale:   path( 89,  5.2, -.32,.245,.159, .85,.28,'maple','sunset'),
  highlands:   path(178, 23.0,  .18,.302,.141,-.88,.56,'stone','alpine'),
  quarry04:    path(165,  7.6, -.28,.189,.135, .75,.37,'cable','sunset'),
  singularity: path(191,  9.0,  .19,.304,.144,-.75,.54,'stone','storm'),
  whitecove:   path(234,  6.1, -.22,.315,.122, .88,.39,'maple','morning'),
  skyPlus:     path( 74,  0,    .07,.253,.144, .7,.28,'cable','alpine'),
  deepMine04:  path( 74,  0,   -.12,.223,.151,-.7,.33,'truss','mine'),
};

export const CINEMA_ASPECT=21/9;
export function matte(aspect:number) {
  const width=Math.min(1,CINEMA_ASPECT/aspect), height=Math.min(1,aspect/CINEMA_ASPECT);
  return {width,height,side:(1-width)*.5,band:(1-height)*.5};
}
export function envelope(t:number) {
  const smooth=MathUtils.smoothstep;
  return {
    blend:smooth(t,0,.5)*(1-smooth(t,3.5,4.2)),
    title:smooth(t,.54,1.27)*(1-smooth(t,3.5,3.95)),
    move:smooth(t,0,4.2),
  };
}

const curve=(points:Triple[])=>new CatmullRomCurve3(points.map(p=>new Vector3(...p)));
export class HeroCamera {
  readonly camera=new PerspectiveCamera(focalLengthToFov(HERO_FOCAL_MM),16/9,.1,1600);
  private readonly eye;
  private readonly target;
  private readonly point=new Vector3();
  constructor(path:HeroCameraSpline) {
    this.eye=curve(path.eyeSpline);
    this.target=curve(path.lookAtSpline);
  }
  sample(t:number,aspect:number,steady=false) {
    const {camera}=this;
    camera.aspect=aspect;
    // Match the 16:9 negative behind the 21:9 gate, including ultrawide
    // monitors. Zoom compensates only for the viewport, never for camera motion.
    camera.zoom=Math.min(aspect,CINEMA_ASPECT)/(16/9);
    camera.updateProjectionMatrix();
    const u=steady ? .5 : envelope(t).move;
    this.eye.getPoint(u,camera.position);
    camera.lookAt(this.target.getPoint(u,this.point));
    camera.updateMatrixWorld();
    return camera;
  }
}
