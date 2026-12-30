import { MathUtils, Vector3, type Group, type PerspectiveCamera } from 'three';
import { focalLengthToFov, HERO_FOCAL_MM } from '../cinematic/Lens';
import { deck } from '../east/CourtPlan';
import { meadowHeight } from '../physics/MeadowReactions';

export interface Frame {
  readonly position: readonly [number,number,number];
  readonly target: readonly [number,number,number];
  readonly fov: number;
  /** A physical lens keeps its angle even when the window becomes narrow. */
  readonly fixedFov?: boolean;
  readonly surfaceY?: number;
  readonly seated?: boolean;
  readonly portraitFov?: number;
  /** Ground coordinates and heading, in radians around +Y. */
  readonly traveller?: readonly [number,number,number];
}

type VistaShot = Frame & { readonly name: string };
export function withVistaLens(shot: VistaShot, mm = HERO_FOCAL_MM): VistaShot {
  return {...shot, fov:focalLengthToFov(mm), fixedFov:true};
}

const feet = new Vector3();

export const titleFrame: Frame = {
  position:[-12,.74,-42], target:[-32,5.02,-40.6], fov:54, traveller:[-18.1,-43.1,1.84],
};

// Staging only. The live player and the encounter retain their world positions.
export const titleShots = {
  field: titleFrame,
  east: {position:[69,5.25,42],target:[71,9.2,9],fov:55,traveller:[72,23,-.23]},
  lake: {position:[-39.06,1.16,-12.3],target:[-46.74,4.56,-30.76],fov:56,traveller:[-40.15,-18.5,.64]},
  astra: {position:[-28.7,1.12,30],target:[-8.71,4.84,30.54],fov:54,traveller:[-23.03,31.65,-1.07]},
} as const satisfies Record<string,Frame>;

// The actor rests on the upper steel plate, 26 mm above the collision slab.
export const courtShot = {
  position:[121.75,71.9,5.15], target:[126,46.5,34], fov:focalLengthToFov(34.85), portraitFov:79,
  traveller:[deck.seatX,deck.edge,2.86], surfaceY:deck.y+.026, seated:true,
} as const satisfies Frame;

export const overlookShot = {
  position:[140.12,65.93,15.38], target:[184,37.75,89], fov:focalLengthToFov(28.27), portraitFov:68,
  traveller:[145.46,19.67,-2.62],surfaceY:deck.y+.02,
} as const satisfies Frame;

const pairs = [
  { name:'风过高原',
    near:{position:[-9,.80,-41], target:[-28.56,5.53,-45.16], fov:55, traveller:[-14.71,-40.61,.98]},
    far:{position:[-8,1.45,-40], target:[-43,15,-52], fov:59} },
  { name:'寒湖映天',
    // Hold the broken roofline above the waterfall and leave open water
    // on the right without looking through the pump housing.
    near:{position:[-37.93,1.23,-3.4], target:[-44.57,6.23,-21.44], fov:62, traveller:[-41.5,-9.1,-.45]},
    // Aim up the open inlet. The former sightline landed behind the pump
    // wheel and hid both the shallow shelf and the far reflection.
    far:{position:[-32.22,1.36,-4.68], target:[-42.5,4.99,-23], fov:65} },
  { name:'远山云海',
    near:{position:[-17,.82,-31], target:[-29.6,6,-46], fov:58, traveller:[-23.3,-34,.45]},
    far:{position:[20,22,-10], target:[-17,38,-27], fov:55} },
  { name:'树庭事务所',
    near:{position:[68,4,45], target:[76,10,7], fov:50, traveller:[76,22,0]},
    far:{position:[81.15,2.35,10.68], target:[84.72,1.1,13.84], fov:48} },
  { name:'倒悬街谷',
    near:{position:[97.5,1.95,22.7], target:[123,5.3,23.3], fov:56, traveller:[106,23,-1.57]},
    far:{position:[95,8,24], target:[125,10.5,22], fov:60} },
  { name:'逐云台地',
    near:{position:[169,15.5,-17], target:[172,16.3,-72], fov:58, traveller:[167.5,-24,0], surfaceY:13},
    far:{position:[170,2.7,28], target:[170,13,-18], fov:54} },
  { name:'光隙船坞',
    near:{position:[126,2.2,-25], target:[94,6,-26], fov:35, traveller:[95,-24.6,1.57], surfaceY:4.065},
    far:{position:[118,8.8,-24], target:[93,5.6,-29.8], fov:21} },
  { name:'白汀湾',
    near:{position:[163.3,14.32,-23], target:[199,25.4,99], fov:46, traveller:[163,-17.39,-3.02], surfaceY:13},
    far:{position:[125.2,3.4,21.1], target:[132.6,10.6,28.91], fov:62} },
  { name:'空中水庭',near:courtShot,
    far:{position:[121.9,57.5,15.8], target:[118,46.5,33.5], fov:45, portraitFov:73} },
] as const satisfies readonly {name:string; near:Frame; far:Frame}[];

export const vistas = pairs.map(({name,near,far}) => ({
  near:{name,...near}, far:{name,...far},
}));

