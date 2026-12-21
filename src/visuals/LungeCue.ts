import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import type {EnemyAI} from '../combat/EnemyAI';

const {smoothstep} = T.MathUtils;
let motes:T.BufferGeometry|undefined;

function dazed() {
  const stars = [];
  for (let i=0;i<3;i++) {
    const y=i===0 ? .09 : 0;
    stars.push(new T.OctahedronGeometry(1).scale(.063,.132,.063).translate(0,y,.45).rotateY(i*2.094));
    stars.push(new T.OctahedronGeometry(1).scale(.118,.045,.071).translate(0,y,.45).rotateY(i*2.094));
  }
  return mergeGeometries(stars)!;
}

/** One depth-tested lane per winding-up bug. Independent of screen shake,
 * particle budget, and the optional high-quality effect pass. */
export class LungeCue extends T.MeshBasicMaterial {
  readonly stars = new T.Mesh(motes ??= dazed(),new T.MeshBasicMaterial({color:0xffdf65,toneMapped:false}));
  private beat = {value:new T.Vector2()};

  constructor() {
    super({transparent:true,depthWrite:false,toneMapped:false});
    this.stars.visible=false;
    this.stars.name='reeling';
    this.onBeforeCompile = program => {
      program.uniforms.uBeat=this.beat;
      program.vertexShader='varying vec2 vLane;\n'+program.vertexShader
        .replace('#include <begin_vertex>','#include <begin_vertex>\n vLane=uv;');
      program.fragmentShader='varying vec2 vLane; uniform vec2 uBeat;\n'+program.fragmentShader
        .replace('#include <color_fragment>',`
          float side=abs(vLane.x*2.-1.);
          float along=1.-vLane.y;
          float lockOn=uBeat.y;
          float rail=smoothstep(.88,.94,side);
          float dash=smoothstep(.18,.25,fract(along*6.-uBeat.x*2.));
          float arrow=fract(along*4.+side*.26-.6*uBeat.x*(1.-lockOn));
          float spine=(1.-smoothstep(.075,.115,abs(arrow-.55)))*(1.-smoothstep(.63,.70,side));
          float lines=max(rail*max(dash,lockOn),spine);
          vec3 rim=mix(vec3(1.,.46,.035),vec3(1.,.08,.028),lockOn);
          vec3 glow=mix(rim,vec3(1.,.91,.59),.17+.75*smoothstep(.73,.985,uBeat.x));
          diffuseColor=vec4(mix(rim,glow,lines),(.11+.13*lockOn+.67*lines)*smoothstep(.02,.13,along));
        `);
    };
  }

  pose(root:T.Group,ai:EnemyAI) {
    const {action,progress:t}=ai;
    this.beat.value.set(t,Number(ai.locked));
    const tumble=action==='stumble' ? smoothstep(t,0,.12)*(1-smoothstep(t,.66,.96)) : 0;
    const skid=action==='graze' ? Math.sin(Math.PI*t)*(1-t) : 0;
    const miss=action==='recover' ? Math.sin(Math.PI*2*t)*(1-t) : 0;
    const brace=action==='stopped' ? 1 : 0;
    const lock=action==='telegraph' && ai.locked ? smoothstep(t,.2,.8) : 0;
    const roll=tumble*(1.01+.14*Math.sin(t*27))-.58*skid;
    // Tip around the lower rim of the shell. The collider stays under its
    // centre and the contact cue always stays in the world, above the head.
    root.rotation.set(-tumble*.24+miss*.31+.13*lock-.1*brace,skid*.38,roll);
    root.position.set(.37*Math.sin(roll),.46*Math.abs(Math.sin(roll))+.145*Math.abs(miss),
      -.14*tumble-.1*lock+.1*miss);
    root.scale.y=1-.18*brace-.14*lock;
    this.stars.visible=action==='stumble' && t<.94;
    if (this.stars.visible) {
      this.stars.position.y=1.31+.055*Math.sin(t*11);
      this.stars.rotation.y=t*9.8;
      this.stars.scale.setScalar(1-smoothstep(t,.75,.94));
    }
  }
}
