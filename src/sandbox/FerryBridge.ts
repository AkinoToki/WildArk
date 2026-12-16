import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { cargoPaint, Finish, PaintedParts } from '../visuals/CargoCase';
import { reflectInLake } from '../visuals/LakeReflection';
import { LAKE } from './LakePlan';

const { x, y } = LAKE.hub;
const lip = LAKE.hub.z + 3.5, shore = 14.6, width = 2.8, thickness = .32;
const run = shore - lip, length = Math.hypot(run, y), sections = 6, span = length / sections;
const pitch = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.atan2(y, run));
const origin = new THREE.Vector3(x, y, lip);
const center = new THREE.Vector3(0, -thickness/2, length/2).applyQuaternion(pitch).add(origin);
const top = thickness/2;
const submerged = 2.04;

function buildSection() {
  const deck = new PaintedParts(), lamp = new PaintedParts();
  const rail = 0x405256, dark = 0x202f34, brass = 0xedae32;
  deck.bevel([width, .23, span-.006], [0,-.045,0], dark,.026);
  // Transverse planks, a short twin chevron and inset strips of grip tape.
  const tones = [0xbf996c,0xc6ad82,0xc4a47a,0xaf8f66,0xc8ae88,0xb5976b];
  const step = (span-.24)/tones.length;
  tones.forEach((tone,i) => {
    const z = (i-2.5)*step;
    deck.bevel([2.15, .09, step-.012], [0,top-.045,z], tone,.009,Finish.Timber);
    for (const s of [-1,1]) deck.cylinder(.022, .009,[s*.98,top,z],rail);
  });

  for (const s of [-1,1]) {
    deck.bevel([2.12,.09,.108], [0,top-.045,s*(span/2-.063)],rail,.011);
    deck.bevel([.301,.09,span-.012],[s*1.24,top-.045,0],rail,.012);
    deck.box([.038,.004,span-.04],[s*1.124,top+.002,0],brass);
    deck.box([.142,.005,1.21],[s*1.267,top+.003,.206],dark);
    for (let i=0; i<5; i++) {
      deck.add(new THREE.BoxGeometry(.157,.004,.102).rotateY(.58*s),
        [s*1.267,top+.007,.66-i*.226],brass);
    }
    deck.bevel([.047,.095,span-.39],[s*1.404,-.012,0],0x8faba6,.014);
    deck.bevel([.24,.17,.29],[s*1.253,top,-.729],dark,.024);
    deck.bevel([.212,.093,.207],[s*1.253,top+.125,-.729],rail,.012);
    lamp.box([.218,.066,.215],[s*1.253,top+.122,-.729],0xffffff);
    deck.box([.205,.032,.212],[s*1.253,top+.176,-.729],brass);
    deck.add(new THREE.BoxGeometry(.36,.004,.072).rotateY(-s*.53),
      [s*.145,top+.004,.31],0xffefbb);
  }
  const plates = new THREE.InstancedMesh(deck.merge(),cargoPaint(),sections);
  const lights = new THREE.InstancedMesh(lamp.merge(),new THREE.MeshBasicMaterial({
    color: new THREE.Color(3.4,1.72,.42)
  }),sections);
  plates.castShadow = plates.receiveShadow = true;
  return {plates, lights};
}

/** The rising leaves carry floating cargo as kinematic supports. Once seated,
 * they share one continuous slope so no moving part or seam affects traversal. */
export class FerryBridge {
  public readonly group = new THREE.Group();
  private readonly parts = buildSection();
  private readonly lifts: RAPIER.RigidBody[] = [];
  private readonly matrix = new THREE.Matrix4();
  private readonly at = new THREE.Vector3();
  private readonly offsets = new Float32Array(sections);
  private open = false;

  constructor(private readonly scene: THREE.Scene) {
    this.group.name = '寒湖升降栈桥';
    this.group.add(this.parts.plates,this.parts.lights);
    this.group.position.copy(center);
    this.group.quaternion.copy(pitch);
    reflectInLake(this.group);
    this.reset();
  }

  /** Called after clearDynamicWorld, which also releases temporary lift bodies. */
  reset(): void {
    this.open = this.group.visible = false;
    this.lifts.length = 0;
    this.offsets.fill(-submerged);
    if (!this.group.parent) this.scene.add(this.group);
  }

  update(physics: PhysicsWorld, restored: number, feet?: THREE.Vector3): void {
    if (this.open || restored <= 0) return;
    const world = physics.world;
    const {plates,lights} = this.parts;
    this.group.visible = true;
    for (let i = 0; i < sections; i++) {
      // Lift from the hub outwards. Apply the vertical stroke in the
      // sloping deck's local coordinates to keep the joints in register.
      const start = i*.62/(sections-1);
      const rise = THREE.MathUtils.smoothstep(restored,start,start+.38);
      const offset = submerged*(rise-1);
      const along = (i+.5)*span-length/2;
      this.matrix.makeTranslation(0,offset*run/length,along-offset*y/length);
      plates.setMatrixAt(i,this.matrix);
      lights.setMatrixAt(i,this.matrix);
      this.at.set(0,0,along).applyQuaternion(pitch).add(center);
      // The shore end is partly awash. Probe the high end of each panel.
      const contact = (i+.22)/sections;
      const nearSurface = y*(1-contact) - physics.waterBounds.surfaceY;
      if (nearSurface+this.offsets[i] < 0 && nearSurface+offset >= 0) {
        physics.callbacks.onWaterRipple?.(x,lip+run*contact,1.26);
      }
      this.offsets[i] = offset;
      if (restored < 1) {
        if (!this.lifts[i]) {
          const desc = RAPIER.RigidBodyDesc.kinematicPositionBased()
            .setTranslation(this.at.x,this.at.y-submerged,this.at.z).setRotation(pitch);
          const body = this.lifts[i] = world.createRigidBody(desc);
          world.createCollider(RAPIER.ColliderDesc.cuboid(width/2,top,span/2),body);
        }
        this.at.y += offset;
        this.lifts[i].setNextKinematicTranslation(this.at);
      }
    }
    plates.instanceMatrix.needsUpdate = lights.instanceMatrix.needsUpdate = true;
    plates.computeBoundingSphere();
    lights.computeBoundingSphere();

    // The player has a swept controller rather than a dynamic rigid body.
    // Lift feet directly, without applying impulses or pulling a glider down.
    if (feet && Math.abs(feet.x-x) <= width/2 && feet.z >= lip && feet.z <= shore) {
      const t = (feet.z-lip)/run;
      const i = Math.min(sections-1, Math.floor(t*sections));
      feet.y = Math.max(feet.y, y*(1-t) + this.offsets[i]);
    }
    if (restored >= 1) {
      for (const body of this.lifts) world.removeRigidBody(body);
      this.lifts.length = 0;
      physics.addStaticBox(center,new THREE.Vector3(width/2,top,length/2),this.group,
        this.group.name,['ClimbableWall'],pitch);
      world.updateSceneQueries();
      this.open = true;
    }
  }
}
