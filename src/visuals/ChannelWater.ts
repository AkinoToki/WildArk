import shoreWash from './ShoreWash.glsl?raw';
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
  // Only the dry outer lip slopes into the meadow. Set the channel
  // coordinates past one so this transition cannot carry the wet wash.
  const ring=positions.length/3;
  for(let j=0;j<=56;j++){
    const theta=j*Math.PI/28;
    const radius=1.055+.034*Math.cos(9*theta)+.018*Math.sin(17*theta);
    const x=Math.sin(theta)*radius,z=Math.cos(theta)*radius;
    positions.push(silt.x+x*silt.rx,.001,silt.z+z*silt.rz);
    path.push(x,z,1);
    if(j) indices.push(start+j,ring+j-1,ring+j, start+j,ring+j,start+j+1);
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
      varying float vFloor;
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vRill=channelCoord;
      vBed=position.xz;
      vFloor=position.y;
    `);
    shader.fragmentShader=shoreWash+`
      varying vec3 vRill;
      varying vec2 vBed;
      varying float vFloor;
      uniform float waRillFront,waRillTime;
      uniform sampler2D waRillBrush;
      // Short open faults between shrinking clay plates. Keeping both
      // distances in world units also lets their width survive a close-up.
      vec2 clayCell(vec2 q) {
        vec2 origin=floor(q), p=fract(q);
        float nearD=8.,nextD=8.;
        for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++) {
          vec2 cell=vec2(float(x),float(y));
          vec3 hash=fract((origin+cell).xyx*vec3(.1371,.1533,.0973));
          hash+=dot(hash,hash.yzx+33.33);
          vec2 at=fract((hash.xx+hash.yz)*hash.zy);
          vec2 delta=cell+.14+.72*at-p;
          float d=dot(delta,delta);
          nextD=min(nextD,max(nearD,d));
          nearD=min(nearD,d);
        }
        return sqrt(vec2(nearD,nextD));
      }
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec4 grain=texture2D(waRillBrush,vBed*vec2(.27,.11));
      vec3 drag=texture2D(waRillBrush,(vBed.yx+vBed*.39)*vec2(.49,.43)).rgb;
      // Use the same iron and straw ochres on the fan and the dry bed.
      vec2 bedUV=vBed*vec2(.949,1.)+vec2(.12*vBed.y,-.19*vBed.x);
      vec4 nib=texture2D(waRillBrush,bedUV*vec2(.54,.94));
      vec2 cell=clayCell(bedUV*1.87+.245*(grain.rg-.5)+.085*(nib.rg-.5));
      float crack=cell.y-cell.x;
      float filterWidth=clamp(fwidth(crack)*.66,.013,.135);
      float opening=smoothstep(.37,.73,.52*grain.g+.19*drag.g+.34*nib.r);
      float split=1.-smoothstep(.007,.041+filterWidth,crack);
      float line=(1.-smoothstep(.063,.133+filterWidth,crack))-split;
      float fissure=split*opening*(1.-smoothstep(.055,.138,filterWidth));
      float clayLip=line*opening*(1.-smoothstep(.05,.14,filterWidth));
      float fleck=smoothstep(.54,.75,nib.r+.17*grain.a+.12*drag.g);
      float dryBrush=.33+.8*grain.r+.15*drag.b+.33*fleck+.112*nib.g;
      float wet,distanceToFront;
      vec3 glimmer=vec3(0.);
      if(vRill.z>.5){
        float edge=length(vRill.xy);
        float depth=(vRill.y+1.)*1.67+.56*abs(vRill.x)+.18*(grain.g-.5);
        distanceToFront=waRillFront-${soilStart.toFixed(3)}-depth;
        wet=smoothstep(-.24,.22,distanceToFront)*(1.-smoothstep(.975,1.,edge));
        // A delta fans out from the downstream toe. Keep the furrows in
        // the same places before and after the player lets the water in.
        vec2 fan=vRill.xy;
        float drift=sin(5.6*fan.y+grain.r)*.071+.116*(drag.g-.5);
        float run=fan.x-.06+.202*fan.y+drift;
        float forks=abs(abs(run)-(.043+.39*smoothstep(-.87,.39,fan.y)));
        float gully=min(abs(run),forks*1.63);
        float reach=1.-smoothstep(-.51,.91,fan.y+.215*abs(run)+.156*nib.g);
        float furrow=(1.-smoothstep(.017,.071+.085*grain.r,gully))*reach;
        float toe=(1.-smoothstep(.009,.026,abs(gully-.101)))*reach;
        float outer=smoothstep(.814,.999,edge+.072*(grain.g-.5));
        float crest=1.-smoothstep(.044,.17,abs(edge-.767+.086*drag.g));
        vec3 bare=mix(vec3(.254,.138,.073),vec3(.594,.381,.19),.64*grain.g+.36*nib.g);
        bare*=1.-.44*furrow;
        bare*=mix(.82,1.16,smoothstep(.21,.85,grain.r+.34*(nib.g-.5)));
        bare+=vec3(.171,.157,.105)*(.52*toe+clayLip+.41*crest);
        bare*=1.-.77*fissure;
        float salt=smoothstep(.55,.79,.62*grain.r+.38*drag.r+.16*nib.a);
        bare=mix(bare,vec3(.65,.48,.273),.47*salt+.34*outer);
        float margin=smoothstep(.81,1.03,edge+.23*(nib.g-.5)+.18*(grain.r-.5));
        bare=mix(bare,vec3(.127,.131,.063)*(.71+.83*drag.g),margin*.73);
        vec3 mud=mix(vec3(.073,.049,.027),vec3(.174,.126,.053),nib.g);
        mud*=1.-.48*fissure;
        mud=mix(mud,vec3(.08,.211,.116),outer*.87+crest*.13);
        float trickle=furrow*(.91-.46*fleck);
        vec3 clay=mix(bare,mud,wet);
        clay=mix(clay,vec3(.016,.277,.293),wet*trickle);
        float lip=smoothstep(.921,1.065,edge+.06*(grain.g-.5));
        clay=mix(clay,vec3(.052,.109,.065),lip*(1.-.7*wet));
        diffuseColor.rgb=clay*dryBrush;
        vec4 ripples=texture2D(waRillBrush,(vBed-vec2(.02,.56)*waRillTime)*vec2(.117,.42));
        float sunSpot=smoothstep(.51,.73,.53*ripples.g+.28*drag.g+.33*nib.a);
        float sheen=smoothstep(.52,.72,.6*drag.g+.4*grain.g);
        glimmer=wet*(vec3(.036,.055,.091)*sheen+trickle*vec3(.128,.59,.62)*(.44+sunSpot));
        glimmer+=wet*trickle*vec3(.63,.95,1.)*ripples.a;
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
        // Dark pebbles remain visible through the shoals. Two broken
        // light bands track the current rather than the pixel grid.
        vec2 st=vec2(transverse,d);
        vec4 eddy=texture2D(waRillBrush,vec2(st.x*.29+.033*ripple,(st.y-1.64*t)*.36));
        float plume=sin(2.9*st.y-4.1*t+4.4*st.x+1.4*eddy.g);
        float sheen=smoothstep(.37,.79,.49*eddy.r+.38*grain.r+.31*eddy.g+.15*plume);
        // Follow the real channel cross-section. The bank at y=.082
        // holds up to 31 mm over the bed, tapering at the leading edge.
        float head=.051+.031*smoothstep(-.08,.48,distanceToFront)+.002*ripple;
        float depth=waDepth(head,vFloor);
        float full=smoothstep(.0,.0305,depth);
        vec3 pool=mix(vec3(.076,.444,.412),vec3(.014,.145,.235),full);
        float wave=smoothstep(.84,1.37,ripple+.34*(eddy.r-.5))*(1.-smoothstep(.37,.8,u));
        pool*=.62+.29*grain.g+.12*ripple+.28*sheen;
        pool=mix(pool,vec3(.095,.162,.132),.36*fleck);
        gravel*=1.-.59*fissure*(1.-wet);
        gravel+=vec3(.113,.099,.064)*clayLip*(1.-wet);
        diffuseColor.rgb=mix(gravel*dryBrush,pool,wet*bank*(.33+.61*full));
        float seam=1.-smoothstep(.014,.099,abs(u-.77+.05*ripple));
        float lace=seam*(.16+.84*smoothstep(.41,.68,grain.g+.18*ripple));
        float bankMetres=max(0.,.97-u)*.53;
        lace=max(lace,.72*waShoreWash(bankMetres,depth,pulse*.64,eddy.r,length(fwidth(vBed)))
          *smoothstep(.1,.32,u)*bank);
        float streak=1.-smoothstep(.023,.19,abs(.75*plume+.18*ripple+eddy.g-.5));
        float enamel=.071*sheen+.31*wave+.28*streak*(.18+sheen)+.28*eddy.a;
        glimmer=wet*(bank*(vec3(.013,.102,.119)+vec3(.51,.78,.89)*enamel)
          +vec3(.57,.93,1.)*lace*.66);
      }
      float lead=1.-smoothstep(.04,.19,abs(distanceToFront));
      float width=vRill.z>.5 ? .32*(1.-smoothstep(.975,1.,length(vRill.xy)))
        : 1.-smoothstep(.83,1.12,abs(vRill.x));
      glimmer+=lead*vec3(.46,.91,1.12)*width;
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
