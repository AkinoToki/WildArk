import * as THREE from 'three';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';
import { LAKE } from '../sandbox/LakePlan';
import { cargoPaint, Finish, PaintedParts } from './CargoCase';
import { reflectInLake } from './LakeReflection';

const ink = 0x152132, rubber = 0x293644, slate = 0x526977;
const ivory = 0xe1e7e5, gold = 0xf6bd28, copper = 0xca7644, patina = 0x4e9488;
const { PI, cos, sin } = Math;
const idle = new THREE.Color(1.85,.79,.076), live = new THREE.Color(.035,1.72,2.23);

function band(r: number, width: number, start = 0, span = PI*2) {
  return new THREE.RingGeometry(r-width, r, Math.ceil(48*span/(2*PI)), 1, start, span);
}

// An enamel number plate with an inset luminous Roman numeral. The same mark
// appears on the buoy, fixed axle and climbable faces, readable without text.
function plate(metal: PaintedParts, light: PaintedParts, n: number, y: number, z: number, h: number) {
  const width = (.57 + .25*n)*h;
  metal.bevel([width+.07,h+.07,.066],[0,y,z-.04],ivory,.025);
  metal.bevel([width,h,.045],[0,y,z],ink,.02);
  for (let i=0;i<n;i++) {
    const x = (i-(n-1)/2)*.245*h;
    light.box([h*.127,.63*h,.018],[x,y,z+.028],0xffffff);
  }
}

function attach(group: THREE.Group, metal: PaintedParts, bulbs: PaintedParts,
                finish: THREE.MeshStandardMaterial, signal: THREE.MeshBasicMaterial) {
  group.add(metal.mesh(finish), new THREE.Mesh(bulbs.merge(),signal));
  reflectInLake(group);
}

function buoy(finish: THREE.MeshStandardMaterial, signal: THREE.MeshBasicMaterial) {
  const { x, y, z, radius } = LAKE.ring;
  const root = new THREE.Group();
  root.name = 'I · Mooring';
  root.position.set(x,y,z);
  const floats = new PaintedParts(), lamps = new PaintedParts();
  // Four pontoons with broad diagonal gaps for drifting crates. Only the
  // continuous light trace crosses these gaps, remaining flush with the water.
  lamps.add(band(radius,.065).rotateX(-PI/2),[0,.078,0],0xffffff);
  for (let i=0;i<4;i++) {
    const facing = PI/2*i;
    const arc = .62;
    floats.turn = lamps.turn = facing;
    const rail = new THREE.TorusGeometry(radius+.13,.13,8,10,arc)
      .rotateZ(-PI/2-arc/2).rotateX(-PI/2);
    floats.add(rail,[0,.025,0],ivory,0,Finish.Enamel);
    lamps.add(band(radius+.17,.08,-PI/2-arc/2,arc).rotateX(-PI/2),[0,.158,0],0xffffff);
    for (const s of [-1,1]) {
      floats.turn = facing + s*arc/2;
      floats.bevel([.16,.32,.36],[0,.024,radius+.13],rubber,.04);
      floats.box([.17,.035,.183],[0,.186,radius+.13],copper);
    }
    floats.turn = facing;
    floats.bevel([.69,.25,.39],[0,.09,radius+.19],gold,.057);
    floats.bevel([.54,.18,.41],[0,-.034,radius+.19],ink,.04);
    plate(floats,lamps,1,.33,radius+.4,.56);
    // Back the plaque with a dark saddle visible from the inside.
    floats.bevel([.42,.38,.18],[0,.30,radius+.26],slate,.034);
  }
  attach(root,floats,lamps,finish,signal);
  return root;
}

