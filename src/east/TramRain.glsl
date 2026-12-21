// The avenue's glass-fronted blocks stand on both banks of the rail bed.
// Analytically intersect the reflected ray with those fronts. There is no
// second scene render and nothing to allocate when a shower begins.
vec3 tramReflection(vec3 point, vec3 ray, vec3 horizon, float lamps, float blur) {
  float south = step(0.,ray.z);
  float gap = mix(8.25,7.4,south);
  float reach = (gap-abs(point.z-23.)*sign(ray.z*(point.z-23.)))/max(.014,abs(ray.z));
  vec2 hit = point.xy + reach * ray.xy;
  // Height changes at the alley openings and the two service towers.
  vec3 span = mix(vec3(102.5,121.,136.1),vec3(105.2,119.7,136.4),south);
  vec3 width = mix(vec3(4.6,5.45,6.7),vec3(6.05,5.9,6.45),south);
  vec3 height = mix(vec3(6.76,13.52,61.66),vec3(16.9,49.52,20.28),south);
  vec3 block = 1.-smoothstep(width-.1,width+vec3(.47+blur),abs(vec3(hit.x)-span));
  float depth = dot(block,height);
  float wall = (1.-smoothstep(depth-.36,depth+1.,hit.y)) * (1.-smoothstep(31.,72.,reach));
  vec2 bay = hit*vec2(.43,.296);
  float pane = smoothstep(.06,.13,fract(bay.x))*smoothstep(.11,.22,fract(bay.y));
  float lit = step(.874,fract(sin(dot(floor(bay),vec2(51.,17.)))*123.4));
  vec3 windows = horizon * vec3(.106,.152,.211)*(.93-.62*pane);
  windows += lamps * vec3(1.21,.464,.133)*lit*pane*.7;
  float opening = 1.-smoothstep(.067,.46,abs(ray.z));
  vec3 sky = horizon * (.65 + .92*opening + .17*ray.y);
  return mix(sky,windows,wall);
}

// Sparse rings break up a sheet of reflected sky. Keep radii in world units,
// and fade when a projected arc would be narrower than one pixel.
float showerRings(vec2 point, float clock, out vec2 slope) {
  vec2 cell = point * 1.43;
  vec2 key = floor(cell);
  vec3 h = fract(vec3(key.xyx)*vec3(.115,.132,.171));
  h += dot(h,h.zxy+29.41);
  h = fract((h.xxy+h.yzx)*h.zyx);
  vec2 delta = fract(cell)-.5-.32*(h.xy-.5);
  float r = length(delta);
  float t = fract(clock * (.91+.33*h.x) + h.z);
  float radius = .33*t;
  float footprint = min(.37,length(fwidth(cell)));
  float width = .012+.37*footprint;
  float crest = 1.-smoothstep(0.,width,abs(r-radius));
  float wake = 1.-smoothstep(0.,width,abs(r-radius+.054));
  float contrast = smoothstep(.0,.08,t)*(1.-smoothstep(.38,.96,t))
                 *(1.-smoothstep(.026,.179,footprint));
  slope = (crest-wake*.54)*contrast*delta/max(.001,r);
  float brokenArc = smoothstep(.08,.77,.53+.31*sin(delta.x*15.+h.x*6.28)+.27*sin(delta.y*26.+h.y*6.28));
  return crest * contrast * brokenArc * (.25+.75*h.y);
}

vec3 rainOnTramway(vec3 color, vec3 p, float paint, vec4 brush, vec4 stone, vec4 weather, float lamps) {
  if (weather.y<.001 || abs(vWeatherNormal.y)<.79) return color;
  float access = exposedWetness(1.,p);
  // Filtered roof samples soften the edge of the span. The film remains
  // after a shower, but no fresh rings form when rain has stopped.
  float wet = weather.y*access;
  if (wet<.001) return color;
  float rail = step(3.5,paint)*(1.-step(4.5,paint));
  vec2 strokeUV = mat2(.88,-.47,.47,.88)*p.xz;
  vec4 sweep = texture2D(uPigment,strokeUV*vec2(.063,.21));
  vec4 scar = texture2D(uPigment,p.zx*vec2(.21,.81));
  float basin = .42*stone.r+.35*sweep.r+.18*scar.r+.05*brush.g +.09*(sweep.g-.5);
  float depth = basin-.468-.17*(1.-wet);
  float puddle = smoothstep(-.012,.011,depth);
  float fringe = smoothstep(-.061,.0,depth);
  float lip = (1.-smoothstep(.0,.007,abs(depth)))*smoothstep(.24,.72,scar.g);
  float rain = weather.z * access;
  vec2 drip;
  float circles = showerRings(p.xz,weather.w,drip)*rain;
  vec2 ripple = rain*(vec2(.17,.34)*sin(15.*sweep.gb+weather.w*3.8) + 1.47*drip);
  vec2 wake;
  float stepRing = footWake(p.xz,wake);
  vec2 chop = vec2(scar.g,sweep.g)-.5 + ripple + wake*1.9;
  vec3 n = normalize(vec3(.053*chop.x,1.,.12*chop.y));
  vec3 view = normalize(cameraPosition-p);
  vec3 ray = reflect(-view,n);
  vec3 reflection = tramReflection(p,ray,waRockSky,lamps,length(chop));
  float silhouette = reflectedFigure(p,ray,scar.r);
  reflection = mix(reflection,reflection*.086+vec3(.014,.022,.037),silhouette);
  float grazing = 1.-clamp(dot(n,view),0.,1.);
  float mask = mix(.064+.119*fringe+.61*puddle,.45+.35*scar.g,rail);
  float fresnel = .196+.823*pow(grazing,2.5);
  vec3 road = color*(1.-wet*(.31+.16*fringe));
  road += reflection * wet * mask * fresnel * (.71+.47*scar.g);
  road += waRockSky * wet*(lip*.163 + circles*.34 + .089*rail + stepRing*.69);
  return road;
}
