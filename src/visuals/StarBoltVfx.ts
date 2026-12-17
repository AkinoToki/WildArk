import * as THREE from 'three';

type Point = [number, number, number];
const { sin, cos, PI } = Math;
const polar = (a:number, r:number, z:number): Point => [cos(a)*r, sin(a)*r, z];
const ink = new THREE.Color(0x002fa7), blue = new THREE.Color(0x216aff);
const ice = new THREE.Color(0x59dcff).multiplyScalar(1.6);
const pearl = new THREE.Color(0xe2f6ff).multiplyScalar(2.8);

// Flight and impact each use a single draw. Keep a dark blue edge so the
// pearl facets stay readable against clouds, even with bloom disabled.
function geometry(burst:boolean) {
  const xyz:number[] = [], rgba:number[] = [];
  function face(a:Point, b:Point, c:Point, ca:THREE.Color, cb:THREE.Color, cc:THREE.Color,
                first = 1, second = 1, third = 1) {
    xyz.push(...a,...b,...c);
    rgba.push(ca.r,ca.g,ca.b,first,cb.r,cb.g,cb.b,second,cc.r,cc.g,cc.b,third);
  }

  // Split iris on impact. The trailing threads spiral in the spaces
  // between the four points so the shot is legible along the flight axis.
  for (let i = 0; i < 4; i++) {
    const a = i * PI/2;
    function edge(t:number, side:number) {
      if (burst) return polar(a+t*1.32,.73+side*.052*sin(PI*t),-.12-.23*t);
      const turn = a+PI/4+t*2.45;
      const radius = .14+.22*sin(PI*t);
      return polar(turn,radius+side*.09*(1-t),-.04-t*(i%2 ? 1.93 : 2.68));
    }
    for (let j = 0; j < 12; j++) {
      const u = j/12, v = (j+1)/12;
      const start = 1-u, end = 1-v;
      const outer = i%2 ? ice : pearl;
      face(edge(u,-1),edge(u,1),edge(v,1),blue,outer,outer,start,start,end);
      face(edge(u,-1),edge(v,1),edge(v,-1),blue,outer,blue,start,end,end);
    }
    for (let j = 0; j < 3; j++) {
      const angle = a + .4 + .5*j;
      const r = burst ? .86 + .12*sin(i+j) : .33 + j*.042;
      const z = burst ? -.4 : -.55-.52*j;
      const tip = polar(angle, r+.08, z);
      const end = polar(angle, r+(burst ? .26 : -.06), z-(burst ? .3 : .4));
      const left = polar(angle-.1, r, z-.1), right = polar(angle+.1, r, z-.1);
      face(left,tip,right,blue,pearl,ice);
      face(left,right,end,blue,ice,pearl,1,1,.02);
    }
  }

  // The spear narrows to a four-pointed star seen from behind.
  const front:Point = [0,0,burst ? -.08 : .48], back:Point = [0,0,-.24];
  for (let i = 0; i < 8; i++) {
    const corner = (j:number, scale:number) =>
      polar(j*PI/4,(j%2 ? .089 : .47)*scale*(burst ? 1.92 : 1),burst ? -.07 : 0);
    const a = corner(i,1), b = corner(i+1,1), c = corner(i,.74), d = corner(i+1,.74);
    face(front,a,b,pearl,i%2 ? ice : ink,blue);
    face(a,b,c,blue,ink,ice);
    face(b,c,d,ink,ice,blue);
    face(back,c,d,pearl,i%2 ? pearl : ice,i%2 ? ice : blue);
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  shape.setAttribute('color',new THREE.Float32BufferAttribute(rgba,4));
  return shape;
}

export const boltShape = geometry(false);
export const impactShape = geometry(true);
