varying vec4 vein;
varying vec3 axis;
void main() {
  vec3 face = normalize(n);
  vec3 eye = normalize(cameraPosition-p);
  float cosine = clamp(dot(face,eye),0.,1.);
  float fresnel = pow(1.-cosine,4.);
  // Trace through an inscribed growth cylinder to shade the *back* of
  // the prism. Ray length and parallax vary with viewing angle and size;
  // the interior draws in the opaque pass and never needs a screen copy.
  vec3 ray = refract(-eye,face,.645);
  vec3 radial = p-vein.xyz;
  vec3 tangent = ray - axis*dot(axis,ray);
  float chord = clamp(-2.*dot(radial,tangent)/max(.12,dot(tangent,tangent)),.04,vein.w*2.32);
  vec3 farSide = p + ray * chord;
  vec3 farNormal = normalize(radial + tangent * chord + .002*face);
  vec3 inside = p + ray * chord*.42;
  float veil = field(inside*vec3(2.1,.78,2.1) + .75*axis);
  float cloud = field(farSide*vec3(1.4,.56,1.4)+vec3(7.,1.2,2.8));
  float speck = field(p*47.);
  float dust = field(inside*13.+veil);
  float scatter = smoothstep(.22,.80,.41*veil+.42*cloud+.22*dust);
  // Fine lamellae are interrupted by advancing growth faces. Filter the
  // inner bands at distance so crystals do not fizz on a moving camera.
  float bedding = dot(inside,axis)*5.1 + inside.x*.84 + inside.z*.52 + veil*.71;
  float split = abs(fract(bedding)-.47);
  float planes = (1.-smoothstep(.012,.078+fwidth(bedding)*.52,split));
  planes *= smoothstep(.18,.75,cloud) * (1.-smoothstep(.11,.6,fwidth(bedding)));
  float edge = min(st.x,1.-st.x);
  float glint = 1.-smoothstep(.002,.018+fwidth(st.x),edge);
  vec3 sun = normalize(vec3(-.62,.76,-.41));
  vec3 sky = normalize(vec3(.6,.27,.64));
  float roof = max(0.,dot(face,sun));
  float facet = .12 + .64*roof + .28*max(dot(eye,face),0.);
  float core = .47+.53*dot(farNormal,sun);
  float growth = smoothstep(.14,.95,st.y+.16*veil);
  float size = smoothstep(.15,.64,vein.w);
  float light = smoothstep(.19,.85,veil*.42+cloud*.51+st.y*.21);
  float lamp = smoothstep(-32.,-26.,p.z);
  float hot = smoothstep(.4,.9,st.y)*(.23+.77*max(dot(face,sky),0.));
  float milk = (1.-exp(-chord*1.6)) * (.07+.68*scatter);
  vec3 glass = mix(vec3(.023,.044,.052),vec3(.28,.313,.275),core);
  vec3 ivory = vec3(.93,1.,.92) * mix(vec3(1.),pigment,.69);
  vec3 color = mix(glass,ivory,milk) * (.26+.67*facet+.32*growth);
  color *= .53+.47*size + .09*light;
  color += ivory * (hot*.62+roof*.23+growth*.095 + planes*.077);
  color += ivory * (.018+.134*light)*smoothstep(.09,.33,st.y);
  // A second lobe on the cut tips, brighter than the rough sides.
  float sheen = pow(max(dot(reflect(-eye,face),sun),0.),32.);
  color += vec3(.91,1.,.98) * (.32*fresnel+sheen*.77+glint*(.055+.27*speck));
  color += vec3(1.,.77,.45)*lamp*size*.13;
  color += smoothstep(.79,.97,speck)*smoothstep(.34,.76,dust)*.31;
  float bed = smoothstep(-7.38,-6.07,p.y + .36*dust);
  color *= mix(.20,.94,bed);
  color *= .59+.37*(1.-smoothstep(-43.,-36.,p.z))+.28*light;
  gl_FragColor = vec4(shaftAir(color,p),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
