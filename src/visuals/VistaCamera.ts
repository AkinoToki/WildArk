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
  position:[-12,.74,-42], target:[-32,3.92,-40.6], fov:51, traveller:[-18.1,-43.1,1.84],
};

const pairs = [
  { name:'风过高原',
    near:{position:[-9,.80,-41], target:[-28.56,4.69,-45.16], fov:53, traveller:[-14.71,-40.61,.98]},
    far:{position:[-8,1.45,-40], target:[-43,15,-52], fov:59} },
  { name:'寒湖映天',
    near:{position:[-39,.90,-3], target:[-42.65,5,-21], fov:54, traveller:[-41.5,-9.1,-.45]},
    far:{position:[-14,.96,4.6], target:[-28,8,-18], fov:59} },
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
  if (shot === titleFrame) {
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
      if (shot === titleFrame) camera.rotateX(-.22*narrow);
    }
  }
  camera.updateProjectionMatrix();
}
