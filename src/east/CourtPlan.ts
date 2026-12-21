export const streetCrowns=[
  {x:136.1,z:8.3,w:13.4,d:12.8,floors:9,top:61.26,seed:.37},
  {x:119.7,z:37.5,w:11.8,d:13,floors:8,top:49.12,seed:.14},
] as const;

// Metres in the same frame as the street colliders. The lip overhangs
// the projecting storey bands so water clears the face below it.
const [upper,lower]=streetCrowns;
export const deck={
  y:upper.top+.4, inner:upper.x-upper.w/2, outer:124.4,
  rear:11.75, edge:14.65, seatX:125.72,
} as const;
// The torn jib points exactly between E and S. Walking diagonally from the
// anchor follows its centreline even without turning the gameplay camera.
export const jib={x:139.04,z:13.25,width:2.06,length:10.26,yaw:Math.PI/4} as const;
export function jibPoint(along:number,side=0,height=0):[number,number,number] {
  const {x,z}=jib;
  return [x+(along+side)*Math.SQRT1_2,deck.y+height,z+(along-side)*Math.SQRT1_2];
}

export const canal={
  x:116.6, floor:lower.top+.4, water:lower.top+.54, width:1.66,
  lip:lower.z-lower.d/2-.85, end:42.7, inlet:41.35, spout:lower.top+7.63,
} as const;