function wheel(finish: THREE.MeshStandardMaterial, signal: THREE.MeshBasicMaterial) {
  const root = new THREE.Group(), casework = new PaintedParts(), paddles = new PaintedParts();
  const lights = new PaintedParts();
  const r = LAKE.wheel.radius;
  root.name = 'II · Pump wheel';
  // The fixed machinery fills the area behind the rotor. Its enclosed rear
  // casing takes the same impact as a paddle, irrespective of rotor angle.
  casework.bevel([r*2,r*2,.79],[0,0,-.375],rubber,.16);
  casework.bevel([r*2-.14,r*2-.12,.24],[0,0,-.66],slate,.08);
  casework.bevel([3.25,.48,1.44],[0,-1.86,0],ink,.085);
  for (const sign of [-1,1]) {
    casework.bevel([.33,3.73,.87],[sign*(r-.17),-.12,-.344],ivory,.05);
    casework.bevel([.32,.55,.9],[sign*(r-.17),.44,-.345],gold,.04);
    casework.cylinder(.11,2.91,[sign*1.36,.08,-.73],patina);
    for (const y of [-1.37,1.37]) {
      casework.bevel([.58,.6,.55],[sign*1.47,y,.032],gold,.046);
      casework.box([.32,.33,.055],[sign*1.47,y,.31],ink,PI/4);
      lights.box([.143,.143,.059],[sign*1.47,y,.325],0xffffff,PI/4);
    }
  }
  // Forward and aft copper hoops hold twelve timber scoops. Each scoop has a
  // contrasting leading lip so gradual braking can be read even at a distance.
  for (const z of [.14,.51]) {
    paddles.add(new THREE.TorusGeometry(r-.24,.082,6,40),[0,0,z],copper,0,Finish.Steel);
  }
  for (let i=0;i<12;i++) {
    const a = i*PI/6;
    const radial = (geometry: THREE.BufferGeometry, distance: number, z: number, tint: number, surface = Finish.Steel) =>
      paddles.add(geometry,[distance*cos(a),distance*sin(a),z],tint,a,surface);
    if (i%2 === 0) {
      radial(new THREE.BoxGeometry(1.26,.19,.23),.92,.33,slate);
      radial(new THREE.BoxGeometry(.86,.084,.045),.94,.47,ivory);
    }
    radial(new THREE.BoxGeometry(.46,.105,.5).rotateZ(-.29),r-.27,.322,i%3 ? 0x985634 : 0xcb844b,Finish.Timber);
    radial(new THREE.BoxGeometry(.12,.192,.553),r-.093,.32,i%3 ? ivory : gold);
    radial(new THREE.CylinderGeometry(.053,.053,.055,6).rotateX(PI/2),r-.24,.61,ink);
  }
  const rotor = paddles.mesh(finish);
  rotor.name = 'Waterwheel rotor';
  root.add(rotor);
  function axle(radius: number, thickness: number, z: number, tint: number) {
    casework.add(new THREE.CylinderGeometry(radius,radius,thickness,28).rotateX(PI/2),[0,0,z],tint,0,Finish.Enamel);
  }
  axle(.63,.38,.406,ink);
  axle(.56,.086,.613,copper);
  axle(.42,.23,.613,rubber);
  lights.add(band(.515,.057),[0,0,.662],0xffffff);
  plate(casework,lights,2,0,.749,.504);
  casework.turn = lights.turn = PI;
  plate(casework,lights,2,0,.80,.77);
  attach(root,casework,lights,finish,signal);
  return { root, rotor };
}

