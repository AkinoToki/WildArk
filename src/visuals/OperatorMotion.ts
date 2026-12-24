import * as THREE from 'three';
import type { PlayerController } from '../player/PlayerController';

const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;
const { sin, cos, PI } = Math;
// Slightly lift the heavier crystal end so both the tip and pommel touch.
const laidStaff = new THREE.Quaternion().setFromEuler(new THREE.Euler(PI/2,.18,PI/2,'YXZ'))
  .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-.04,0,0)));

// Ease into the last few degrees of flexion. At full tuck the calf would
// otherwise cross the thigh band, and the band would enter the waistband.
function flex(angle: number, limit: number) {
  const onset = limit - .12;
  return angle <= onset ? angle : limit - .12 * Math.exp((onset-angle) / .12);
}

// Angles below are in the GLB's rest frame (+Y up, +Z forward). The bind
// frames of the left and right limbs are different, notably at the elbows.
// Conjugate each delta into the parent's rest axes before applying it.
function joint(bone: THREE.Bone) {
  const intoParent = bone.parent!.getWorldQuaternion(new THREE.Quaternion()).invert();
  const rest = bone.getWorldQuaternion(new THREE.Quaternion());
  const delta = new THREE.Quaternion();
  const angles = new THREE.Euler();
  return (x: number, y = 0, z = 0) => {
    delta.setFromEuler(angles.set(x, y, z, 'YXZ'));
    bone.quaternion.copy(intoParent).multiply(delta).multiply(rest);
  };
}

type FindBone = (name: string) => THREE.Bone;
function limb(find: FindBone, left: boolean, astra: boolean) {
  const side = left ? 'Left' : 'Right', suffix = left ? 'L' : 'R';
  const panel = (part:string, level=1) => joint(find('WA_'+part+suffix+'_0'+level));
  const front = astra ? 'Front' : 'F', back = astra ? 'Back' : 'B';
  const thigh = find(side+'UpLeg'), shin = find(side+'Leg'), ankle = find(side+'Foot');
  const hip = thigh.getWorldPosition(new THREE.Vector3());
  const knee = shin.getWorldPosition(new THREE.Vector3());
  const foot = ankle.getWorldPosition(new THREE.Vector3());
  const upper = Math.hypot(hip.y-knee.y, hip.z-knee.z);
  const lower = Math.hypot(knee.y-foot.y, knee.z-foot.z);
  const upperAngle = Math.atan2(hip.z-knee.z,hip.y-knee.y);
  const lowerAngle = Math.atan2(knee.z-foot.z,knee.y-foot.y);
  return {
    sign: left ? 1 : -1, upper, lower, upperAngle, lowerAngle,
    thigh: joint(thigh), shin: joint(shin), ankle: joint(ankle),
    shoulder: joint(find(side+'Shoulder')), arm: joint(find(side+'Arm')), elbow: joint(find(side+'ForeArm')), hand: joint(find(side+'Hand')),
    ear: astra ? undefined : panel('Ear_'), tip: astra ? undefined : panel('Ear_',2),
    lock: panel('Fringe_'), end: panel('Fringe_',2),
    skirtFront: panel('Skirt_'+front), skirtBack: panel('Skirt_'+back),
    coat: panel(astra ? 'Coat_Back' : 'Coat_'), lapel: panel('Coat_'+front), cuff: panel('Coat_'+front,2),
    sides: astra ? {
      front:panel('Skirt_SideF'), back:panel('Skirt_SideB'),
      opening:panel('Coat_SideF'), hem:panel('Coat_SideB'),
    } : undefined,
  };
}

