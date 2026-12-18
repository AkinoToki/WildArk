// Both the opaque stucco and the recessed panes use the same brush field.
// Unfold the two street-facing walls onto one diagonal. Narrow streaks run
// down across the floor breaks, while larger ivy shapes gather on the sills.
struct WallWash {
  vec3 leaves;
  float ivy;
  float damp;
  float chalk;
  float wear;
};

WallWash wallWash(vec3 p) {
  vec2 uv=vec2(p.x-p.z,p.y);
  // Long raking swathes break the horizontal bands. Rain still runs vertically.
  vec2 rake=vec2(uv.x+.35*uv.y,uv.y-.48*uv.x);
  vec4 clump=texture2D(uPigment,rake*vec2(.026,.042)+.18);
  vec4 run=texture2D(uPigment,uv*vec2(.23,.032));
  vec4 brush=texture2D(uPigment,rake*vec2(.072,.176));
  float drip=run.r+.16*(run.g-.5);
  float wet=.61*clump.r+.39*drip;
  float wear=clump.g*.55+brush.g*.45;
  float damp=smoothstep(.35,.68,wet+.18*(wear-.5));
  float chalk=smoothstep(.56,.71,wear+.24*brush.a+.07*(brush.b-.5)+.37*(clump.r-.5));
  // A short downstroke starts under the nearest sill. Only broad wet
  // patches retain a long curtain. A few thin trails escape its lower edge.
  float fall=fract((1.28-p.y)/3.38);
  float bank=.73*clump.r+.27*drip+.16*(brush.g-.5)+.07*(brush.b-.5);
  float ivy=smoothstep(.608,.693,bank+.084*(.52-fall)+.072*(run.g-.5));
  float tips=smoothstep(.43,.78,brush.g+.18*brush.a+.18*(.4-fall));
  vec3 leaves=mix(vec3(.017,.047,.033),vec3(.155,.212,.067),tips*tips);
  return WallWash(leaves,ivy,damp,chalk,wear);
}
