// World-space film on the existing grade. Its wet outline and the dry centre
// agree with inSpillway. Only the last few centimetres of foam use noise.
uniform sampler2D sluiceBrush, waveNoise;
uniform vec4 pad, dryRock;
uniform float weirPitch, riverTime, night, dusk;
uniform vec4 waterWeather;
uniform vec3 lowSky, zenith, solar, beamDir;
varying vec3 apron;

float outlet(float x) {
  return weirPitch*clamp(floor((x-pad.x)/weirPitch+.5),-1.,1.)+pad.x;
}

// The sky, parapet, three outlets and the long shafts of water have very
// different silhouettes. Reflect their actual heights in the perturbed ray.
vec3 waterView(vec3 p,vec3 ray,float grain) {
  vec3 sky=mix(lowSky,zenith,clamp(ray.y,.0,.9));
  if(ray.z<.003) return sky*.81;
  float t=(48.-p.z)/ray.z;
  vec2 q=p.xy+ray.xy*t;
  // A reflected opening should not turn into a flashing silhouette
  // when the reflected ray crosses the horizon at a glancing angle.
  float inWall=(1.-smoothstep(21.,22.,abs(q.x-pad.x)))*(1.-smoothstep(10.95,11.48,q.y));
  vec2 aperture=vec2(q.x-outlet(q.x),q.y-7.43);
  float hole=1.-smoothstep(1.48,2.24,length(aperture));
  vec3 arch=lowSky*vec3(.084,.27,.41)*(1.-hole*.87)*(.7+.5*grain);
  float lip=1.-smoothstep(.0,.21,abs(q.y-11.1));
  arch+=solar*lip*.32;
  float fallTime=(44.58-p.z)/ray.z;
  vec2 fall=p.xy+fallTime*ray.xy;
  float splash=(1.-smoothstep(.81,2.11,abs(fall.x-outlet(fall.x))+.53*grain))
             *(1.-smoothstep(4.5,6.6,fall.y))*step(0.,fallTime);
  vec3 returnLight=mix(sky,arch,inWall*(.29+.71*smoothstep(-3.7,2.1,q.y)));
  return mix(returnLight,(lowSky+solar*.42)*vec3(.26,.85,1.0)*(.64+grain),splash);
}

