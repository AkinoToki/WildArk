import { silt } from '../recovery/sim/lakeChannel';

// A little narrower under the stall, wide enough for a gleam from the road.
// x, z, wet half-width. Distances are measured along the bed from the intake.
const bends = [
  [-14.42,5,.36],[-12.05,5,.39],[-10,5.36,.41],[-8.02,5.63,.38],
  [-7.15,6.01,.45],[-6.44,6.66,.49],[-5.86,7.55,.51],[-5.71,8.22,.57],
  [-5.95,10.65,.58],[-5.98,11.92,.53],[-6.30,12.95,.51],
  [-6.78,14.55,.50],[-6.92,15.74,.54],[-7.45,17.22,.56],[-8.05,18.63,.52],
];
let length = 0;
export const course = bends.map(([x,z,r],i) => {
  const [px,pz] = bends[Math.max(i-1,0)], [nx,nz] = bends[Math.min(i+1,bends.length-1)];
  length += Math.hypot(x-px,z-pz);
  const run = Math.hypot(nx-px,nz-pz);
  return {x,z,r,d:length,dx:(nz-pz)/run,dz:(px-nx)/run};
});
export const bedLength = length;
export const soilStart = length - .9;
export const inlet = course[1].d;

export function distanceOnBed(pos: {x:number;z:number}) {
  let best = Infinity, d = 0;
  for (let i=1;i<course.length;i++) {
    const a=course[i-1], b=course[i];
    const dx=b.x-a.x, dz=b.z-a.z;
    const t=Math.max(0,Math.min(1,((pos.x-a.x)*dx+(pos.z-a.z)*dz)/(dx*dx+dz*dz)));
    const distance=Math.hypot(pos.x-a.x-dx*t,pos.z-a.z-dz*t);
    if (distance<best) {
      best=distance;
      d=a.d+(b.d-a.d)*t;
    }
  }
  return d;
}

// Sample only when scattering plants. Consume the original random sequence
// even where the bed has scoured the grass away.
export function bankGrowth(x:number,z:number) {
  if (x < -13 || x > -3.8 || z < 3.2 || z > 24.7) return 1;
  let edge=(Math.hypot((x-silt.x)/silt.rx,(z-silt.z)/silt.rz)-1)*silt.rz;
  for (let i=1;i<course.length;i++) {
    const a=course[i-1], b=course[i];
    const dx=b.x-a.x, dz=b.z-a.z;
    const t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz)));
    edge=Math.min(edge,Math.hypot(x-a.x-dx*t,z-a.z-dz*t)-(a.r+(b.r-a.r)*t)-.29);
  }
  return Math.min(1,Math.max(.02,(edge+.02)*1.64));
}