function tower(finish: THREE.MeshStandardMaterial, signal: THREE.MeshBasicMaterial) {
  const { width, y: height } = LAKE.tower;
  const deck = height/2, side = width/2;
  const root = new THREE.Group(), shell = new PaintedParts(), lights = new PaintedParts();
  root.name = 'III · Pressure column';
  shell.bevel([width-.1,height-.21,width-.1],[0,-.105,0],slate,.082);
  shell.bevel([width,.32,width],[0,deck-.259,0],ink,.047);
  shell.bevel([width,.096,width],[0,deck-.109,0],0x87999f,.022);
  shell.bevel([width,.62,width],[0,-deck+.31,0],0x314748,.054);
  for (let i=0;i<4;i++) {
    shell.turn = lights.turn = i*PI/2;
    const face = side-.068;
    shell.bevel([2.86,3.53,.105],[0,.14,face],0xb6c5c2,.043,Finish.Enamel);
    shell.box([1.62,3.52,.083],[0,.14,face+.035],rubber);
    for (const s of [-1,1]) {
      shell.bevel([.16,3.52,.12],[s*1.062,.14,face],s>0 ? copper : patina,.036);
      shell.bevel([.34,3.57,.17],[s*1.65,.118,face-.021],ink,.038);
      shell.box([.19,1.01,.045],[s*1.65,1.33,side-.012],gold);
      for (const y of [-1.42,.19,1.76]) {
        shell.box([.26,.12,.08],[s*1.062,y,side-.023],slate);
      }
      lights.box([.84,.068,.025],[s*1.21,deck-.23,side],0xffffff);
      for (const y of [-.94,-.45]) {
        shell.box([.674,.164,.034],[s*.255,y,side+.018],gold,-s*.56);
      }
    }
    shell.box([.68,.042,.49],[0,deck-.042,1.53],ink);
    for (const s of [-1,1]) {
      shell.box([.11,.025,.15],[s*.21,deck-.019,1.75],gold);
    }
    shell.bevel([.44,.05,.44],[1.46,deck-.037,1.46],rubber,.015);
    shell.cylinder(.105,.052,[1.46,deck-.026,1.46],copper);
    plate(shell,lights,3,.86,side+.02,.94);
  }

  // Only the last few millimetres are raised, keeping the plate on the top
  // plane of the actual Rapier surface that supports a landing.
  shell.turn = lights.turn = 0;
  shell.add(new THREE.CylinderGeometry(1.61,1.63,.062,40),[0,deck-.031,0],ink);
  shell.add(band(1.57,.11).rotateX(-PI/2),[0,deck+.004,0],gold);
  lights.add(band(1.35,.104).rotateX(-PI/2),[0,deck+.006,0],0xffffff);
  lights.add(band(.86,.059,PI/4,2*PI).rotateX(-PI/2),[0,deck+.006,0],0xffffff);
  for (let i=0;i<4;i++) {
    lights.turn = i*PI/2;
    lights.box([.10,.018,.21],[0,deck+.006,1.07],0xffffff);
  }
  lights.turn = 0;
  for (const x of [-.30,0,.30]) lights.box([.16,.012,.84],[x,deck+.004,0],0xffffff);
  attach(root,shell,lights,finish,signal);
  return root;
}

/** The floating collar is an open sensor. Only the pump housing and climbable
 * column need fixed bodies. Reuse the same painted geometry after a reset. */
export class LakeMachinery {
  private readonly signals = [0,1,2].map(() => new THREE.MeshBasicMaterial());
  private readonly ring: THREE.Group;
  private readonly pump;
  private readonly column: THREE.Group;
  private lastTime = 0;

  constructor(scene: THREE.Scene) {
    const finish = cargoPaint();
    this.ring = buoy(finish,this.signals[0]);
    this.pump = wheel(finish,this.signals[1]);
    this.column = tower(finish,this.signals[2]);
    scene.add(this.ring);
  }

  mount(physics: PhysicsWorld): SandboxBody {
    const { wheel, tower } = LAKE;
    this.lastTime = 0;
    this.pump.rotor.rotation.z = 0;
    this.update(0,[0,0,0]);
    physics.addStaticBox(new THREE.Vector3(tower.x,tower.y/2,tower.z),
      new THREE.Vector3(tower.width/2,tower.y/2,tower.width/2),this.column,'寒湖泵塔',['ClimbableWall']);
    // Keep the body origin on the axle for casts and FX. Extend only the
    // collider down to the submerged plinth, without raising the top surface.
    const halfHeight = (wheel.y + wheel.radius) / 2;
    const pump = physics.addStaticBox(new THREE.Vector3(wheel.x,wheel.y,wheel.z),
      new THREE.Vector3(wheel.radius,halfHeight,.78),this.pump.root,'寒湖水轮',['Mechanical','Freezable']);
    pump.collider.setTranslationWrtParent({x:0, y:halfHeight-wheel.y, z:0});
    return pump;
  }

  update(time: number, levels: readonly number[]): void {
    const dt = THREE.MathUtils.clamp(time-this.lastTime,0,.1);
    this.lastTime = time;
    this.pump.rotor.rotation.z -= dt * .94 * (1-levels[1]);
    this.ring.position.y = LAKE.ring.y + .065 + .026*sin(time*1.91);
    this.ring.rotation.x = .009*sin(time*1.66);
    this.ring.rotation.z = .008*cos(time*1.47);
    for (let i=0;i<3;i++) {
      const level = levels[i];
      const pulse = .93 + .23*sin(2.8*time-1.2*i);
      const flare = 1.45 * sin(PI*level);
      this.signals[i].color.copy(idle).lerp(live,level).multiplyScalar(pulse*(1-.2*level)+.28*level+flare);
    }
  }
}
