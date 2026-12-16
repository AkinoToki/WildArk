import { highlandWind } from './HighlandWind';
import * as THREE from 'three';
import { meadowHeight, type MeadowReactions } from '../physics/MeadowReactions';

// One camera-facing ribbon per burning metre. The flame, amber aureole,
// crosswind and glowing flecks share a draw call, even across separate fires.
export class GrassFire {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly clock = { value: 0 };
  private readonly windTime = { value: 0 };
  private readonly cells: THREE.InstancedBufferAttribute;
  private revision = -1;

  constructor(private readonly meadow: MeadowReactions) {
    const card = new THREE.PlaneGeometry(1, 1);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = card.index;
    geometry.instanceCount = 0;
    geometry.setAttribute('position', card.attributes.position);
    geometry.setAttribute('uv', card.attributes.uv);
    // Index space bounds the batch. Only the active prefix is ever uploaded.
    this.cells = new THREE.InstancedBufferAttribute(new Float32Array(meadow.size ** 2 * 4), 4);
    this.cells.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('cell', this.cells);
    const material = new THREE.ShaderMaterial({
      depthWrite: false, transparent: true,
      uniforms: { clock: this.clock, windTime: this.windTime },
      vertexShader: `
        ${highlandWind}
        uniform float windTime;
        attribute vec4 cell;
        uniform float clock;
        varying vec2 p;
        varying float seed, heat;
        void main() {
          seed = fract(dot(cell.xz, vec2(.2173,.6951))) * 6.2832;
          heat = cell.w;
          p = vec2(uv.x*2.-1.,uv.y*2.4);
          vec3 world = cell.xyz;
          world.xz += .31 * vec2(sin(seed*3.),cos(seed*5.));
          world.xz += highlandFlow(cell.xz, windTime) * .16 * p.y*p.y;
          world.y += p.y * (.85+.25*cos(seed)+.11*sin(4.*seed+clock*8.)) * (.28+.72*heat);
          vec4 eye = viewMatrix * vec4(world, 1.);
          eye.x += .78 * p.x;
          gl_Position = projectionMatrix * eye;
        }`,
      fragmentShader: `
        varying vec2 p;
        varying float seed, heat;
        uniform float clock;
        void main() {
          float y=p.y, t=clock*5.6+seed;
          float x=p.x+.075*sin(y*7.-t)+.056*sin(y*10.-t*1.7);
          float core=1.-abs(x)*1.47-y*.94;
          core += .19*sin(x*11.+seed+sin(t)) + .12*sin(x*19.+t-y*5.);
          float flame=smoothstep(-.05,.04,core);
          float aureole=max(0.,1.-p.x*p.x)*exp(-1.9*y);
          float rise=fract(clock*.72+seed);
          vec2 particle=vec2(p.x-.45*sin(3.*rise+seed*9.),y-rise*2.4);
          float sparks=(1.-smoothstep(.009,.039,length(particle*vec2(1.,.54))))*(1.-rise);
          float alpha=clamp(flame+.54*aureole+sparks,0.,1.)*smoothstep(0.,.32,heat);
          alpha *= smoothstep(0.,.14+.11*abs(x),y);
          if (alpha < .01) discard;
          vec3 color=mix(vec3(2.5,.10,.006),vec3(4.2,1.12,.025),smoothstep(-.02,.39,core));
          color+=vec3(1.,1.9,.46)*(smoothstep(.38,.77,core)+sparks);
          gl_FragColor = vec4(color,alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  update(dt: number, windTime = this.clock.value + dt): void {
    this.windTime.value = windTime;
    this.clock.value += dt;
    if (this.revision === this.meadow.revision) return;
    this.revision = this.meadow.revision;
    let count = 0;
    for (const i of this.meadow.burning) {
      const x = this.meadow.x(i), z = this.meadow.z(i);
      this.cells.setXYZW(count++, x, meadowHeight(x,z), z, this.meadow.pixels[4*i]/255);
    }
    this.mesh.visible = count > 0;
    this.mesh.geometry.instanceCount = count;
    if (count) {
      this.cells.clearUpdateRanges();
      this.cells.addUpdateRange(0, count * 4);
      this.cells.needsUpdate = true;
    }
  }
}
