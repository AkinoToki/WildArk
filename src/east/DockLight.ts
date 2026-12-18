import * as T from 'three';
import { getBrushField } from '../visuals/BrushField';
import { fieldHorizon, fieldWeather } from '../visuals/WeatherGround';

// Project the same three gaps between the crane rails onto the hull, the
// mud, stems and dust. Coordinates follow the rails' skew (8 m in 35 m).
// The second coordinate runs along the opening, cut by two hanging braces.
const slitProjection = `
  uniform vec4 dockWeather;
  vec2 dockUV(vec3 p){
    float h=14.-p.y;
    return vec2(p.x+.23*(p.z+28.)-.32*h, p.z+28.+.49*h);
  }
  float dockBraces(vec2 q) {
    float k=q.y+.16*(q.x-92.);
    float farRib=smoothstep(.1,.94,abs(k+1.4));
    float nearRib=smoothstep(.35,1.55,abs(k-4.45));
    return .19+.81*farRib*nearRib;
  }
  float dockLight(vec3 p) {
    vec2 q=dockUV(p);
    float edge=abs(mod(q.x-71.,14.)-7.);
    float span=1.-smoothstep(9.,17.,abs(q.y));
    float slot=1.-smoothstep(1.25,3.1,edge);
    return slot*span*dockBraces(q)*(1.-.84*dockWeather.z);
  }
`;

// Reuse the painted steel's surface space. The mask leaves the dark
// windows and wheelhouse interior intact even at grazing angles.
function sunlitMetal(mat:T.MeshStandardMaterial,daylight:{value:number}) {
  const coat=mat.onBeforeCompile, key=mat.customProgramCacheKey();
  mat.customProgramCacheKey=()=>key+'-slipway';
  mat.onBeforeCompile=(shader,renderer)=>{
    coat.call(mat,shader,renderer);
    shader.uniforms.dockWeather=fieldWeather;
    shader.uniforms.dockSun=daylight;
    shader.fragmentShader=slitProjection+'uniform float dockSun;\n'+shader.fragmentShader
      .replace('#include <opaque_fragment>',`
        float opening=dockLight(wfWorld);
        float above=smoothstep(.18,.91,wfGeo.y);
        float facing=.13+.87*above;
        vec3 spill=mix(vec3(.032,.062,.12),vec3(1.,.84,.55),dockSun);
        outgoingLight+=diffuseColor.rgb*spill*opening*facing*(1.08+.71*metalnessFactor);
        #include <opaque_fragment>
      `);
  };
}

// The lowest layers of the slipway are covered in water. Reflect the
// silhouette of the crane rails analytically, without a second camera.
const tide = slitProjection+`
  varying vec3 p;
  uniform sampler2D brush;
  uniform float clock, daylight;
  uniform vec3 horizon;
  #include <fog_pars_fragment>
  void main(){
    vec2 uv=p.xz;
    vec3 grain=texture2D(brush,uv/17.).rgb;
    vec2 bank=abs(uv-vec2(96.,-28.));
    if(max(bank.x-28.,bank.y-15.) + grain.g*2. > 1.) discard;
    vec2 hull=mat2(.87,.49,-.49,.87)*(uv-vec2(95.,-26.));
    float occlusion=smoothstep(0.,3.,length(max(vec2(0.),abs(hull)-vec2(3.8,9.))));
    float light=dockLight(p);
    float shadow=mix(.22,1.25,light)*smoothstep(1.,7.,18.-bank.y);
    float shoal=length((uv-vec2(107.,-19.))*vec2(.04,.15));
    vec3 soil=mix(vec3(.118,.099,.067),vec3(.41,.356,.21),grain.r);
    vec3 ground=soil*shadow*(.21+.83*daylight)*(.62+.48*grain.g);
    vec3 eye=normalize(cameraPosition-p);
    vec2 drift=texture2D(brush,uv*vec2(.38,.076)+vec2(clock*.054,0.)).rg-.5;
    vec2 hit=uv-14.*eye.xz/max(.18,eye.y)+drift*vec2(6.,2.);
    float gap=abs(mod(hit.x+.23*(hit.y+28.)-71.+7.,14.)-7.);
    float highlight=smoothstep(4.9,6.1,gap)*smoothstep(.1,.8,grain.g)
      *(.15+.85*dockBraces(vec2(hit.x,hit.y+28.)));
    vec3 pool=horizon*(.038+(.063+.71*highlight)*pow(max(0.,1.-abs(eye.y)),2.5));
    pool*=.81+.36*drift.y;
    pool+=smoothstep(.69,.80,grain.g+.32*drift.x)*.23*light*daylight;
    float wet=smoothstep(.89,1.06,shoal+.86*grain.r+.38*drift.x);
    gl_FragColor=vec4(mix(ground,pool,wet)*(.17+.83*occlusion),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

const scatter = slitProjection+`
  varying vec3 v;
  uniform sampler2D brush;
  uniform float daylight,clock;
  void main() {
    // v.x rises to the rail. v.yz stays in the same projection as the deck.
    vec2 q=v.yz;
    float edge=abs(q.y-3.)/13.;
    float taper=(1.-smoothstep(.53,1.,edge)) * smoothstep(.0,.28,v.x) * (1.-smoothstep(.84,1.,v.x));
    float depth=gl_FragCoord.z/gl_FragCoord.w;
    float fade=(1.-smoothstep(45.,83.,depth))*smoothstep(1.,6.,depth);
    float strand=texture2D(brush,vec2(q.y*.058+.001*clock,v.x*.034)).r;
    float haze=.42+strand*strand*1.96;
    float shaft=dockBraces(q);
    float streak=1.-smoothstep(.12,.65,abs(q.y-6.8));
    float sun=(.08+.10*shaft+.07*streak)*(.63+.49*v.x)*haze;
    float density=mix(sun,.066,.86*dockWeather.z);
    gl_FragColor=vec4(mix(vec3(.25,.47,.76),vec3(1.,.92,.72),daylight),
      taper*density*(.18+.86*daylight)*fade);
  }
