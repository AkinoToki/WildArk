import { MathUtils, type Group, type PerspectiveCamera } from 'three';
import { deck } from '../east/CourtPlan';
import { meadowHeight } from '../physics/MeadowReactions';

export interface Frame {
  readonly position: readonly [number,number,number];
  readonly target: readonly [number,number,number];
  readonly fov: number;
  readonly surfaceY?: number;
  readonly seated?: boolean;
  readonly portraitFov?: number;
  /** Ground coordinates and heading, in radians around +Y. */
  readonly traveller?: readonly [number,number,number];
}

export const titleFrame: Frame = {
  position:[-12,.74,-42], target:[-32,5.02,-40.6], fov:54, traveller:[-18.1,-43.1,1.84],
};

// Staging only. The live player and the encounter retain their world positions.
export const titleShots = {
  field: titleFrame,
  east: {position:[69,5.25,42],target:[71,9.2,9],fov:55,traveller:[72,23,-.23]},
  lake: {position:[-36.41,1.16,-12.3],target:[-44.09,4.56,-30.76],fov:56,traveller:[-37.5,-18.5,.64]},
  astra: {position:[-28.7,1.12,30],target:[-8.71,4.84,30.54],fov:54,traveller:[-23.03,31.65,-1.07]},
} as const satisfies Record<string,Frame>;

// The actor rests on the upper steel plate, 26 mm above the collision slab.
export const courtShot = {
  position:[121.75,71.9,5.15], target:[126,46.5,34], fov:38, portraitFov:79,
  traveller:[deck.seatX,deck.edge,2.86], surfaceY:deck.y+.026, seated:true,
} as const satisfies Frame;

export const overlookShot = {
  position:[140.12,65.93,15.38], target:[184,40.2,89], fov:46, portraitFov:68,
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
  camera.fov = shot.portraitFov ? MathUtils.lerp(shot.fov,shot.portraitFov,1-MathUtils.smoothstep(camera.aspect,.42,1.4))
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
    if (scale < 1 && !shot.seated) {
      const {x:cx,z:cz} = camera.position;
      const heading = Math.atan2(cx-x,cz-z);
      const look = Math.atan2(cx-shot.target[0],cz-shot.target[2]);
      const angle = heading-look;
      camera.rotateOnWorldAxis(camera.up, (1-scale)*Math.atan2(Math.sin(angle),Math.cos(angle)));
      if (title) camera.rotateX(-.245 * (1 - MathUtils.smoothstep(camera.aspect,1.1,1.52)));
    }
  }
  camera.updateProjectionMatrix();
}
