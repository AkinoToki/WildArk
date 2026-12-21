import * as T from 'three';
import { getBrushField } from './BrushField';
import { course, soilStart } from './ChannelCourse';
import { silt } from '../recovery/sim/lakeChannel';

// An opaque, shallow gravel bed. Raised shoulders shade the central
// depression without cutting another hole into the valley's walkable floor.
function bed() {
  const positions:number[]=[], path:number[]=[], indices:number[]=[];
  const sections=[-1.74,-1.32,-1,-.63,0,.63,1,1.32,1.74];
  const stride=sections.length;
  course.forEach(({x,z,r,dx,dz,d},i)=>{
    sections.forEach((u,j)=>{
      const edge=Math.abs(u);
      const wing=r*u*(1+.085*Math.sin(3.4*d+u*.94));
      const y=edge>1.6 ? .021 : edge>1.3 ? .135 : edge>.95 ? .082 : .051;
      const k=i*stride+j;
      positions.push(x+dx*wing,y,z+dz*wing);
      path.push(u,d,0);
      if (i && j) indices.push(k-stride-1,k-1,k, k-stride-1,k,k-stride);
    });
  });
  const start=positions.length/3;
  positions.push(silt.x,.029,silt.z);
  path.push(0,0,1);
  for(let j=0;j<=56;j++){
    const theta=j*Math.PI/28;
    const x=Math.sin(theta),z=Math.cos(theta);
    positions.push(silt.x+x*silt.rx,.029,silt.z+z*silt.rz);
    path.push(x,z,1);
    if(j) indices.push(start,start+j,start+j+1);
  }
  const geo=new T.BufferGeometry().setIndex(indices)
    .setAttribute('position',new T.Float32BufferAttribute(positions,3))
    .setAttribute('channelCoord',new T.Float32BufferAttribute(path,3));
  geo.computeVertexNormals();
  return geo;
}

// Use the landscape brush field, existing sun, shadow map and atmosphere.
// A single moving waterline controls the stream and the capillary soil wash.
// Its time is purely visual. Never infer water credits from a rendered frame.
export function channelWater(front:T.IUniform<number>, time:T.IUniform<number>) {
  const mat=new T.MeshLambertMaterial();
  mat.customProgramCacheKey=()=> 'lake-rill';
  mat.onBeforeCompile=(shader)=>{
    shader.uniforms.waRillFront=front;
    shader.uniforms.waRillTime=time;
    shader.uniforms.waRillBrush={value:getBrushField()};
    shader.vertexShader=`
      attribute vec3 channelCoord;
      varying vec3 vRill;
      varying vec2 vBed;
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vRill=channelCoord;
      vBed=position.xz;
    `);
    shader.fragmentShader=`
      varying vec3 vRill;
      varying vec2 vBed;
      uniform float waRillFront,waRillTime;
      uniform sampler2D waRillBrush;
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec4 grain=texture2D(waRillBrush,vBed*vec2(.27,.11));
      vec3 drag=texture2D(waRillBrush,(vBed.yx+vBed*.39)*vec2(.49,.43)).rgb;
      float dryBrush=.48+.76*grain.r+.2*drag.b;
      float wet,distanceToFront;
      vec3 glimmer=vec3(0.);
      if(vRill.z>.5){
        float edge=length(vRill.xy);
        float depth=(vRill.y+1.)*1.67+.56*abs(vRill.x)+.18*(grain.g-.5);
        distanceToFront=waRillFront-${soilStart.toFixed(3)}-depth;
        wet=smoothstep(-.24,.22,distanceToFront);
        vec3 clay=mix(vec3(.39,.234,.129),vec3(.094,.079,.056),wet);
        float siltEdge=smoothstep(.83,.98,edge+.036*(grain.g-.5));
        float lines=abs(sin((edge+.059*drag.g)*31.0));
        float strata=(1.-smoothstep(.025,.12,lines))*smoothstep(.42,.76,grain.r);
        clay+=vec3(.12,.063,.035)*strata;
        clay=mix(clay,mix(vec3(.62,.454,.25),vec3(.103,.23,.16),wet),siltEdge);
        float trickle=(1.-smoothstep(.024,.064,abs(vRill.x+.10*sin(9.*vRill.y)+.07)))*(1.-smoothstep(-.84,.11,vRill.y));
        clay=mix(clay,vec3(.06,.326,.32),wet*trickle);
        diffuseColor.rgb=clay*dryBrush;
        glimmer=wet*(vec3(.023,.065,.073)*smoothstep(.59,.79,drag.g)+trickle*vec3(.05,.22,.22));
      }else{
        float transverse=vRill.x+.24*(grain.g-.5);
        float u=abs(transverse);
        float d=vRill.y;
        float t=waRillTime;
        float pulse=d*5.3-t*6.6+u*u*2.6+grain.r*1.85;
        distanceToFront=waRillFront-d+.097*cos(4.*u)+.047*sin(pulse);
        float ripple=sin(pulse)+.42*cos(d*8.9-t*7.3+5.*transverse);
        float bank=1.-smoothstep(.78,.97,u+.038*ripple);
        wet=smoothstep(-.08,.10,distanceToFront);
        vec3 dry=mix(vec3(.258,.146,.086),vec3(.64,.462,.276),smoothstep(.36,1.15,u));
        dry=mix(dry,vec3(.164,.132,.088),smoothstep(1.27,1.72,u));
        dry+=vec3(.113,.083,.064)*smoothstep(.56,.73,drag.r);
        float salt=1.-smoothstep(.012,.05,abs(u-.82+.05*sin(d*5.3)));
        dry+=salt*vec3(.22,.205,.154);
        vec3 gravel=mix(dry,vec3(.08,.091,.082),wet*(1.-smoothstep(1.06,1.51,u)));
        vec3 pool=mix(vec3(.041,.21,.246),vec3(.112,.428,.375),smoothstep(.28,.86,u));
        float wave=smoothstep(.90,1.35,ripple)*(1.-smoothstep(.34,.81,u));
        pool*=.84+.15*grain.g+.083*ripple;
        diffuseColor.rgb=mix(gravel*dryBrush,pool,wet*bank);
        float seam=1.-smoothstep(.014,.095,abs(u-.77+.05*ripple));
        float lace=seam*(.14+.86*smoothstep(.41,.69,grain.g+.13*ripple));
        glimmer=wet*(bank*vec3(.017,.078,.081)+vec3(.44,.91,1.)*(lace*.54+.37*wave));
      }
      float lead=1.-smoothstep(.04,.19,abs(distanceToFront));
      glimmer+=lead*vec3(.46,.91,1.12)*(vRill.z>.5 ? .32 : 1.-smoothstep(.83,1.12,abs(vRill.x)));
    `).replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      totalEmissiveRadiance+=glimmer;
    `);
  };
  const ground=new T.Mesh(bed(),mat);
  ground.name='白色水痕 · 浅溪与淤泥';
  ground.receiveShadow=true;
  return ground;
}
