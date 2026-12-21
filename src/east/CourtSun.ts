// One diagonal shaft crosses the upper garden and breaks over the
// waterfall. All materials evaluate this in world metres.
export const courtSun=`
  float courtSun(vec3 p) {
    float crossBeam=p.y-45.4-1.06*(p.x-116.6)-.36*(p.z-30.);
    float ray=1.-smoothstep(.65,5.8,abs(crossBeam));
    float roof=smoothstep(48.,50.,p.y)*(1.-smoothstep(122.,127.,p.x));
    return max(ray,roof);
  }
`;

// The street batches include steel, glass, gravel and ivy. Only affect
// the two crowns, preserving the lighting of the street and other ruins.
export const crownLight=`
  if(vWeatherPosition.y>28. && vWeatherPosition.z<47.) {
    vec3 roofP=vWeatherPosition;
    vec4 grain=texture2D(uPigment,roofP.xz*.164+roofP.y*.215);
    float daylight=1.-courtLamps;
    float beam=courtSun(roofP)*daylight;
    float above=smoothstep(27.,42.,roofP.y);
    float top=smoothstep(.2,.84,vWeatherNormal.y);
    float pock=grain.r+.18*(grain.g-.5);
    vec3 surface=outgoingLight;
    if(vSurfacePaint>3.5 && vSurfacePaint<4.5) {
      float wear=texture2D(uPigment,roofP.xz*.47+roofP.y*.11).g;
      surface*=.68+.45*pock+.31*(wear-.5);
      surface=mix(surface,surface*vec3(1.74,.86,.47),smoothstep(.63,.94,pock+wear*.17));
      surface+=daylight*(.008+.039*grain.a)*vec3(.82,1.,1.);
    }
    if(abs(roofP.y-49.53)<.03 && top>.5 && abs(vSurfacePaint-2.)<.45){
      float path=abs(roofP.x-120.58+.34*sin(roofP.z*1.9));
      float bed=smoothstep(.15,1.6,path+1.95*(pock-.46));
      vec3 moss=mix(vec3(.05,.081,.022),vec3(.34,.39,.081),smoothstep(.26,.76,pock));
      float bank=1.-smoothstep(1.,1.57,abs(roofP.x-116.6));
      surface=mix(surface,moss*(.27+daylight*.75),.86*bed);
      surface*=1.-.4*bank;
    }
    surface*=mix(vec3(.32,.49,.69),vec3(1.42,1.45,1.16),beam);
    surface+=beam*vec3(.058,.056,.034)*(.27+.87*top)*(.47+.74*pock);
    if(vSurfacePaint<.5) surface*=vec3(.72,.86,.78);
    surface=mix(surface,vec3(.018,.042,.068)*(.24+.76*daylight),.23*(1.-beam));
    // Faded paint on the diagonal crane jib, with small amber reflectors
    // at the root and end. Read the actual strip geometry in both views.
    if(roofP.y>61.45 && roofP.x>138. && roofP.z>12. && abs(vSurfacePaint-4.)<.5){
      float amber=smoothstep(.43,.57,vColor.r)*smoothstep(.11,.24,vColor.g);
      float stud=smoothstep(.83,.96,vColor.r);
      float wet=smoothstep(.41,.72,pock+.14*grain.g);
      surface+=vec3(.012,.027,.038)*top*wet*(.32+.68*daylight);
      surface+=vec3(1.,.518,.096)*amber*(.17+.13*grain.g+.26*courtLamps);
      surface+=vec3(.94,.64,.295)*stud*courtLamps;
    }
    // The last lit maintenance bay. Paint the recess behind the surviving
    // mullions, then let the lamp pick out the sill and the fan rim below.
    if(courtLamps>0. && roofP.z>29. && roofP.z<32.){
      vec3 windowP=roofP-vec3(119.8,47.5,30.49);
      float spill=1.-smoothstep(.5,3.5,length(windowP*vec3(1.,.78,2.)));
      float lit=0.;
      if(abs(windowP.z)<.006 && abs(windowP.x)<1.11 && abs(windowP.y)<1.47) {
        lit=(.24+.61*pock)*(1.-smoothstep(.0,1.75,length(windowP.xy-vec2(.27,.66))));
      }
      surface+=vec3(1.,.46,.17)*(lit+.079*spill*spill)*courtLamps;
      if(roofP.z<30.2 && abs(roofP.x-114.29)<.73 && abs(roofP.y-46.84)<.65){
        surface+=vec3(.19,.30,.33)*vColor.r*courtLamps;
      }
    }
    outgoingLight=mix(outgoingLight,surface,above);
  }
`;