// A second route through the same live scene. Keep the highland and
// eastern loop intact. Images, weather presets and save slots are not
// needed to switch pages, including underground.
const remnants = [
  { name:'白汀水堤', place:'白汀湾南侧 · 沿堤找检修梯',
    near:{position:[165.93,1.19,27.42],target:[170.24,8.59,55.3],fov:62,portraitFov:92,
      traveller:[169.86,36.17,-2.84],surfaceY:.025},
    far:{position:[164.57,2.15,29.41],target:[170,7.84,49],fov:69,portraitFov:97} },
  { name:'雾海花园', place:'空中水庭 · 顺黄线走到断梁',
    near:overlookShot,
    far:{position:[144.73,64.71,20.86],target:[195,35,92],fov:41,portraitFov:61} },
  { name:'灯下暗河', place:'检修院北坡 · 走下铁桥',
    near:{position:[51.38,-1.81,-14.95],target:[52.4,-4.98,-25.39],fov:67,portraitFov:79,
      traveller:[54.35,-20.24,.12],surfaceY:-5.28},
    far:{position:[50.86,-2.28,-14.63],target:[52.42,-4.31,-24.52],fov:62,portraitFov:80} },
  { name:'白晶洞深处', place:'检修院地下 · 沿暗河走进矿洞',
    near:{position:[56.53,-5.63,-30.59],target:[49.4,-4.63,-41.29],fov:62,portraitFov:81,
      traveller:[53.45,-35,.41],surfaceY:-7.16},
    far:{position:[52.55,-4.96,-36.99],target:[59.44,-4.67,-39.34],fov:63,portraitFov:77} },
  { name:'断晶天际', place:'旧城东口 · 按 Y 调至薄雾',
    near:{position:[129.14,.71,23.4],target:[186,20.31,24],fov:63,portraitFov:83,
      traveller:[137.57,22.12,-1.55],surfaceY:.04},
    far:{position:[134.97,.65,23.52],target:[193,26,19.39],fov:65,portraitFov:81} },
  { name:'雨过电车道', place:'旧城断桥 · 按 Y 调至阵雨',
    near:{position:[103.4,.84,24.1],target:[145,9.55,21.1],fov:59,portraitFov:75,
      traveller:[110.83,22.25,-1.48],surfaceY:.04},
    far:{position:[138.45,.98,24.3],target:[105,6.84,23],fov:62,portraitFov:80} },
] as const satisfies readonly {name:string; place:string; near:Frame; far:Frame}[];

export const ruinVistas = remnants.map(({name,place,near,far}) => ({
  place, near:{name,...near}, far:{name,...far},
}));

// The camera only stages the mesh. Never move the capsule, change yaw input
// or write the new position into the simulation while the title is mounted.
export function frameVista(camera: PerspectiveCamera, group: Group, shot: Frame, time = 0) {
  const narrow = 1 - MathUtils.smoothstep(camera.aspect,.58,1.55);
  camera.position.fromArray(shot.position);
  const title = shot === titleFrame || shot === titleShots.east || shot === titleShots.lake || shot === titleShots.astra;
  if (title) {
    const arc = Math.sin(time*.073);
    camera.position.x += .32*arc;
    camera.position.z += .24*arc;
    camera.position.y += .04*Math.sin(time*.12);
  }
  // Preserve both ends of the diagonal (operator and spillway) on phones.
  camera.fov = shot.fixedFov ? shot.fov
    : shot.portraitFov ? MathUtils.lerp(shot.fov,shot.portraitFov,1-MathUtils.smoothstep(camera.aspect,.42,1.4))
    : shot.fov + narrow*9;
  camera.lookAt(...shot.target);
  group.visible = !!shot.traveller;
  if (shot.traveller) {
    const [x,z,yaw] = shot.traveller;
    group.position.set(x,shot.surfaceY ?? meadowHeight(x,z),z);
    group.rotation.y = yaw;
    // On tall windows pan toward the actor, retaining some negative
    // space on the side they face. Leave room below for the start buttons.
    const scale = Math.min(1,camera.aspect / 1.52);
    if (scale < 1 && (!shot.seated || shot.fixedFov)) {
      const {x:cx,z:cz} = camera.position;
      const heading = Math.atan2(cx-x,cz-z);
      const look = Math.atan2(cx-shot.target[0],cz-shot.target[2]);
      const angle = heading-look;
      camera.rotateOnWorldAxis(camera.up, (1-scale)*Math.atan2(Math.sin(angle),Math.cos(angle)));
      if (title) camera.rotateX(-.245 * (1 - MathUtils.smoothstep(camera.aspect,1.1,1.52)));
    }
    if (shot.fixedFov) {
      // A narrower lens can crop the traveller's boots. Tilt just enough
      // to clear the navigation strip, keeping the authored eye point.
      camera.worldToLocal(feet.copy(group.position));
      const margin = Math.atan(.74 * Math.tan(camera.fov * Math.PI / 360));
      camera.rotateX(Math.min(0, Math.atan2(feet.y,-feet.z) + margin));
    }
  }
  camera.updateProjectionMatrix();
}
