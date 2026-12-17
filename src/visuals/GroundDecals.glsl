varying vec3 worldPoint, mark;
varying vec2 offset;
uniform float uTime, uMasksReady, uWater;
uniform vec4 uLake;
uniform sampler2D uFbm, uVoronoi;

void main() {
  vec2 p = offset;
  float r = length(p);
  float t = clamp((uTime-mark.y)/mark.z,0.,1.);
  vec2 st = p * .71 + mark.y * vec2(.17,-.23);
  float grain = mix(.5,texture2D(uFbm,st).r,uMasksReady);
  float frost = texture2D(uVoronoi,st*.62).r * uMasksReady;
  float aa = clamp(fwidth(r),.006,.078);
  if (r>1. || (worldPoint.y<=uWater && all(greaterThanEqual(worldPoint.xz,uLake.xy))
               && all(lessThanEqual(worldPoint.xz,uLake.zw)))) discard;

  float f = r + .23*(grain-.5);
  float fade = 1.-smoothstep(.70,1.,t);
  float grainEdge = smoothstep(t*1.2-.45,t*1.2-.12,grain + .16*(1.-r));
  float energy = exp(-t*6.);
  vec3 tint;
  float opacity;
  if (mark.x<.5) {
    // A broken ring of embers cools before the char fades.
    float ember = 1.-smoothstep(.012,.057+aa,abs(f-.59));
    ember *= smoothstep(.28,.63,grain);
    tint = vec3(.022,.009,.006)+vec3(2.8,.42,.025)*ember*(.18+energy);
    opacity = .67*(1.-smoothstep(.32,.84,f))+.55*ember;
  } else if (mark.x<1.5) {
    float cracks = smoothstep(.06,.75,frost);
    float rim = 1.-smoothstep(.01,.048+aa,abs(f-.68));
    tint = vec3(.07,.35,.57)+vec3(.43,.77,.96)*(cracks+rim+energy);
    opacity = (.26+.62*cracks)*(1.-smoothstep(.42,.86,f))+.54*rim;
  } else if (mark.x<2.5) {
    float ring = min(abs(r-.60),abs(r-.73)*2.);
    float pulse = 1.-smoothstep(.009,.023+aa,ring);
    tint = vec3(1.4,.58,.028)*(1.+energy);
    opacity = pulse*(.44+.42*grain);
  } else if (mark.x<3.5) {
    float a = atan(p.y,p.x);
    float leaf = abs(r-.40-.22*cos(5.*a));
    tint = vec3(.18,1.,.46);
    opacity = (.23+.46*grain)*(1.-smoothstep(.015,.063+aa,leaf));
  } else {
    // The concave four-point silhouette echoes the falling star. Keep the
    // imprint broken and low so it cannot read as a live warning circle.
    vec2 q = sqrt(abs(p));
    float d = q.x+q.y;
    float line = 1.-smoothstep(.012,.046+aa,abs(d-.94));
    tint = mix(vec3(.004,.023,.27),vec3(.14,.61,1.8),line+.32*energy);
    opacity = .77*line+.52*(1.-smoothstep(.56,.96,d))+.16*frost;
  }
  float alpha = min(.92,opacity)*fade*grainEdge*(1.-smoothstep(.83,1.,r));
  gl_FragColor = vec4(tint,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
