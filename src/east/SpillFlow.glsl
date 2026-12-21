#include <fog_pars_fragment>
varying vec4 course;
varying vec3 site;
varying float alpha;

void main() {
  float kind=course.z,seed=course.w;
  float day=(1.-uNight)*(.97-.62*uDusk)*(1.-.53*uWeather.x);
  float sun=cloudVisibility(uPigment,site);
  vec3 blaze=uHorizon*.93+uSunColor*(.21+.64*day)*(.27+.73*sun);
  vec3 deep=uHorizon*vec3(.018,.32,.452);
  vec3 jade=blaze*vec3(.174,.815,.894);
  vec3 white=blaze*vec3(.97,1.08,1.11)+uHorizon*.17;
  float opacity=alpha;
  vec3 col=jade;
  if(kind<1.5) {
    bool fringe=kind>.5;
    float v=course.y;
    float time=v*(fringe?1.15:1.59)-uTime;
    float u=course.x;
    float swirl=sin(6.283*u);
    vec2 q=vec2((fringe?.18*u:.42*cos(6.283*u)+.061*swirl)+.016*sin(time*17.+seed)+seed,time*.32);
    vec4 mass=texture2D(uPigment,q);
    vec4 streak=texture2D(uPigment,q*vec2(1.43,1.42)+.021*mass.rg+vec2(.0,.069*uTime));
    float turbulence=texture2D(uNoise,q*vec2(.84,1.14)+.12*streak.rr).r;
    float water=.37*mass.r+.28*streak.r+.35*turbulence+.142*(streak.g-.5);
    float wet=smoothstep(.32,.67,water);
    float roll=fringe ? .5 : swirl;
    float glitter=smoothstep(.57,.74,water+.16*(streak.g-.5));
    float crest=(1.-smoothstep(.0,2.1,abs(site.y-6.28)))*max(.0,roll);
    float froth=smoothstep(.71,1.08,v+.21*(turbulence-.5));
    float rim=smoothstep(.3,.8,streak.g+.21*water);
    float light=clamp(.24+.42*wet+.12*roll+.16*froth,.0,1.);
    col=mix(deep,jade,light)*vec3(.67,.89,.96);
    float torn=texture2D(uNoise,vec2(site.x*.337,site.y*.175)+.15*uTime+.2*mass.rg).r;
    col=mix(col,white,clamp(glitter*.47+crest*(.32+rim*.46)+froth*rim*.46,.0,1.));
    col*=.5+.5*(1.-smoothstep(47.12,48.46,site.z));
    col*=.84+.29*torn;
    opacity=fringe ? smoothstep(.34,.71,mix(wet,torn,.47))*sin(3.14159*u)*.57 : .61+.26*wet;
    float edge=1.-abs(roll);
    if(!fringe) {
      opacity*=1.-smoothstep(.36,.97,edge)*(.92-.61*wet);
      // Intersections of successive turns can otherwise stencil bright
      // rectangular facets where the two sides of the sheet overlap.
      if (gl_FrontFacing) opacity*=.24;
    }
    if (fringe) col=mix(col,white,.22+.18*torn);
    opacity*=smoothstep(.0,.21,site.y);
  } else {
    vec2 corner=course.xy*2.-1.;
    vec2 q=corner*.31+vec2(seed,.16*uTime-seed);
    float mist=1.-smoothstep(.0,1.,dot(corner,corner));
    float fray=texture2D(uPigment,q).g;
    col=mix(jade,white,.54+.35*fray);
    opacity*=mist*(kind>2.5?.96:.155+.193*fray);
  }
  float distanceToEye=distance(site,cameraPosition);
  if(kind==1. || kind>2.5) opacity*=1.-smoothstep(28.,57.,distanceToEye);
  opacity*=smoothstep(.48,2.94,distanceToEye);
  gl_FragColor=vec4(col,opacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
