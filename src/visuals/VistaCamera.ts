import { MathUtils, type Group, type PerspectiveCamera } from 'three';
import { meadowHeight } from '../physics/MeadowReactions';

interface Frame {
  readonly position: readonly [number,number,number];
  readonly target: readonly [number,number,number];
  readonly fov: number;
  /** Ground coordinates and heading, in radians around +Y. */
  readonly traveller?: readonly [number,number,number];
}

export const titleFrame: Frame = {
  position:[-12,.74,-42], target:[-32,5.02,-40.6], fov:54, traveller:[-18.1,-43.1,1.84],
};

// Staging only. The live player and the encounter retain their world positions.
export const titleShots = {
  field: titleFrame,
  lake: {position:[-36.41,1.16,-12.3],target:[-44.09,4.56,-30.76],fov:56,traveller:[-37.5,-18.5,.64]},
  astra: {position:[-28.7,1.12,30],target:[-8.71,4.84,30.54],fov:54,traveller:[-23.03,31.65,-1.07]},
} as const satisfies Record<string,Frame>;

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
    far:{position:[20,22,-10], target:[-17,35,-31], fov:54} },
] as const satisfies readonly {name:string; near:Frame; far:Frame}[];

export const vistas = pairs.map(({name,near,far}) => ({
  near:{name,...near}, far:{name,...far},
}));

// The camera only stages the mesh. Never move the capsule, change yaw input
// or write the new position into the simulation while the title is mounted.
export function frameVista(camera: PerspectiveCamera, group: Group, shot: Frame, time = 0) {
  const narrow = 1 - MathUtils.smoothstep(camera.aspect,.58,1.55);
  camera.position.fromArray(shot.position);
  const title = shot === titleFrame || shot === titleShots.lake || shot === titleShots.astra;
  if (title) {
    const arc = Math.sin(time*.073);
    camera.position.x += .32*arc;
    camera.position.z += .24*arc;
    camera.position.y += .04*Math.sin(time*.12);
  }
  camera.fov = shot.fov + narrow*9;
  camera.lookAt(...shot.target);
  group.visible = !!shot.traveller;
  if (shot.traveller) {
    const [x,z,yaw] = shot.traveller;
    group.position.set(x,meadowHeight(x,z),z);
    group.rotation.y = yaw;
    // On tall windows pan toward the actor, retaining some negative
    // space on the side they face. Leave room below for the start buttons.
    const scale = Math.min(1,camera.aspect / 1.52);
    if (scale < 1) {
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
