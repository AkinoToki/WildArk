import { cutawayRain } from './WeatherGround';
import * as T from 'three';
import type { RainShelter } from '../physics/RainShelter';

// Each strip is a hanging bead, then a ballistic drop, then a ring at the landing plane.
const vertex = `
 ${cutawayRain}
 attribute vec4 edge;
 attribute float seed;
 uniform float time, rain;
 varying vec2 mark;
 varying float landing, alpha;
 void main(){
 float height=edge.y-edge.w;
 float fall=sqrt(2.*height/9.81);
 float rest=.13+seed*.49;
 float t=mod(time+seed*13.,rest+fall+.28)-rest;
 vec3 p=edge.xyz;
 mark=position.xy;
 landing=t-fall;
 alpha=smoothstep(seed*.63,seed*.63+.23,rain)*(1.-smoothstep(16.,37.,distance(cameraPosition,p)));
 vec3 centre=vec3(p.x,p.y-4.905*pow(clamp(t,0.,fall),2.),p.z);
 if(alpha<.001 || overRoom(centre)){gl_Position=vec4(2.,2.,2.,1.);return;}
 vec4 view;
 if(t<fall){
 float bead=smoothstep(-rest,0.,t);
 float speed=max(t,0.)*9.81;
 p.y-=.5*speed*max(t,0.);
 p.y+=position.y*(.041*bead+speed*.031);
 view=viewMatrix*vec4(p,1.);
 view.x+=position.x*(.012+.014*bead);
 alpha*=bead;
 }else{
 float f=landing/.28;
 p.y=edge.w;
 p.xz+=position.xy*(.04+.145*f);
 view=viewMatrix*vec4(p,1.);
 alpha*=1.-f;
 }
 gl_Position=projectionMatrix*view;
 }`;
const fragment = `
 varying vec2 mark;
 varying float landing,alpha;
 void main(){
 float r=length(mark);
 float a=landing<0.?1.-smoothstep(.31,1.,r):1.-smoothstep(.03,.16,abs(r-.8));
 gl_FragColor=vec4(.58,.85,1.,a*alpha*.86);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`;

export class EaveRain {
  private source?: RainShelter;
  private mesh?: T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>;
  private flow = 0;
  constructor(private scene: T.Scene) {}
  update(dt: number, rain: number, shelter: RainShelter | undefined, roof: T.DataTexture, floor?: number) {
    this.flow = Math.max(rain, this.flow - dt * 0.38);
    if (shelter !== this.source) {
      this.source = shelter;
      if (this.mesh) {
        this.scene.remove(this.mesh);
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
        this.mesh = undefined;
      }
    }
    if (!this.flow || !shelter?.drops.length) {
      if (this.mesh) this.mesh.visible = false;
      return;
    }
    if (!this.mesh) {
      const g = new T.InstancedBufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
      g.setIndex([0, 1, 2, 2, 1, 3]);
      const data = shelter.drops;
      g.setAttribute(
        'edge',
        new T.InstancedBufferAttribute(new Float32Array(data.flatMap((p) => [p.x, p.y, p.z, p.floor])), 4),
      );
      g.setAttribute('seed', new T.InstancedBufferAttribute(new Float32Array(data.map((p) => p.seed)), 1));
      g.instanceCount = data.length;
      const m = new T.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        uniforms: { uRoof: { value: roof }, uFloor: { value: -999 }, time: { value: 0 }, rain: { value: 0 } },
      });
      m.forceSinglePass = true;
      this.mesh = new T.Mesh(g, m);
      this.mesh.name = 'Eave drops';
      this.mesh.renderOrder = 4;
      this.mesh.frustumCulled = false;
      this.scene.add(this.mesh);
    }
    this.mesh.visible = true;
    this.mesh.material.uniforms.uFloor.value = floor ?? -999;
    this.mesh.material.uniforms.time.value += Math.min(dt, 0.1);
    this.mesh.material.uniforms.rain.value = this.flow;
  }
}