/** Procedural tracks for the Web skin. Only the controller advances world space. */
export class OperatorMotion {
  readonly palm: THREE.Bone;
  private readonly hips: THREE.Bone;
  private readonly restHip: THREE.Vector3;
  private readonly spine;
  private readonly chest;
  private readonly neck;
  private readonly head;
  private readonly limbs;
  private readonly digits;
  private readonly tail;
  private readonly skirt;
  private readonly coat;
  private clock = 0;
  private stride = 0;
  private running = 0;
  private jump = 0;
  private crouch = 0;
  private dash = 0;
  private drive = 0;
  private brake = 0;
  private pivot = 0;
  private look = 0;
  private wasAirborne = false;
  private lastYaw?: number;
  private vertical = 0;
  private impact = 0;
  private contactAge = 1;
  private follow = 0;
  private lastVy = 0;
  private strafe = 0;
  private forward = 1;
  private aim = 0;
  // Attack tracks run in the player's clock. The body turns around the
  // capsule only for a spin, and counterbalances a normal cut with the hips.
  spin = false;
  turn = 0;
  sweep = 0;
  strike = 0;
  release = 0;
  curl = 0;
  climb = 0;
  glide = 0;
  ride = 0;
  fold = 0;
  bank = 0;

  seated = false;
  hover = 0;
  private fall = 0;

  constructor(skeleton: THREE.Skeleton, readonly astra = false) {
    const find = (name: string) => {
      const bone = skeleton.getBoneByName(name.startsWith('WA_') ? name : 'mixamorig'+name);
      if (!bone) throw new Error('Missing operator joint '+name);
      return bone;
    };
    this.hips = find('Hips');
    this.restHip = this.hips.position.clone();
    this.spine = joint(find('Spine'));
    this.chest = joint(find('Spine2'));
    this.neck = joint(find('Neck'));
    this.head = joint(find('Head'));
    this.palm = find('RightHand');
    this.digits = astra ? [] : ['Index','Middle','Ring','Pinky'].flatMap(name =>
      [.93,1.05,.65].map((angle,i) => {
        const bone = find('RightHand'+name+(i+1));
        const bind = bone.quaternion.clone();
        const across = new THREE.Vector3(1,0,0);
        return (curl: number) => bone.quaternion.setFromAxisAngle(across,curl*angle).premultiply(bind);
      }));
    this.limbs = [limb(find,true,astra),limb(find,false,astra)];
    this.tail = astra ? [] : [1,2,3,4].map(n => joint(find('WA_Pony_C_0'+n)));
    this.skirt = astra ? undefined : [joint(find('WA_Skirt_F_01')),joint(find('WA_Skirt_B_01'))];
    this.coat = astra ? undefined : [joint(find('WA_Coat_B_01')),joint(find('WA_Coat_B_02'))];
  }

  // A returning operator may be crouched in the tunnel or already airborne.
  // Snap to the current support state before the next animated frame.
  resume(p: PlayerController) {
    this.lastYaw = undefined;
    this.running = this.drive = this.brake = this.look = this.bank = this.pivot = this.follow = 0;
    this.impact = this.vertical = this.lastVy = this.strafe = this.fall = 0;
    this.wasAirborne = false;
    this.forward = 1;
    this.crouch = +(p.locomotion === 'crouching' || p.locomotion === 'rolling');
    this.jump = +(p.locomotion === 'airborne');
    this.climb = +(p.locomotion === 'climbing');
    this.ride = +(p.locomotion === 'riding');
    this.glide = +(p.locomotion === 'gliding');
    this.dash = +(p.locomotion === 'dodging');
    this.hover = this.astra && p.hovering ? 1 : 0;
    this.aim = p.chargeRatio;
  }

