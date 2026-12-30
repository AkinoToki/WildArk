import * as T from 'three';
import { riverX } from '../world/WorldTerrain';
import { IMPELLER_X, IMPELLER_Y, SPOUT_X, intakePipe, pumpRotor } from './PowerKit';
import { PUMP_POS } from './PowerSites';

// A narrow stream discharging into the return trough on the west inspection
// face. The arc and UVs are static. Only the streaks move when the drive runs.
function stream() {
  const curve = new T.CatmullRomCurve3([
    new T.Vector3(SPOUT_X,2.1,.691),
    new T.Vector3(SPOUT_X,2.05,.835),
    new T.Vector3(SPOUT_X,1.79,.91),
    new T.Vector3(SPOUT_X,.65,.947),
  ]);
  const streak = new T.DataTexture(new Uint8Array([
    64,177,220,255, 118,224,250,255, 215,250,255,255, 73,178,225,255,
    51,164,204,255, 74,184,214,255, 90,207,235,255, 164,231,248,255,
  ]),8,1);
  streak.colorSpace=T.SRGBColorSpace;
  streak.magFilter=T.LinearFilter;
  streak.wrapS=T.RepeatWrapping;
  streak.repeat.x=1.65;
  streak.needsUpdate=true;
  const flow = new T.Mesh(new T.TubeGeometry(curve,14,.121,8,false),
    new T.MeshBasicMaterial({map:streak,toneMapped:false}));
  flow.name='Pump discharge';
  return flow;
}

export class PowerMotor {
  readonly root=new T.Group();
  private readonly rotor:T.Mesh;
  private readonly flow=stream();
  private readonly splash=new T.Mesh(new T.CylinderGeometry(.28,.24,.043,16),
    new T.MeshBasicMaterial({color:0x9aeaf7,toneMapped:false}));

  constructor(paint:T.Material) {
    this.root.name='Pump drive';
    const front=new T.Group();
    front.rotation.y=-Math.PI/2;
    this.rotor=new T.Mesh(pumpRotor(),paint);
    this.rotor.name='Pump impeller';
    this.rotor.position.set(IMPELLER_X,IMPELLER_Y,0);
    this.splash.position.set(SPOUT_X,.687,.835);
    front.add(this.rotor,this.flow,this.splash);
    const intake=new T.Mesh(intakePipe(riverX(PUMP_POS[2])-PUMP_POS[0]),paint);
    this.root.add(front,intake);
  }

  get angle() { return this.rotor.rotation.z; }

  update(dt:number, running:boolean) {
    this.flow.visible=this.splash.visible=running;
    if (!running) return;
    this.rotor.rotation.z=(this.rotor.rotation.z-4.93*dt)%(2*Math.PI);
    this.flow.material.map!.offset.x=(this.flow.material.map!.offset.x-1.68*dt)%1;
    this.splash.scale.set(1+.12*Math.sin(this.rotor.rotation.z*4),1,.65);
  }
}
