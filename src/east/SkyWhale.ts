import * as T from 'three';
import { whalePosition } from './WhaleOrbit';

// Nose points to +X. Each cross-section has a separately traced keel and
// spine so the head can be broad and flat without making the flukes bulky.
const sections = [
  // longitudinal station, spine, keel, half beam
  [-14,.33,.33,0],[-13,.79,-.1,.64],[-11,.78,-.56,.59],[-9,1.02,-1,.81],
  [-7,1.59,-1.46,1.24],[-4,2.36,-2.18,1.93],[-1,2.97,-2.96,2.67],
  [2,3.34,-3.40,3.06],[5,3.38,-3.49,3.43],[8,3.01,-3.18,3.47],
  [10,2.47,-2.75,3.27],[12,2.02,-2.2,2.78],[14,1.68,-1.37,2.16],
  [15.1,1.42,-.76,1.64],[15.77,1.11,-.22,1.09],[16.02,.79,.21,.55],[16.09,.53,.53,0],
];
type P = [number,number,number];
const {cos,sin,PI}=Math;
function sculpt() {
  const p:number[]=[], chart:number[]=[], triangles:number[]=[];
  const seams:number[][]=[];
  function skin(rows:number,cols:number,kind:number,
    shape:(s:number,a:number)=>P) {
    const start=p.length/3;
    for(let i=0;i<=rows;i++) for(let j=0;j<=cols;j++) {
      const s=i/rows,a=(j%cols)*2*PI/cols;
      if(j===0) seams.push([p.length/3,p.length/3+cols]);
      p.push(...shape(s,a));
      chart.push(s,sin(a),kind);
      if (i && j) {
        const k=start+i*(cols+1)+j, h=k-cols-1;
        triangles.push(h-1,k-1,k,h-1,k,h);
      }
    }
  }
  const profiles=[0,1,2,3].map(k=>{
    const spline=new T.CatmullRomCurve3(sections.map((v,i)=>new T.Vector3(i,v[k],0)),false,'catmullrom',.4);
    return spline.getPoints(64);
  });
  skin(64,36,0,(s,a)=>{
    const [x,top,low,w]=profiles.map(line=>line[s*64].y);
    const y=sin(a);
    const pleat=1+.012*Math.cos(a*28)*Math.max(-y,0)*T.MathUtils.smoothstep(x,0,8);
    return [x,(top+low+(top-low)*y*pleat)/2,w*cos(a)*pleat];
  });
  for(const side of [-1,1]) {
    // Serrated, long pectoral fins. The thin leading edge arcs downwards,
    // while their tips roll back up into the current.
    skin(34,14,1,(t,a)=>{
      const u=Math.sqrt(1-t)*(.96+.45*sin(t*PI));
      const edge=cos(a);
      const knuckle=Math.pow(Math.max(0,edge),4)*sin(t*44)*.12;
      const x=6.4-t*(3.9+t*4)+u*(1.51*edge+knuckle);
      return [x,-1.28-3.4*t-.96*sin(PI*t)+u*(.57*sin(a)+edge*.22),
        side*(2.45+8.45*t-.82*t*t)];
    });
    // Swept flukes with a central notch, tapered in both axes.
    skin(22,14,2,(t,a)=>{
      const u=Math.sqrt(1-t);
      const x=-13.12-4.46*t*t-(1-Math.exp(-14*t))*.65;
      return [x+u*(2.32-.84*t)*cos(a),.18+.65*t*t+u*(.41*sin(a)+.19*cos(a)),side*5.69*t];
    });
  }
  skin(12,10,3,(t,a)=>[-5.1-1.36*t+1.55*cos(a)*(1-t)**2,1.84+t*1.51,.38*sin(a)*(1-t)]);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('chart',new T.Float32BufferAttribute(chart,3));
  g.setIndex(triangles);
  g.computeVertexNormals();
  const n=g.getAttribute('normal') as T.BufferAttribute;
  const sum=new T.Vector3(), right=new T.Vector3();
  for(const [a,b] of seams){
    sum.fromBufferAttribute(n,a).add(right.fromBufferAttribute(n,b)).normalize();
    for(const j of [a,b]) n.setXYZ(j,sum.x,sum.y,sum.z);
  }
  g.boundingSphere=new T.Sphere(new T.Vector3(),23);
  return g;
}

// Share the travelling wave between the body and the roots of its trails.
const motion=`
  uniform float clock;
  vec3 swim(vec3 p) {
    float u=smoothstep(-3.,16.,-p.x);
    float phase=clock*1.38+p.x*.186;
    p.y+=sin(phase)*(.08+2.27*u);
    p.z+=cos(.59*phase)*u*.67;
    if(p.x>-6.){
      float wing=max(0.,abs(p.z)-3.4);
      p.y+=wing*(sin(clock*.78+.21*wing)*.34+.1);
    } else p.y+=.097*p.z*sin(phase-.53);
    return p;
  }`;