vec3 spillSurface(vec3 direct) {
  vec3 p=apron;
  float clock=riverTime;
  float rainLevel=waterWeather.x;
  vec2 at=p.xz-pad.xz;
  float dx=abs(at.x);
  float rim=min(min(at.y,pad.y-dx),pad.y-dx+at.y-pad.w);
  vec2 bank=(p.xz-dryRock.xy)/dryRock.zw;
  float island=(length(bank)-1.)*dryRock.w;
  vec4 bed=texture2D(sluiceBrush,p.xz*vec2(.081,.13),-1.2);
  vec4 grain=texture2D(sluiceBrush,p.xz*vec2(.29,.83)+vec2(.23,.49),-1.7);
  float fleck=.6*bed.r+.29*grain.r+.11*grain.g;
  float fringe=(fleck-.5)*.51;
  float footprint=length(fwidth(p.xz));
  if (rim+.34*fringe<-.58) discard;

  vec2 plunge=p.xz-vec2(outlet(p.x),44.58);
  float r=length(plunge*vec2(.72,1.));
  float radial=1.-smoothstep(1.1,4.19,r);
  // Angled bands break up the specular streaks even at grazing incidence.
  // Limit the longest footprint of a brush stroke in that direction.
  vec2 s=mat2(.985,.17,-.17,.985)*p.xz;
  vec2 flow=vec2(.024,.049)*clock;
  float chop=texture2D(waveNoise,p.xz*vec2(.09,.21)+flow,-1.4).r;
  vec4 swell=texture2D(sluiceBrush,s*vec2(.055,.152)+flow+.064*bed.rg,-1.65);
  vec4 wave=texture2D(sluiceBrush,p.zx*vec2(.324,.083)+flow.yx*1.34+.063*swell.rg,-1.21);
  vec4 fine=texture2D(sluiceBrush,s*vec2(.159,.694)+flow*2.4+.036*wave.rg,-1.34);
  float cycle=sin(8.2*r-6.4*clock+wave.g+3.*swell.g);
  float pulse=radial*cycle;

  vec2 kick,drip=vec2(0.);
  float stepRing=footWake(p.xz,kick);
  float shower=rainLevel>.01 ? showerRings(p.xz,clock,drip)*rainLevel : 0.;
  vec2 ripple=(swell.rg-.5)+.68*(wave.gr-.5)+.44*(fine.rg-.5)+.82*(chop-.5);
  ripple+=.37*pulse*plunge/max(.08,r)+1.17*kick+rainLevel*drip;
  // Bound the normal variance once one pixel spans several ripples.
  float quiet=smoothstep(.07,.59,footprint);
  vec3 n=normalize(vec3(.37*ripple.x,1.,.54*ripple.y)*vec3(1.-.4*quiet,1.,1.-.46*quiet));
  vec3 sight=normalize(cameraPosition-p);
  vec3 ray=reflect(-sight,n);
  float grazing=1.-clamp(dot(n,sight),.0,1.);
  float nearShore=min(island+fringe,rim)+.066*wave.r;
  // A 0.018 m film over the level apron. The same dry island and bevels
  // determine how much paving is visible through the moving water.
  float bedY=mix(p.y,0.,smoothstep(.0,1.35,nearShore));
  float column=waDepth(p.y,bedY);
  float shallow=1.-smoothstep(.001,.018,column);
  float day=(1.-night)*(1.-.7*dusk)*(1.-.69*rainLevel);
  float glimmer=smoothstep(.51,.82,.61*wave.r+.24*fine.g+.15*grain.r+.22*pulse);
  float breaker=(1.-smoothstep(.0,.17,abs(nearShore+.09*cycle)))*(.26+.82*glimmer+.43*grain.g);
  breaker=max(breaker,.88*waShoreWash(nearShore,column,clock*1.44+2.*wave.r,grain.g,footprint));
  float impact=1.-smoothstep(.69,2.16,r+.37*cycle-.34*wave.g);
  float ring=1.-smoothstep(.02,.39+min(.61,footprint),abs(sin(5.6*r-3.68*clock+2.4*chop+.6*grain.r)));
  float skirt=(1.-smoothstep(1.35,3.61,r))*smoothstep(.42,1.51,r);
  float foam=skirt*ring*smoothstep(.27,.64,.61*wave.g+.39*grain.r);
  float cap=clamp(impact*(.47+.5*wave.g+.49*glimmer)+breaker+.77*foam+stepRing+.5*shower,0.,1.);
  vec3 scatter=mix(vec3(.008,.302,.34),vec3(.21,.85,.76),.43*shallow+.35*glimmer+.19*bed.r);
  vec3 lightColor=mix(lowSky,direct,.47);
  vec3 bright=(lowSky+solar*(.17+.3*day))*vec3(.96,1.15,1.12);
  vec3 bounce=waterView(p,ray,wave.r);
  float person=reflectedFigure(p,ray,swell.g);
  vec3 color=lightColor*scatter*(.82+.44*swell.g+.072*pulse+.36*(chop-.5));
  color=mix(color,bounce,(.17+.42*pow(grazing,2.1))*(1.-.47*impact));
  color=mix(color,color*.21+lowSky*vec3(.011,.033,.04),person*.91);
  float sparkle=smoothstep(.599,.753,.49*fine.g+.32*wave.g+.19*swell.r+.094*pulse);
  float flash=pow(max(.0,dot(ray,beamDir)),107.);
  color+=solar*(flash*2.7+1.08*sparkle*(.19+grazing))*day;
  color+=bright*glimmer*.19;
  color+=vec3(.018,.118,.104)*day*shallow*(.73+.62*grain.r);
  color=mix(color,bright,cap*.88);

  // Open stone keys are bleached on top and blue where the film laps
  // against them. Offset the joints in alternating courses.
  vec2 slab=p.xz*vec2(.38,.64);
  slab.x+=floor(slab.y)*.43+.006*grain.r;
  vec2 edge=abs(fract(slab)-.5);
  float seam=smoothstep(.478,.495,max(edge.x,edge.y))*(.7-.5*grain.g);
  vec3 rock=(.69+.44*fleck-seam)*vec3(1.,.936,.817);
  rock*=mix(direct,lowSky+solar*.32,.18);
  rock*=mix(vec3(.39,.51,.56),vec3(1.),smoothstep(-.5,.1,rim));
  rock=mix(rock,(lowSky*.8+solar*.63)*vec3(1.,.877,.62)*(.76+.36*fleck-.35*seam),
      .5*day*(1.-smoothstep(.0,.38,island)));
  color=mix(color,rock*vec3(.34,.58,.62),.29*shallow*(1.-cap));
  float dry=1.-smoothstep(-.148,.007,nearShore);
  vec3 paving=mix(color,rock*(1.-.33*shallow*exp(-3.*abs(nearShore))),dry);
  return paving*(1.-wetContact(p)*vec3(.93,.85,.71));
}