`;

export function lightDock(group:T.Group,receivers:T.MeshStandardMaterial[]) {
  let seed=19721;
  const rnd=()=>((seed=Math.imul(seed,16807)>>>0)/4294967296);
  const clock={value:0}, daylight={value:1};
  const sky={clock,daylight,brush:{value:getBrushField()},horizon:fieldHorizon,dockWeather:fieldWeather};
  for(const receiver of receivers) sunlitMetal(receiver,daylight);
  const water=new T.Mesh(new T.PlaneGeometry(61,35).rotateX(-Math.PI/2),new T.ShaderMaterial({
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),...sky},fog:true,
    vertexShader:`
      varying vec3 p;
      #include <fog_pars_vertex>
      void main(){
        p=(modelMatrix*vec4(position,1.)).xyz;
        vec4 mvPosition=viewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,fragmentShader:tide
  }));
  water.position.set(96,.036,-28);
  water.name='船坞 · 潮水';
  group.add(water);

  const reeds:number[]=[], colors:number[]=[], dust:number[]=[];
  for(let i=0;i<17500;i++){
    const x=68+52*rnd(),z=-42+rnd()*28;
    const sun=Math.hypot(.04*(x-107),.15*(z+19));
    if (sun>1.18 && z>-38.2 && z<-16.8 && rnd()>.03) continue;
    const shade=.59+.27*Math.sin(.33*x-.68*z)+.18*Math.sin(z+.43*x);
    const h=(.24+rnd()*.36)*(.69+shade*.8);
    const tint=new T.Color(sun<1.15?0xe5d39d:0x717054).multiplyScalar(.24+rnd()*.41+.52*shade);
    for(let j=0;j<3;j++){
      const a=i*2.4+j*2.09, k=h*(.46+.53*rnd());
      const w=.012+rnd()*.019;
      const dx=w*Math.cos(a),dz=w*Math.sin(a);
      const ox=x+Math.sin(a)*.083,oz=z+Math.cos(a)*.083;
      const end=ox+Math.sin(a)*.37*k;
      const tip=oz+(Math.cos(a)*.49-.31)*k;
      reeds.push(ox-dx,.027,oz-dz,ox+dx,.027,oz+dz,end,k,tip);
      for(const light of [.086,.19,1.21]) colors.push(tint.r*light,tint.g*light,tint.b*light);
      if(j===1 && i%7===0){
        reeds.push(end,k,tip,end-.019,k+.094,tip+.035,end,k+.16,tip-.021);
        for(const l of [.72,1.29,1.79]) colors.push(tint.r*l,tint.g*l,tint.b*l);
      }
    }
  }
  const field=new T.BufferGeometry();
  field.setAttribute('position',new T.Float32BufferAttribute(reeds,3));
  field.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const stems=new T.Mesh(field,new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true}));
  stems.name='船坞 · 灯芯草';
  stems.material.customProgramCacheKey=()=> 'dock-rushes';
  stems.material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{clock,daylight,dockWeather:fieldWeather});
    shader.vertexShader=slitProjection+'uniform float clock; uniform float daylight;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`
        #include <begin_vertex>
        transformed.z+=position.y*.27*sin(clock*1.9+position.x*.64+position.z*.55);
        float strip=dockLight(position);
        vec3 straw=mix(vec3(.48,.52,.57),vec3(1.54,1.33,.94),strip);
        vColor.rgb*=mix(vec3(.085,.124,.225)*(1.+.4*strip),straw,daylight);
      `);
  };
  // The clumps are scattered in random order. A shorter prefix keeps the
  // same spatial footprint in views from the far side of the plateau.
  const count=field.getAttribute('position').count;
  const eye=new T.Vector3();
  stems.onBeforeRender=(_r,_s,camera)=>{
    eye.setFromMatrixPosition(camera.matrixWorld);
    const reach=Math.hypot(eye.x-95,eye.y,eye.z+26);
    const density=1-T.MathUtils.smoothstep(reach,37,68);
    field.setDrawRange(0,3*Math.floor(count/3*density));
  };
  group.add(stems);

  const pos:number[]=[], rise:number[]=[];
  for(const [x,h] of [[78,12.2],[92,15.8],[106,19.4]]) {
    // Inverse of dockUV. Thin sheets overlap in perspective but stop
    // beneath the roof and never reach past the breakwater.
    const through=(q:number,y:number)=>{
      const z=q-28-.49*(14-y);
      return [x+.32*(14-y)-.23*(z+28),y,z];
    };
    const a=through(16,-2), b=through(-10,-2), c=through(-10,h+1.6), d=through(16,h-2.56);
    pos.push(...a,...b,...c,...c,...d,...a);
    rise.push(0,0,1,1,1,0);
    for(let i=0;i<185;i++) {
      const q=24*rnd()-9.5,y=.6+rnd()*(h-1.45-.16*q);
      const p=through(q,y);
      p[0]+=4.3*rnd()-2.15;
      dust.push(...p);
    }
  }
  const slits=new T.BufferGeometry();
  slits.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  slits.setAttribute('rise',new T.Float32BufferAttribute(rise,1));
  const beams=new T.Mesh(slits,new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
    uniforms:sky,vertexShader:slitProjection+`
      varying vec3 v;
      attribute float rise;
      void main() {
        v=vec3(rise,dockUV(position));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:scatter
  }));
  beams.name='船坞 · 天光';
  beams.material.forceSinglePass=true;
  group.add(beams);
  const particles=new T.BufferGeometry();
  particles.setAttribute('position',new T.Float32BufferAttribute(dust,3));
  // Each mote circles a different point and lights up only as it enters
  // the shaft. Relative size and feathered edges keep the sky clean.
  const flecks=new T.Points(particles,new T.ShaderMaterial({
    uniforms:sky,transparent:true,depthWrite:false,
    vertexShader:slitProjection+`
      uniform float daylight,clock;
      varying vec4 mote;
      void main() {
        vec3 p=position;
        float phase=dot(p,vec3(.83,1.95,.43));
        float t=clock*(.35+.11*sin(phase))+phase;
        p+=vec3(.48*cos(t),.35*sin(t*1.2),.63*sin(t));
        vec4 mv=modelViewMatrix*vec4(p,1.);
        float reach=max(.2,-mv.z);
        float moteLight=dockLight(p)*smoothstep(1.,6.,reach)*(1.-smoothstep(36.,65.,reach));
        mote=vec4(mix(vec3(.52,.76,1.),vec3(1.,.95,.78),daylight),
          moteLight*(.16+.72*daylight)*(.73+.27*sin(2.*phase+clock)));
        gl_PointSize=clamp((45.+19.*cos(phase))/reach,1.25,5.);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      varying vec4 mote;
      void main() {
        vec2 uv=gl_PointCoord-.5;
        gl_FragColor=vec4(mote.rgb,mote.a*(1.-smoothstep(.02,.25,dot(uv,uv))));
      }`
  }));
  particles.computeBoundingSphere();
  particles.boundingSphere!.radius+=1;
  flecks.name='船坞 · 光尘';
  group.add(flecks);
  // Small white swifts bank through the gap. Their wing roots stay on
  // the flight axis while only the outer primaries beat.
  const wings:number[]=[], spread:number[]=[];
  for(let i=0;i<12;i++) {
    const x=74+rnd()*16,y=4.7+rnd()*5.45,z=-40+rnd()*23;
    for(const d of [-1,1]){
      wings.push(x-.075,y,z, x+.11,y,z, x-.004,y+.044,z+d*.19,
        x-.004,y+.044,z+d*.19, x+.11,y,z, x-.078,y+.141,z+d*.45);
      spread.push(0,0,.046,.046,0,.22);
    }
  }
  const flock=new T.BufferGeometry();
  flock.setAttribute('position',new T.Float32BufferAttribute(wings,3));
  flock.setAttribute('span',new T.Float32BufferAttribute(spread,1));
  const birds=new T.Mesh(flock,new T.MeshBasicMaterial({color:0xe4ebeb,side:T.DoubleSide}));
  birds.material.customProgramCacheKey=()=> 'dock-swifts';
  birds.material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{clock});
    shader.vertexShader='uniform float clock; attribute float span;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`
        #include <begin_vertex>
        float phase=clock*.38+position.y*.54;
        transformed.x+=4.*sin(phase);
        transformed.y+=.61*cos(phase*1.7)+span*sin(clock*7.+position.y*3.);
      `);
  };
  flock.computeBoundingSphere();
  flock.boundingSphere!.radius+=5;
  group.add(birds);
  return (time:number,day:number)=>{
    clock.value=time;
    daylight.value=day;
    birds.material.color.setScalar(.12+day*1.24);
  };
}