  // The seat origin is the top front edge of the deck. In the GLB frame
  // the thighs point along +Z and the pelvis stays just behind that edge.
  private sit(p: PlayerController, t: number) {
    const breath = sin(2.22*t), breeze = sin(1.72*t);
    const meal = p.householdPose === 'meal' ? .5+.5*sin(t*3) : 0;
    const sleep = p.householdPose === 'sleep';
    const lap = sleep ? 0 : this.astra ? -.79 : -.70;
    this.hips.position.set(0, this.astra ? .075 : .072, this.astra ? -.063 : .014);
    if (sleep) this.hips.position.set(0,.033,.006*breath);
    this.spine(-.04+.012*breath);
    this.chest(-.02, .036*breeze);
    this.neck(.065, .039*breeze);
    this.head(sleep ? .08:.21+.024*sin(1.4*t)+meal*.17, sleep ? .18:.076*sin(.81*t), .022*sin(1.27*t));
    for (const digit of this.digits) digit(.09);
    for (const leg of this.limbs) {
      const s = leg.sign;
      // Keep the knees supported. Swing only the shins and toes, with
      // slightly different rhythms on each side and a soft pointed foot.
      const thigh = sleep ? -.22 : -PI/2-leg.upperAngle+.06+.021*s;
      const swing = -.225+.15*sin((2.67+s*.09)*t+1.25*s);
      leg.thigh(thigh,0,s*.028);
      leg.shin(sleep ? .42 : swing-thigh-leg.lowerAngle);
      leg.ankle(.28-.45*swing,0,-s*.028);
      leg.shoulder(0,.035*s,-.13*s);
      leg.arm(sleep ? -.12:.14-meal*.62,0,-.20*s);
      leg.elbow(sleep ? -.45:-.16-meal*1.28);
      leg.hand(-.26,0,.249*s);
      leg.skirtFront(lap,0,.09*s);
      leg.skirtBack(sleep ? .09:.84,0,.18*s);
      leg.lapel(lap,0,.15*s);
      leg.cuff(.24);
      leg.coat(sleep ? .08:.83,0,.42*s);
      if (leg.sides) {
        leg.sides.front(-.63,0,.32*s);
        leg.sides.back(.75,0,.33*s);
        leg.sides.opening(-.65,0,.38*s);
        leg.sides.hem(.68,0,.35*s);
      }
      leg.ear?.(sleep ? 1.24 : -.17+.036*sin(2*t+s),0,sleep ? -.58*s : .035*s*breeze);
      leg.tip?.(sleep ? .31 : -.08+.066*sin(3*t+.5*s));
      leg.lock(.07+.065*sin(2*t+s));
      leg.end(.1*sin(2*t+s-.43));
    }
    this.skirt?.[0](sleep ? -.08 : -.65);
    this.skirt?.[1](sleep ? .12:.85);
    this.coat?.[0](sleep ? .09:.96);
    this.coat?.[1](.18);
    for (let i=0;i<this.tail.length;i++) {
      this.tail[i](i===0 ? .25 : .046,0,.12+.06*sin(2.2*t-.55*i));
    }
    const staff = p.staffGroup;
    staff.scale.setScalar(.74);
    staff.position.set(.115,.07,1.01);
    staff.quaternion.copy(laidStaff);
    p.staffCrystalMat.emissiveIntensity = .65;
  }

