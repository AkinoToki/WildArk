import * as T from 'three';

type Armour = T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;

function joint(scene: T.Group, name: string) {
  const bone = scene.getObjectByName(name);
  if (!(bone instanceof T.Bone)) throw new Error('Missing guard joint ' + name);
  return bone;
}

function outfit(scene: T.Group, name: string) {
  const part = scene.getObjectByName(name);
  if (!(part instanceof T.Mesh) || !(part.material instanceof T.MeshStandardMaterial) || !part.material.map) {
    throw new Error('Missing guard mesh or atlas ' + name);
  }
  part.castShadow = part.receiveShadow = true;
  const paint = part.material;
  paint.customProgramCacheKey = () => 'field-armour';
  paint.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      vec3 eye = normalize(vViewPosition);
      float edge = pow(1.-clamp(dot(eye,normal),0.,1.),2.);
      totalEmissiveRadiance *= .15 + edge * 1.2;
      // Use the painted red visor and cold white shield lamp as the emitters.
      float red = smoothstep(.085,.34,diffuseColor.r-max(diffuseColor.g,diffuseColor.b));
      float lens = smoothstep(.55,.92,diffuseColor.b);
      totalEmissiveRadiance += diffuseColor.rgb*(red*1.8+lens*.85);
      #if NUM_HEMI_LIGHTS > 0
        float sky = smoothstep(-.45,.95,dot(reflect(-eye,normal),hemisphereLights[0].direction));
        totalEmissiveRadiance += hemisphereLights[0].skyColor * (.3*diffuseColor.rgb +
          diffuse*(.012+.024*sky+.045*edge));
      #endif
      totalEmissiveRadiance += diffuse*max(0.,diffuse.b-diffuse.r)*(.135+.22*edge);
    `);
  };
  return part as Armour;
}

// FK up to the hips only. Targets are in metres relative to the feet, so a
// turning or thrown rigid body never introduces world rotation into the IK.
function frame(bone: T.Bone, pos: T.Vector3, parent: T.Quaternion) {
  pos.copy(bone.position);
  parent.identity();
  for (let p=bone.parent; p instanceof T.Bone; p=p.parent) {
    pos.applyQuaternion(p.quaternion).add(p.position);
    parent.premultiply(p.quaternion);
  }
}

const start = new T.Vector3(), axis = new T.Vector3(), bend = new T.Vector3();
const parentQ = new T.Quaternion(), endQ = new T.Quaternion(), aimQ = new T.Quaternion();
const target = new T.Vector3(), rotation = new T.Euler();

/** Two links, with elbows bent out and knees forward. Preserve the FBX
 * joint rolls and leave the ankles level throughout the weighted stride. */
class Limb {
  private readonly upper: T.Bone;
  private readonly lower: T.Bone;
  readonly end: T.Bone;
  private readonly a: number;
  private readonly b: number;
  private readonly upperBind: T.Quaternion;
  private readonly lowerBind: T.Quaternion;
  private readonly endBind: T.Quaternion;
  private readonly first: T.Vector3;
  private readonly second: T.Vector3;
  private readonly pole: T.Vector3;
  readonly origin = new T.Vector3();

  constructor(scene: T.Group, side: 'Left'|'Right', leg = false) {
    this.upper = joint(scene,side+(leg?'UpLeg':'Arm'));
    this.lower = joint(scene,side+(leg?'Leg':'ForeArm'));
    this.end = joint(scene,side+(leg?'Foot':'Hand'));
    this.a = this.lower.position.length();
    this.b = this.end.position.length();
    frame(this.upper,start,parentQ);
    this.upperBind = parentQ.clone().multiply(this.upper.quaternion);
    this.lowerBind = this.upperBind.clone().multiply(this.lower.quaternion);
    this.endBind = this.lowerBind.clone().multiply(this.end.quaternion);
    this.first = this.lower.position.clone().normalize().applyQuaternion(this.upperBind);
    this.second = this.end.position.clone().normalize().applyQuaternion(this.lowerBind);
    const sign = side==='Left' ? 1 : -1;
    this.pole = leg ? new T.Vector3(sign*.15,0,1) : new T.Vector3(sign,-.56,-.2);
    frame(this.end,this.origin,parentQ);
  }

  solve(x: number, y: number, z: number, prop?: T.Mesh, pitch=0, yaw=0, roll=0) {
    frame(this.upper,start,parentQ);
    axis.set(x,y,z).sub(start);
    const d = T.MathUtils.clamp(axis.length(), Math.abs(this.a-this.b)+.001, this.a+this.b-.0001);
    axis.normalize();
    const along = (d*d+this.a*this.a-this.b*this.b)/(2*d);
    bend.copy(this.pole).addScaledVector(axis,-this.pole.dot(axis)).normalize()
      .multiplyScalar(Math.sqrt(Math.max(0,this.a*this.a-along*along))).addScaledVector(axis,along);
    target.copy(axis).multiplyScalar(d).sub(bend).normalize();
    aimQ.setFromUnitVectors(this.first,bend.normalize()).multiply(this.upperBind);
    this.upper.quaternion.copy(parentQ).invert().multiply(aimQ);
    endQ.setFromUnitVectors(this.second,target);
    parentQ.copy(endQ).multiply(this.lowerBind);
    this.lower.quaternion.copy(aimQ).invert().multiply(parentQ);
    if (prop) {
      // Palm travels with the forearm. Counter-rotate around the grip, so a
      // shoulder turn never points the shield away from the defensive arc.
      endQ.multiply(this.endBind);
      prop.quaternion.copy(endQ).invert().multiply(aimQ.setFromEuler(rotation.set(pitch,yaw,roll,'YXZ')));
    } else endQ.copy(this.endBind);
    this.end.quaternion.copy(parentQ).invert().multiply(endQ);
  }
}

/** One unique field guard owns the loaded skeleton. There is no authored
 * attack clip. Drive the hands and planted feet from the combat timeline. */
export class GuardRig {
  readonly body: Armour;
  readonly shield: Armour;
  private readonly hips: T.Bone;
  private readonly spine: T.Bone;
  private readonly neck: T.Bone;
  private readonly rest: T.Vector3;
  private readonly back: T.Quaternion;
  private readonly head: T.Quaternion;
  private readonly left: Limb;
  private readonly right: Limb;
  private readonly boots: Limb[];
  constructor(readonly root: T.Group, private readonly hammer: T.Mesh) {
    this.body = outfit(root,'Warden');
    if (!(this.body instanceof T.SkinnedMesh)) throw new Error('Guard needs a skin');
    this.shield = outfit(root,'Shield');
    this.hips = joint(root,'Hips');
    this.spine = joint(root,'Spine');
    this.neck = joint(root,'Neck');
    this.rest = this.hips.position.clone();
    this.back = this.spine.quaternion.clone();
    this.head = this.neck.quaternion.clone();
    this.left = new Limb(root,'Left');
    this.right = new Limb(root,'Right');
    this.boots = [new Limb(root,'Left',true),new Limb(root,'Right',true)];
    // Resolve both sockets before detaching the fallback hammer.
    const knuckle = joint(root,'LeftHandIndex1'), fist = joint(root,'RightHandIndex1');
    this.body.name = 'body';
    this.shield.name = 'shield';
    this.shield.position.copy(knuckle.position).multiplyScalar(1.72);
    this.hammer.position.copy(fist.position);
    this.left.end.add(this.shield);
    this.right.end.add(this.hammer);
    this.body.boundingSphere = new T.Sphere(new T.Vector3(0,1,0),1.6);
  }

  pose(stride: number, pace: number, time: number, wind: number, slam: number, open: number,
      paint: T.MeshStandardMaterial) {
    const swing = Math.cos(stride)*pace, step = Math.sin(stride)*pace;
    const bob = .008*Math.sin(time*3)*(1-slam) - .019*pace - .023*Math.abs(swing);
    const drop = .025 - bob + .035*wind + .106*slam;
    const lean = .06 + .03*pace - .17*wind + .55*slam;
    const twist = -.07*swing - .14*wind + .18*slam;
    this.hips.position.copy(this.rest);
    this.hips.position.y -= drop;
    this.hips.position.x -= .025*step;
    this.spine.quaternion.setFromEuler(rotation.set(lean,twist,0)).multiply(this.back);
    this.neck.quaternion.setFromEuler(rotation.set(-.095-lean*.68,-twist*.7,0)).multiply(this.head);
    for (let i=0; i<2; i++) {
      const foot = this.boots[i], sign = i===0 ? 1 : -1;
      foot.solve(foot.origin.x,foot.origin.y+.085*Math.max(0,sign*step),foot.origin.z+sign*.152*swing);
    }

    this.left.solve(.27+.46*open,.986+.005*wind-.028*open+.55*bob,.418+.083*slam-.21*open,
      this.shield,.012-.04*wind,.06+1.05*open,.028*swing);
    this.right.solve(-.615+.06*wind+.08*slam,.93+.84*wind-.32*slam+.03*step,
      .185-.135*wind+.40*slam+.08*swing,this.hammer,
      .63-1.12*wind+1.356*slam,-.12*(1-slam),.43-.27*wind-.405*slam);

    this.body.material.color.copy(paint.color);
    this.body.material.emissive.copy(paint.emissive);
    this.shield.material.color.copy(paint.color);
    this.shield.material.emissive.copy(paint.emissive);
  }
}