function enamel(uniforms:Record<string,T.IUniform>) {
  return new T.ShaderMaterial({
    uniforms,side:T.DoubleSide,
    vertexShader:motion+`
      attribute vec3 chart;
      varying vec3 axis, local, unitN, eye;
      void main() {
        axis=chart;
        local=position;
        vec3 p=swim(position);
        vec4 w=modelMatrix*vec4(p,1.);
        vec3 tangent=swim(position+vec3(.1,0.,0.))-p;
        vec3 across=swim(position+vec3(0.,0.,.1))-p;
        vec3 shade=vec3(normal.x-dot(normal.yz,tangent.yz)*10.,normal.y,normal.z-10.*normal.y*across.y);
        unitN=mat3(modelMatrix)*(dot(shade,shade)>.001?shade:vec3(0.,1.,0.));
        eye=cameraPosition-w.xyz;
        gl_Position=projectionMatrix*viewMatrix*w;
      }
    `,
    fragmentShader:`
      uniform float light,clock;
      varying vec3 axis,local,unitN,eye;
      float hash(vec2 a){return fract(41.71*fract(dot(a,vec2(.1391, .6473))+sin(a.x+a.y)));}
      void main() {
        vec3 n=normalize(unitN), v=normalize(eye);
        n*=dot(v,n)<0.?-1.:1.;
        float facing=max(dot(n,v),0.);
        float rim=pow(1.-facing,2.3);
        float x=local.x, h=axis.y, t=axis.x;
        vec3 sky=vec3(.28,.58,1.), honey=vec3(1.52,.99,.43);
        float surf=sin(.54*x+3.*h)+.55*sin(1.32*x+7.*h)+.25*sin(2.21*x+5.*h);
        float edge=0., pearl=0., glimmer=0., gold=0.;
        if(axis.z<.5){
          // Pleated underside and a long, very slightly upturned jaw.
          float jaw=-.23+.36*smoothstep(9.45,15.85,x);
          float line=h-jaw+.024*surf;
          pearl=1.-smoothstep(-.09,.07,line);
          float pleats=cos(28.*asin(clamp(h,-.999,.999))+.12*x);
          pearl*=1.-.24*smoothstep(.68,1.,pleats)*smoothstep(-1.,6.,x);
          float mouth=(1.-smoothstep(.012,.043,abs(line)))*smoothstep(8.9,9.6,x);
          pearl*=1.-mouth;
          float e=length(vec2(x-8.46,3.*(h+.071)));
          edge=max(mouth,1.-smoothstep(.25,.29,e));
          gold+=1.-smoothstep(.13,.19,e);
          // Polaris and a loose double strand of icy specks along each side.
          vec2 coord=vec2(x*.88+1.7*h,h*5.);
          vec2 tile=floor(coord);
          float seed=hash(tile);
          vec2 delta=fract(coord)-(.23+.52*vec2(seed,hash(tile+2.)));
          float rad=length(delta);
          float belt=1.-smoothstep(.08,.51,abs(h-.25-.12*surf));
          glimmer=(1.-smoothstep(.04,.12,rad))*belt;
          if(seed>.69){
            float star=min(abs(delta.x),abs(delta.y));
            gold+=belt*(1.-smoothstep(.016,.047,star))*(1.-smoothstep(.05,.36,rad));
          }
          float cord=h-.28-.19*sin(.7*x);
          gold+=.56*(1.-smoothstep(.0,.024,abs(cord)))*smoothstep(-12.,-4.,x)*(1.-smoothstep(4.,7.,x));
        } else {
          pearl=smoothstep(.15,.7,t+.21*surf);
          if(axis.z>1.5) pearl*=.54;
          if(axis.z>2.5) pearl=0.;
          gold=.59*smoothstep(.86,1.,t)+.46*(1.-smoothstep(.016,.031,abs(t-.69)));
          glimmer=.31*smoothstep(.38,.72,t)*pow(max(0.,cos(x*6.1)),10.);
        }
        float key=max(0.,dot(n,normalize(vec3(.36,.74,.45))));
        vec3 base=mix(vec3(.012,.027,.089),vec3(.073,.23,.44),clamp(.45+.31*h+.19*surf,0.,1.));
        base=mix(base,vec3(.83,.91,1.),pearl)*(1.-.8*edge);
        vec3 c=base*mix(vec3(.064,.15,.34),vec3(.52,.65,.85),light);
        c+=base*vec3(1.29,1.12,.84)*key*(.18+light);
        c+=sky*rim*mix(.92,.42,light);
        c+=(sky*glimmer*1.69+honey*gold)*(1.21+.34*sin(2.*clock+x));
        c=mix(c,mix(vec3(.026,.057,.16),vec3(.76,.87,1.),light),smoothstep(32.,185.,length(eye))*.94);
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
}

function wake(uniforms:Record<string,T.IUniform>) {
  const points:number[]=[];
  for(let i=0;i<205;i++){
    points.push(i*.61803399%1,Math.sin(i*23.822),Math.cos(i*68.321));
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(points,3));
  g.boundingSphere=new T.Sphere(new T.Vector3(-22,0,0),20);
  return new T.Points(g,new T.ShaderMaterial({
    uniforms, transparent:true, depthWrite:false, blending:T.AdditiveBlending,
    vertexShader:motion+`
      varying float strength, sparkle;
      void main(){
        float seed=position.x;
        float t=fract(seed+clock*.114);
        vec3 p=swim(vec3(-14.9-2.*abs(position.y),.51,position.y*5.3));
        p.x-=18.*t;
        p.y+=position.z*(.6+4.*t)+t*1.6;
        p.z+=position.y*4.*t;
        sparkle=cos(seed*17.+clock*1.6)*.5+.5;
        strength=(1.-t)*(.31+.69*sparkle)*smoothstep(.0,.09,t);
        vec4 pos=modelViewMatrix*vec4(p,1.);
        gl_PointSize=clamp(94./max(1.,-pos.z),1.,6.);
        gl_Position=projectionMatrix*pos;
      }`,
    fragmentShader:`
      varying float strength, sparkle;
      void main(){
        float a=1.-smoothstep(.03,.45,length(gl_PointCoord-.5));
        gl_FragColor=vec4(mix(vec3(.35,.69,1.),vec3(1.,.84,.6),sparkle),a*strength);
      }`
  }));
}

// Paired strips of refracted light shed from the outer flukes. The same
// phase and wavelength continue behind the tail without any history buffers.
function filaments(uniforms:Record<string,T.IUniform>) {
  const g=new T.BufferGeometry();
  const vertices:number[]=[],indices:number[]=[];
  for(const side of [-1,1]) {
    for(let i=0;i<=44;i++) {
      const j=vertices.length/3;
      if(i>0) indices.push(j-2,j-1,j,j,j-1,j+1);
      vertices.push(i/44,-1,side,i/44,1,side);
    }
  }
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  g.setIndex(indices);
  g.boundingSphere=new T.Sphere(new T.Vector3(-24,0,0),16);
  const m=new T.ShaderMaterial({
    uniforms,side:T.DoubleSide,transparent:true,forceSinglePass:true,depthWrite:false,
    blending:T.AdditiveBlending,
    vertexShader:motion+`
      varying vec2 u;
      void main(){
        u=position.xy;
        float t=u.x;
        vec3 p=swim(vec3(-17.24-18.*t,.71,position.z*5.05));
        p.y+=u.y*(.17+1.14*t)+.75*sin(t*5.+clock)*t;
        p.z+=t*position.z*(.87+sin(t*4.+clock*.43));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform float light;
      varying vec2 u;
      void main(){
        float d=abs(u.y);
        float falloff=(1.-u.x)*(1.-u.x);
        float a=(.44*(1.-smoothstep(.01,.14,d))+.17*(1.-smoothstep(.05,1.,d)))*falloff;
        gl_FragColor=vec4(mix(vec3(.29,.66,1.),vec3(1.,.91,.72),light),a);
      }`
  });
  return new T.Mesh(g,m);
}

export function skyWhale(parent:T.Group) {
  const pod=new T.Group();
  pod.name='逐云台地 · 星潮云鲸';
  const uniforms={clock:{value:0},light:{value:1}};
  pod.add(new T.Mesh(sculpt(),enamel(uniforms)), wake(uniforms), filaments(uniforms));
  parent.add(pod);
  const update=(elapsed:number,daylight:number)=>{
    uniforms.clock.value=elapsed;
    uniforms.light.value=daylight;
    // Flatten the eastern turn to pass between the two tilted arches.
    // Face the tangent of the orbit, rather than reversing at the end.
    const a=elapsed*.065, s=sin(a), c=cos(a);
    whalePosition(pod.position,elapsed);
    pod.rotation.set(.12*sin(a),Math.atan2(-5.5*s,(17-14*s)*c),.082*cos(elapsed*.51)+.17*sin(2*a),'YXZ');
  };
  update(0,1);
  return update;
}