  update(p: PlayerController, dt: number) {
    const t = this.clock += dt;
    const { velocity: v, locomotion: state, mantleProgress: mantle } = p;
    const seated = p.seated && state === 'grounded';
    if (this.seated !== seated) {
      this.seated = seated;
      this.resume(p);
      this.curl = this.fold = this.strike = this.release = this.turn = 0;
      // Vista previews can return to standing without a controller tick.
      if (!seated && p.staffGroup.quaternion.equals(laidStaff)) p.staffGroup.rotation.set(.15,0,-.12);
    }
    if (seated) return this.sit(p,t);
    const angle = p.group.rotation.y, speed = Math.hypot(v.x,v.z);
    const low = state === 'crouching', roll = state === 'rolling' ? p.rollProgress : 0;
    const ground = state === 'grounded' || low, climbing = state === 'climbing';
    const vault = sin(PI * mantle);
    const hook = smoothstep(mantle,0,.1);
    const press = smoothstep(mantle,.065,.42);
    if (speed > .1) {
      this.forward = damp(this.forward, -(v.x*sin(angle)+v.z*cos(angle))/speed, 18, dt);
      this.strafe = damp(this.strafe, (v.z*sin(angle)-v.x*cos(angle))/speed, 18, dt);
    }
    const pace = climbing ? Math.hypot(speed,v.y) * 3.35 : speed * (low ? 3.55 : 1.86);
    this.stride += dt * Math.min(18.5,pace) * (climbing && v.y < 0 ? -1 : 1);
    // The torso leads the legs out of a standstill, then rocks back when
    // the player brakes. Sample angular velocity across the ±PI seam.
    const targetRun = ground ? Math.min(1,speed / (low ? 3.15 : 9.8)) : 0;
    this.drive = damp(this.drive,ground && !low ? clamp(3*(targetRun-this.running),-1,1) : 0,17,dt);
    // A planted foot catches the body's momentum. Trigger from a sudden loss
    // of speed, not from the sprint key, so coasting on ice stays relaxed.
    const loss = ground && !low ? smoothstep(this.running-targetRun,.14,.44) : 0;
    this.brake = damp(this.brake,loss,loss > this.brake ? 32 : 12,dt);
    this.running = damp(this.running,targetRun,15,dt);
    const heading = state === 'riding' ? p.yaw : angle;
    const delta = heading-(this.lastYaw ?? heading);
    this.lastYaw = heading;
    const turnRate = dt > 0 ? Math.atan2(sin(delta),cos(delta))/dt : 0;
    // The shoulders lag an abrupt change of heading, the eyes lead it. A
    // stationary camera orbit only moves the upper body inside a natural
    // viewing cone, so circling to the front never twists the neck around.
    const offset = p.yaw-angle;
    const gaze = Math.atan2(sin(offset),cos(offset));
    const tracking = ground && !p.lockedTarget ? (1-smoothstep(speed,.2,4))*(1-smoothstep(Math.abs(gaze),1,2.25)) : 0;
    this.look = damp(this.look,tracking*clamp(gaze,-.74,.74),14,dt);
    this.pivot = damp(this.pivot,ground ? clamp(turnRate*.075,-1,1) : 0,16,dt);
    const bank = (ground || state === 'riding' || state === 'gliding')
      ? clamp(turnRate*.055,-.28,.28)*smoothstep(speed,1,8) : 0;
    this.bank = damp(this.bank,bank,10,dt);
    this.vertical = damp(this.vertical,clamp(v.y/8,-1,1),18,dt);
    this.crouch = damp(this.crouch, +(low || state === 'rolling'),22,dt);
    this.curl = smoothstep(roll,0,.21) * (1-smoothstep(roll,.76,1));
    this.climb = damp(this.climb,climbing ? 1-smoothstep(mantle,.48,.9) : 0,18,dt);
    this.glide = damp(this.glide,+(state === 'gliding'),12,dt);
    this.ride = damp(this.ride,+(state === 'riding'),15,dt);
    this.jump = damp(this.jump,+(state === 'airborne'),ground ? 30 : 15,dt);
    this.dash = damp(this.dash,+(state === 'dodging'),22,dt);
    this.aim = damp(this.aim,p.chargeRatio,16,dt);
    const age = p.swingDuration ? 1-p.swingTimer/p.swingDuration : 1;
    const free = state !== 'rolling' && state !== 'riding' && state !== 'gliding' && !climbing;
    this.spin = p.swingDuration > .3;
    this.strike = free && p.swinging ? (.32+.68*smoothstep(age,0,.18))*(1-smoothstep(age,.64,1)) : 0;
    this.sweep = smoothstep(age,.035,this.spin ? .87 : .68);
    this.turn = this.spin && this.strike ? 2*PI*this.sweep : 0;
    // The shoulders snap forward on release and settle later than the flash.
    const phase = 1-p.castTimer/.24;
    const snap = lerp(p.heavyCast ? .5 : .17,p.heavyCast ? 1 : .68,smoothstep(phase,0,.23));
    this.release = snap*(1-smoothstep(phase,.23,1))*clamp(1-this.climb-this.ride-this.glide-this.curl,0,1);
    const { strike, release, sweep, spin } = this;
    const windup = this.aim*(1-release);
    const twist = strike*(spin ? .28 : lerp(-.38,.72,sweep))+.29*release-.14*windup+.16*this.hover;
    // Gliding caps the descent at 2.6 m/s. Settle the trailing wing and
    // make one softer contact, even if the pilot keeps moving forward.
    if (ground && this.wasAirborne && this.lastVy < -1) {
      this.contactAge = 0;
      this.impact = Math.min(1,-this.lastVy/16+.19*this.glide);
    }
    this.wasAirborne = state === 'airborne' || state === 'gliding';
    this.lastVy = v.y;
    // Allow a short compression after foot contact, then a smaller recovery
    // through the upper body. The collision capsule is always controller-owned.
    const contact = this.contactAge += dt;
    const load = ground ? this.impact*smoothstep(contact,0,.065)*(1-smoothstep(contact,.065,.25)) : 0;
    const rebound = ground ? this.impact*smoothstep(contact,.085,.22)*(1-smoothstep(contact,.22,.4)) : 0;

    const { stride, running: run, curl, climb, jump, glide, ride, dash } = this;
    const hover = this.hover = this.astra ? damp(this.hover,+p.hovering,16,dt) : 0;
    const kneel = this.fall = state === 'defeated' ? damp(this.fall,1,7,dt) : 0;
    const fold = this.fold = Math.max(this.crouch,curl,kneel);
    const flight = glide + ride;
    // Feet settle before the folded sail and arms. Leaving toes pointed
    // during contact would lift the whole skin on the first planted frame.
    const trailing = ground ? glide*.35*(1-smoothstep(contact,0,.062)) : glide;
    const weight = Math.max(0,1-trailing-ride-jump-dash);
    const rise = jump*Math.max(0,this.vertical), fall = jump*Math.max(0,-this.vertical);
    const drive = this.drive*(1-fold);
    const relaxed = clamp(1-fold-strike-release-this.aim-climb-flight-dash,0,1);
    const brake = this.brake*relaxed;
    const pivot = this.pivot*relaxed;
    const look = this.look*relaxed;
    const bankRoll = this.bank*(.53*run+.91*flight);
    const airLean = flight*(.1*smoothstep(speed,4,18)-.12*this.vertical);
    const breath = sin(t*2.94), strideWave = sin(stride);
    const rest = Math.max(0,1-run-climb-jump-flight-fold-dash);
    const sink = .007 + .003*breath + run*(.018 + .014*cos(2*stride))
      + .111*fold + .056*load + .033*climb + .018*strike + .009*release + .017*Math.abs(drive)
      + .034*brake + .013*Math.abs(pivot);
    const lean = lerp(.032+.018*breath+.27*run*(1-.8*fold)+.58*fold+.4*dash+.18*jump+.38*flight+
      .12*climb+.4*vault+.24*load-.08*rebound+.19*drive-.18*brake+.09*rise-.16*fall+airLean-.085*windup-.15*hover+.39*kneel,1.23,curl);
    // One delayed impulse shared by ear tips, fringe, coat and ponytail.
    this.follow = damp(this.follow,.1*run*sin(2*stride)+.14*drive+.18*rise-.2*load
      +.11*rebound-.21*brake+.12*strike+.14*release,14,dt);
    const sway = this.follow*(1-fold);
    this.hips.position.copy(this.restHip);
    this.hips.position.y -= sink;
    this.hips.position.z -= .047*fold + .032*climb + .023*brake;
    this.hips.position.x += .005*rest*sin(t*1.47) + .012*run*cos(stride) + .014*pivot;
    // Let the shoulders take the contact. Keep planted feet and aim independent.
    const hit = free ? p.damage.flash : 0;
    const impulse = p.damage.direction, facing = p.group.rotation.y;
    const lateral = hit * (impulse.x*cos(facing) - impulse.z*sin(facing));
    const push = hit * (impulse.x*sin(facing) + impulse.z*cos(facing));
    this.spine(.58*lean+.073*release-.11*push,-.12*run*strideWave+.36*twist-.15*pivot+.10*look,.028*run*cos(stride)+.10*lateral);
    this.chest(.42*lean+.12*strike-.10*push,.64*twist-.15*this.aim-.19*pivot+.15*look,
      -.11*run*this.strafe+.07*twist-bankRoll+.12*lateral);
    this.neck(-.24*lean,-.48*twist+.18*pivot+.26*look,-.027*rest*sin(t*1.36)+.48*bankRoll);
    this.head(lerp(-.47*lean+.019*sin(t*2.94-.3)-.17*climb+.15*fold+.55*kneel,.43,curl),
      rest*(.104*sin(t*.92)+.026*sin(2*t))+.1*climb*this.strafe+.29*pivot+.49*look,.022*sin(t*2));

    const grasp = clamp(1-glide-climb-ride-curl,0,1);
    for (const flex of this.digits) flex(grasp);
    let front = 0, back = 0;
    for (const leg of this.limbs) {
      const s = leg.sign, step = s*strideWave, lift = Math.max(0,s*cos(stride));
      const reach = .78*step+.24*s;
      // Two-link sagittal solve. The ankle stays flat in stance, then toes
      // point down on the return stroke. Reverse and side-step in aim mode.
      const brace = brake*(s*.061+.018)*this.forward + .036*s*pivot;
      const dz = lerp(-.018 + .024*s*rest + .049*fold + brace + (.117-.046*fold)*step*run*this.forward,
        .083+.028*reach,climb);
      const dy = leg.upper+leg.lower - sink - run*lift*(.091-.04*fold) - climb*(.052+.045*reach);
      const knee = Math.acos(clamp((dy*dy+dz*dz-leg.upper**2-leg.lower**2)/(2*leg.upper*leg.lower),-1,1));
      const thigh = -Math.atan2(dz,dy)-Math.atan2(leg.lower*sin(knee),leg.upper+leg.lower*cos(knee));
      const targetUpper = lerp((thigh-leg.upperAngle)*weight + jump*(-.46+.33*s) + .18*s*rise+fall*(.22-.16*s) +
        ride*(-.8+.32*s)+.29*trailing+dash*(.62*s-.38),-1.76+.12*s,curl);
      const targetLower = lerp((knee-leg.lowerAngle+leg.upperAngle)*weight + jump*.88 + .17*rise-.42*fall +
        ride*(1.2-.17*s)+.45*trailing+.75*dash,2.15,curl);
      // The suspended foot trails the planted leg. Keep one knee soft and
      // higher than the other, with pointed toes instead of parallel heels.
      const suspended = hover*jump;
      const floatKnee = .72-.54*s+.045*sin(2.5*t);
      const upper = lerp(-flex(-targetUpper,1.4),-.03-.77*floatKnee,suspended);
      const lower = lerp(flex(targetLower,1.82),floatKnee,suspended);
      const side = .28*run*step*this.strafe + s*(.058*fold+.105*climb+.07*ride+(this.astra ? .092-.053*hover : 0));
      leg.thigh(upper,0,side);
      leg.shin(lower);
      // Level the soles on descent before support height is sampled again.
      leg.ankle(.25*suspended+lerp(-upper-lower+.36*run*lift,.25,Math.min(1,jump-fall+(ground ? 0 : glide)+ride+curl)),0,-side);
      const forward = Math.max(0,-upper), behind = Math.max(0,upper);
      front = Math.max(front,forward);
      back = Math.max(back,behind);
      leg.skirtFront(-.68*forward,0,.08*s*fold);
      leg.skirtBack(.76*behind+.052*run,0,.07*s*fold);
      leg.lapel(-.57*forward+.043*sin(t*4+s),0,s*(.08+.13*fold));
      leg.cuff(.13*run+.07*sin(4*t+s));
      leg.coat(.12*run+.25*flight+.067*sin(4.16*t+s),0,s*(.07+.13*fold));

      if (leg.sides) {
        const spread = s*(.065+.12*fold+.05*flight);
        leg.sides.front(-.49*forward,0,spread);
        leg.sides.back(.47*behind+.07*run,0,spread);
        leg.sides.opening(-.38*forward+.035*sin(t*3+s),0,spread);
        leg.sides.hem(.41*behind+.09*run+.095*hover+.23*sway,0,spread);
      }

      // Keep the staff hand relatively quiet while the free arm counter-swings.
      const right = s < 0;
      const wave = run*s*sin(stride-.15)*(right ? .29 : .68)*this.forward;
      const reachOut = right ? Math.max(.51*this.aim,.78*strike,.98*release) : -.32*twist;
      const arm = wave + lean*.45 - .25*jump - .24*fold - reachOut - .24*s*rise + .21*load-.13*rebound
        - (right ? .14 : .39)*brake - .18*s*pivot;
      // Bring the shoulders forward to reach the .44 m wall standoff.
      // Set the hands on the lip first, then press down as the torso rises.
      const plant = lerp(-1.45+(this.astra ? .64 : .44)*reach, -1.94 + .055*s,hook)+1.56*press;
      leg.shoulder(0,-s*.50*climb,.10*s*climb);
      // Astra has narrower shoulders, longer forearms and a mitten grip.
      // Keep the free hand cupped in front of the torso during a charge.
      const gather = this.astra && !right ? Math.max(windup,.49*release) : 0;
      const floatArm = hover*(right ? -.09 : .31);
      leg.arm(lerp(lerp(arm-1.2*gather+floatArm,plant,climb),-1.89,curl),right ? .43*twist : -.24*gather,
        s*((this.astra ? (right ? -.03 : -.13) : -.21)+hover*(right ? .035 : .34)-.025*climb+.19*brake+.82*glide+.22*ride+.14*fold+.36*strike+.31*fall+.14*load));
      const elbow = right ? -1.1-.23*this.aim+.45*strike+.4*release : -.31-.56*run-.32*strike;
      const pull = lerp(-.69-.22*reach,-.52,hook)-.31*press;
      leg.elbow(lerp(lerp(elbow-.65*gather,pull,climb),-1.26,curl));
      leg.hand(lerp(right ? -.16 : .095,-.20-.47*press,climb));
      const flick = .14*Math.pow(Math.max(0,sin(t*2.7+.38*s)),18)*rest;
      const ear = -.33*run-.43*flight-.045*sin(t*3+s)-flick-1.8*fold-.42*curl-.28*climb;
      leg.ear?.(ear,0,-s*(.041*sin(t*2.8+s)+.15*fold));
      leg.tip?.(-.11*run+.075*sin(t*4.43+s)+flick-.4*fold-.3*curl-sway,0,.44*bankRoll+.16*pivot);
      leg.lock(.12*run+.07*flight+.031*sin(t*4+s));
      leg.end(.09*sin(t*5+s)+.13*run+.58*sway);
    }
    // In the rabbit palm's local frame +X points along the knuckles and +Z
    // through the palm. Turn the thumb upwards while gripping the shaft.
    if (!this.astra) this.palm.rotateY(-1.37*grasp);
    this.skirt?.[0](-.53*front);
    this.skirt?.[1](.69*back+.09*run);
    this.coat?.[0](.7*back+.17*run+.25*flight+.047*sin(4*t));
    this.coat?.[1](.1*run+.075*sin(4.2*t-.7)+.7*sway);
    for (let i=0;i<this.tail.length;i++) {
      const wind = .055*sin(3.2*t-.83*i)+.105*run*cos(stride-1.14*i);
      this.tail[i](wind + (i===0 ? .38*run+.42*flight+.21*fold : .06*flight)+sway*(.57-.12*i),
        .25*bankRoll-.27*pivot-.10*look,.075*sin(2.7*t-.52*i)+.09*run*sin(stride-.67*i)+.13*twist);
    }
  }
}
