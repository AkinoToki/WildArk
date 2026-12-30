// A slow, broad cloud bank. Work in view azimuth so that the brush strokes
// remain fixed to the horizon when the dolly tilts through the sun.
varying vec3 vRay;
uniform vec3 uTop, uHorizon, uCloud;
uniform float uTime, uSeed;
uniform sampler2D uField;
float n(vec2 p){return texture2D(uField,p/128.).r;}
void main() {
  vec3 ray=normalize(vRay);
  vec2 q=vec2(atan(ray.x,-ray.z),asin(ray.y));
  vec3 sky=mix(uHorizon,uTop,smoothstep(-.13,.49,q.y));
  float glint=length(q-vec2(.47-uSeed*.17,.28));
  sky+=vec3(.55,.38,.21)*exp(-glint*3.);
  vec2 moon=q-vec2(-.19,.29);
  float r=length(moon);
  sky+=.06*exp(-abs(r-.118)*40.)+max(0.,dot(normalize(moon),vec2(.55,.74)))*
    (.13*smoothstep(.085,.118,r)+.7*smoothstep(.115,.118,r))*(1.-smoothstep(.118,.119,r));
  vec2 p=vec2(q.x*4.7-uTime*.018+uSeed*23.,q.y*11.);
  float f=.54*n(p)+.27*n(p*2.20)+.13*n(p*vec2(4.4,6.3))+.06*n(p*vec2(9.3,18.5));
  float mask=smoothstep(.514,.55,f)*smoothstep(.04,.13,q.y);
  vec3 paint=mix(uCloud*.77,uCloud,smoothstep(.53,.585,f+q.y*.052));
  sky=mix(sky,paint,.86*mask);
  sky+=.14*smoothstep(.62,.76,n(p*vec2(1.7,12.)))*smoothstep(.03,.15,q.y);
  gl_FragColor=vec4(sky,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
