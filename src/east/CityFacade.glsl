#include <fog_pars_fragment>
uniform sampler2D pigment;
uniform vec3 sky;
uniform float lamps;
uniform vec4 weather;
varying vec3 site, wall;
varying vec3 cutout;
flat varying vec3 face;
flat varying vec4 info;

float sampleRoom(vec2 v) {
  vec3 p=fract(vec3(v.xyx)*vec3(.1031,.103,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
void main(){
  float dist=distance(site,cameraPosition);
  float seed=info.x;
  float kind=info.y;
  float night=waDeck.w;
  float core=step(2.5,kind);
  float steel=step(3.5,kind);
  float roof=abs(face.y);
  float side=1.-smoothstep(.6,.93,roof);
  float sun=max(0.,dot(normalize(vec3(waDeck.x,1.,waDeck.y)),face));
  float cover=cloudVisibility(pigment,site);
  float raking=smoothstep(.05,.65,cover)*smoothstep(.06,.53,sun);
  vec2 p=wall.xy;
  // Five tiers per 10.6 m structural bay. The denser curtain walls
  // share a pitch with one another across all connected volumes.
  vec2 cell=p/vec2(kind<.5?.86:1.04,2.12)+vec2(seed*16.,.14);
  vec2 pixel=fwidth(cell);
  vec2 aa=clamp(pixel*.57,vec2(.015),vec2(.34));
  vec2 row=floor(cell);
  vec2 uv=fract(cell);
  float group=sampleRoom(floor(cell/vec2(5.,3.))+seed*107.);
  float room=sampleRoom(row+seed*113.);
  float deck=sampleRoom(vec2(row.y,seed*37.));
  float lost=step(.74,group);
  float joint=mod(row.x,8.);
  float shaft=step(6.5,joint)*(1.-step(.5,kind));
  // Shallow transoms and a darker setback every eighth bay. Preserve
  // the unbroken shadow of a burnt-out room across adjacent windows.
  float hollow=step(.81,group+.104*room+.05*deck);
  float office=step(1.5,kind);
  // Hundreds of bays along each span but only a single box for the wall.
  // Drop the mullions first, then average the glazing at subpixel sizes.
  vec2 halfPane=vec2(.403,mix(.354,.284,step(.5,kind)));
  vec2 opening=1.-smoothstep(halfPane-aa,halfPane+aa,abs(uv-.52));
  float mullion=1.-smoothstep(.017,.021+aa.x,abs(uv.x-.52));
  float crosspiece=1.-smoothstep(.017,.02+aa.y,abs(uv.y-.676));
  float glass=mix(opening.x*opening.y,opening.y*(.71+.29*opening.x),office);
  float thin=1.-smoothstep(.045,.18,max(pixel.x,pixel.y));
  float resolve=1.-smoothstep(.36,1.,max(pixel.x,pixel.y));
  glass=mix(halfPane.x*halfPane.y*4.,glass,resolve);
  glass=mix(glass,opening.y*(.87+.13*opening.x),hollow*resolve);
  glass*=side*(1.-core)*(1.-.55*max(mullion,crosspiece)*thin)*(1.-.67*shaft);
  float broken=step(.72,room+.36*lost+.29*hollow);
  float bay=step(.92,group);
  float lip=1.-smoothstep(.0,.063+aa.y,abs(uv.y-.154));
  float rail=1.-smoothstep(.029,.037+aa.y,min(uv.y,1.-uv.y));
  vec3 mineral=mix(vec3(.17,.219,.248),vec3(.45,.442,.384),seed);
  mineral*=mix(.86,1.07,deck)*(1.-.4*core)*(1.-.74*steel);
  mineral*=1.-side*(.32*rail+.36*bay+.19*lost)*resolve;
  mineral*=1.+.22*shaft*side*resolve;
  mineral+=side*lip*vec3(.082,.084,.079)*resolve*(1.-core);
  vec3 pane=mix(vec3(.012,.022,.033),vec3(.153,.208,.231),room*room);
  pane*=1.-.84*broken;
  pane*=mix(.42,1.,1.-uv.y*resolve);
  vec3 albedo=mix(mineral,pane,glass);
  albedo*=1.-side*(1.-core)*hollow*.58*resolve;
  float life=1.;
  #ifdef CITY_PAINT
  // Mineral dust is brushed over several floors in one pass. A second,
  // drier stroke chips the edges. Keep the washes in structural space.
  vec2 uvWall=p+vec2(seed*63.,seed*137.);
  vec4 ground=texture2D(pigment,uvWall*vec2(.012,.009));
  // Use a loaded flat brush for the large, oblique strokes. Runoff goes
  // down in world space and doesn't rotate with the fallen tramway.
  vec2 sweep=vec2(uvWall.x+.37*uvWall.y,uvWall.y-.53*uvWall.x);
  vec4 knife=texture2D(pigment,sweep*vec2(.012,.04));
  vec4 rake=texture2D(pigment,(uvWall.yx+vec2(p.x*.21,0.))*vec2(.023,.053));
  vec4 bristle=texture2D(pigment,uvWall*vec2(.085,.067));
  // Vertical runoff follows gravity even across the tilted skybridge.
  vec2 plumb=vec2(site.x-.83*site.z,site.y);
  vec4 run=texture2D(pigment,plumb*vec2(.16,.015));
  float tide=.48*ground.r+.24*rake.r+.17*run.r+.11*knife.r;
  float scrape=.58*knife.g+.24*knife.b+.18*rake.g;
  float dust=smoothstep(.54,.724,1.-ground.r+.19*(scrape-.5)+.19*knife.a);
  float drag=.42*rake.g+.36*bristle.g+.22*run.g;
  float damp=smoothstep(.29,.64,tide+.17*(drag-.5));
  float chalk=smoothstep(.595,.738,.6*drag+.4*scrape+.29*rake.a+.12*bristle.a);
  // Spill soot over groups of shattered windows, then recover a few
  // edges with the light colour. Suppress detail where the grid is dense.
  float scarp=smoothstep(.44,.63,tide+.15*(bristle.g-.5)+.076*lost);
  float grey=smoothstep(.32,.57,ground.r+.22*(rake.g-.5));
  albedo=mix(albedo,mix(vec3(.087,.116,.135),vec3(.214,.24,.24),drag),.13+.35*grey);
  albedo*=mix(vec3(.93,.95,.94),vec3(.26,.32,.4),.61*damp+.39*scarp);
  albedo=mix(albedo,vec3(.484,.476,.414),chalk*(.35+.48*rail+.1*core));
  albedo*=.74+.42*drag;
  albedo+=bristle.a*vec3(.054,.061,.052);
  // Keep some mullions readable through sun-bleached lime. Chip off the
  // paint in streaks and pull soot across the failed rows of glazing.
  float soot=smoothstep(.51,.64,rake.r+.23*(scrape-.5)+.13*(run.g-.5)+.06*hollow);
  albedo*=1.-.6*soot;
  albedo=mix(albedo,mix(vec3(.118,.148,.156),vec3(.48,.455,.37),scrape),
    dust*(.2+.44*scrape+.31*knife.a)*(1.-.78*steel)*(1.-.47*glass));
  // Dense banks cling to seams. Short curtains fall below the lips. A
  // handful of longer dark-green brush marks escape the edge of the wall.
  float fall=fract((7.53-p.y+2.1*(run.r-.5)+.75*(rake.g-.5))/10.6);
  float lipGrowth=max(1.-smoothstep(.05,3.6,wall.z),1.-smoothstep(.03,.49,fall));
  // Water collects at joints. Broken, vertical runnels leave broad areas
  // of dry relief untouched, particularly on the exposed inner core.
  float growth=.66*tide+.34*run.r+.095*lipGrowth+.12*(drag-.5)+.13*(run.g-.5)
    +.015*lost-.075*steel+.074*(knife.g-.5)-.04*core;
  float ivy=smoothstep(.623,.665,growth);
  float glint=0.;
  if (kind>5.5) {
    // Break the lip into banks. Comb a few much thinner runners out of
    // each one, bending them together so daylight survives in the gaps.
    float drop=.5-cutout.y;
    float edge=abs(cutout.x)*2.;
    float bend=drop*(.63*(seed-.5)*drop+.16*(rake.r-.5));
    vec4 strands=texture2D(pigment,vec2(plumb.x*.63+bend,.005*site.y));
    float bank=smoothstep(.24,.83,.72*run.r+.28*rake.r);
    float finger=smoothstep(.34,.87,strands.r+.2*(strands.g-.5));
    float cut=.02+.31*bank+(.39+.23*bank)*finger-.49*edge*edge
      +.18*(bristle.g-.5)+.17*(bristle.r-.5);
    if (cut < drop || abs(face.y)>.74) discard;
    ivy=1.;
    lipGrowth=1.-drop;
    glint=smoothstep(.43,.8,.56*bristle.g+.44*run.g+.1*strands.a)
      *smoothstep(.08,.42,drop);
  }
  float tips=smoothstep(.41,.92,.68*drag+.17*bristle.r+.15*knife.g+.17*lipGrowth+.28*bristle.a);
  vec3 leaves=mix(vec3(.006,.029,.025),vec3(.177,.285,.068),tips*tips);
  leaves*=.67+.41*bristle.g+.21*rake.r;
  leaves+=.28*vec3(.17,.21,.037)*bristle.a*tips;
  leaves+=glint*vec3(.15,.235,.054);
  albedo*=1.-.5*smoothstep(.57,.64,growth);
  albedo=mix(albedo,leaves,ivy);
  albedo*=1.-.19*weather.y;

  // Keep the silhouette in two long sweeps of light and shade. Across
  // the shadow boundary, the blade of the brush breaks into dry strokes.
  float streak=.58*ground.r+.28*rake.r+.14*rake.g;
  float shade=smoothstep(.23,.69,streak+.12*bristle.g-.065);
  float wash=smoothstep(.48,.58,streak+.079*bristle.g);
  albedo*=mix(vec3(.36,.49,.64),vec3(1.05,1.02,.94),.58*wash+.42*shade);
  vec3 cool=mix(vec3(.365,.53,.65),vec3(.99,.97,.89),smoothstep(.24,.92,seed));
  // A cool, dark underside separates surviving slabs from the exposed bays.
  albedo*=mix(vec3(1.),vec3(.43,.51,.63),smoothstep(.32,.92,-face.y));
  // The occupied street receives bounced light from the facing plaster.
  albedo*=mix(vec3(1.08,1.03,.92),cool,smoothstep(32.,81.,dist));
  albedo+=vec3(1.,1.,.86)*(.098*chalk*sun*shade+.064*knife.a*scrape*dust*(1.-ivy));
  life=(1.-ivy)*(1.-scarp*.73)*(1.-soot*.76);
  #endif
  float day = clamp(1.-night-uDusk,0.,1.);
  float storm = day*weather.z;
  float clearDay = day*(1.-weather.z);
  float lightwell=smoothstep(-12.,.86*info.w,site.y);
  vec3 fill=vec3(.39,.52,.69)*sky;
  vec3 key=vec3(1.21,1.08,.92)*sun*(.16+.84*cover)*(1.-night);
  vec3 ink=albedo*(fill+key)*(.53+.5*lightwell);
  #ifdef CITY_PAINT
    // A whole face goes into or out of the light. Use the same cloud
    // column as the foreground. Break the *edge* of its shadow with the
    // existing brush sample and leave the individual windows in relief.
    // One front catches raking sunlight while the adjacent return is
    // cooled by the shadow of the neighbouring slab.
    float facing = smoothstep(.19,.73,sun) * (.46+.54*abs(face.z));
    float height = smoothstep(-7.,.69*info.w,site.y);
    float cutLight = smoothstep(.12,.77,cover+.23*(ground.r-.5));
    float shaftEdge = (site.y+.32*site.x-.22*site.z-44.)*.055;
    float sunBreak = smoothstep(-.04,.13,shaftEdge + .16*(knife.r-.5) + .035*(bristle.g-.5));
    float beam = facing*(.15+.85*cutLight)*(.23+.77*height)*(.28+.72*sunBreak);
    float bounce = .19+.81*height;
    float concrete = (1.-glass*.95)*(1.-ivy)*(1.-.98*steel);
    vec3 lime = mix(vec3(.54,.59,.54),vec3(1.02,1.01,.88),.43+.42*knife.g);
    vec3 cobalt = mix(vec3(.011,.032,.09),vec3(.066,.121,.202),height);
    vec3 reflected = mix(cobalt, lime, beam);
    float lintel = smoothstep(.098,.297,uv.y)*(1.-smoothstep(.56,.71,uv.y));
    float washLight = (.55+.45*ground.r)*(.71+.22*bristle.g+.14*knife.r);
    float plane = mix(.68,.93,seed) * bounce * washLight;
    ink *= mix(vec3(1.),vec3(.64,.789,.97),clearDay*(1.-beam));
    ink += concrete*reflected*plane*(.72*clearDay+.37*storm+.28*uDusk);
    ink += glass*(1.-broken)*(.3+.7*room)*(.051+.39*beam)*lintel*day*uHorizon;
    ink *= mix(vec3(1.),vec3(.83,.967,1.16), clearDay*(1.-beam));
    ink += ivy*vec3(.29,.39,.047)*clearDay*(.13+.87*tips)*(.12+.88*beam);
    ink += sky*(.18*lip+.25*chalk)*beam*concrete*clearDay;
    // Above the transfer floor the slabs retain a broken mat of turf.
    float meadow = smoothstep(.58,.93,face.y)*smoothstep(12.,26.,site.y);
    meadow *= (1.-steel) * smoothstep(.31,.52,ground.r+.21*(rake.g-.5));
    vec3 green = mix(vec3(.071,.177,.085),vec3(.546,.791,.144),.52*tips+.48*cutLight);
    ink = mix(ink,green*(.47+.68*washLight)*(.13+.87*day+.49*uDusk),meadow*.92);
    // Above the old reservoir the same light catches lime on the north
    // wall and misses the perpendicular return. Deep window rows remain
    // continuous under the lime, with two or three broken green crowns.
    if (info.z<-.5) {
      float reach=smoothstep(6.,22.,site.y+7.*(rake.r-.5));
      float edgeLit=smoothstep(.33,.94,-face.z);
      float noon=(.62+.38*cutLight)*(.86+.14*sunBreak);
      float salt=(.49+.64*knife.r+.23*bristle.g)*(.3+.7*concrete);
      float gap=smoothstep(.26,.61,.41*ground.r+.34*bristle.g+.25*run.r-.087*lost);
      float white=edgeLit*reach*noon*salt*(1.-steel)*(1.-ivy)*(.32+.91*gap);
      if(site.z>113.) white*=.28;
      ink*=mix(vec3(.56,.62,.83),vec3(1.),.76*edgeLit*reach);
      ink=mix(ink,ink*vec3(.65,.74,.96)+vec3(.027,.044,.089),.59*day*(1.-edgeLit));
      ink+=white*(clearDay+.43*storm+.48*uDusk)*vec3(1.2,1.12,.95);
      float lawn=smoothstep(.92,.98,face.y)*(1.-steel);
      vec3 turf=mix(vec3(.15,.31,.131),vec3(.69,.9,.208),.54*tips+.46*noon);
      float patchEdge = smoothstep(.33,.7,.49*knife.g+.36*tips+.15*ground.r);
      turf *= mix(vec3(.42,.61,.65),vec3(1.14,1.09,.93),patchEdge);
      ink=mix(ink,turf*(.51+.48*ground.r+.26*knife.g)*(.083+.91*day+.48*uDusk),lawn);
      if(info.z< -1.5 && face.y>.8) {
        vec2 st=site.xz;
        vec4 silt=texture2D(pigment,st*vec2(.021,.082)+weather.w*vec2(.004,.013));
        vec4 tideMark=texture2D(pigment,st.yx*vec2(.021,.059)-weather.w*vec2(.01,-.005));
        float arc=.72+1.05*ground.r+1.4*(tideMark.g-.5);
        float bank=1.-smoothstep(.0,.32,min(.5-abs(cutout.x),.5-abs(cutout.z))*arc);
        vec2 dir=mat2(.869,.495,-.495,.869)*st;
        vec4 wavelet=texture2D(pigment,dir*vec2(.12,.47)+weather.w*.025);
        float ripple=.5*silt.g+.31*tideMark.r+.19*wavelet.g;
        float gleam=smoothstep(.43,.79,.68*ripple+.26*silt.a+.33*wavelet.a);
        float column=step(.29,fract(.18*st.x+.37*silt.g))*smoothstep(86.,95.,st.y);
        ink=mix(vec3(.007,.071,.119),vec3(.041,.497,.368),.44*bank+.63*ripple);
        ink*=1.-.71*column;
        // Reed shadows stretch out from the near bank. The angle of
        // the broken tree line and its cool reflection share one ripple.
        vec2 fringe=abs(st-vec2(189.7,87.9))*vec2(.097,.152);
        float reed=smoothstep(.53,1.06,max(fringe.x,fringe.y)+.42*(silt.g-.52)+.34*(tideMark.g-.52));
        ink*=mix(vec3(1.08,1.1,1.06),vec3(.39,.53,.65),reed);
        ink+=vec3(.55,.95,1.)*(.64*gleam+.54*wavelet.a+.035*wavelet.g)*(1.-.69*reed);
        ink+=vec3(.83,1.,.91)*smoothstep(.54,.81,gleam+.32*wavelet.r)*.28*day;
        ink*=.117+.85*day+.53*uDusk;
      }
    }
    // A wet wall keeps its deep side, the crests catch a cool open sky.
    vec3 valueGrey = vec3(dot(ink,vec3(.24,.62,.14)));
    ink = mix(ink,valueGrey*vec3(.905,.995,1.145),.59*storm);
    ink += vec3(.093,.128,.169)*storm*raking*knife.a;
  #endif
  #ifdef COURT_WALL
    // Sky bounce on the recessed glazing, limestone piers and service floor.
    vec3 plaster=mix(vec3(.089,.119,.135),vec3(.247,.268,.246),core);
    float junction=1.-smoothstep(0.,9.,site.y-(site.x>128.?30.42:27.04));
    ink=ink*1.13+plaster*(.34+.22*junction)*(.63+.44*(1.-glass))*(.88+.36*cover)*(1.-.91*night)*(.55+.45*side);
    #ifdef CITY_PAINT
      ink=mix(ink,leaves*(.39+.61*cover)*(1.-.91*night),ivy*.51);
    #endif
    // Dark capillary streaks outlast the foam below the gutter. Wet
    // concrete catches a narrow strip of sky when seen along the wall.
    float splash=(1.-smoothstep(31.,32.,site.z))*smoothstep(24.,44.,site.y);
    vec4 wetBrush=texture2D(pigment,site.xy*vec2(.37,.04));
    float reach=abs(site.x-116.6)+1.2*(wetBrush.g-.5)+.8*(wetBrush.r-.5);
    float runoff=splash*(1.-smoothstep(.71,1.94,reach));
    float sheen=1.-abs(dot(face,normalize(cameraPosition-site)));
    ink=mix(ink,ink*vec3(.35,.58,.6)+sky*sheen*sheen*(.07+wetBrush.g*.11),runoff);
  #endif
  ink+=vec3(.032,.026,.019)*raking*(1.-night)*smoothstep(0.,39.,site.y);
  float lit=step(.934,room)*step(.38,deck)*(1.-lost)*glass;
  ink+=vec3(1.,.59,.28)*lit*lamps*life*.92;
  ink+=(step(4.5,kind)-step(5.5,kind))*vec3(.87,.16,.05)*(.15+night);
  #ifdef COURT_WALL
  vec3 color=ink;
  #else
  // Cold close parapets, a pale upper city and a floor of low cloud.
  // Distances are in metres so the principal wall still reads on descent.
  float veil=smoothstep(48.,153.,dist);
  float base=1.-smoothstep(-6.,37.,site.y);
  float farBank=smoothstep(104.,153.,dist);
  float scatter=smoothstep(11.,66.,dist)*base;
  float shelf=clamp(info.z*.16,0.,1.);
  float air=min(.96,.012+.275*veil+.207*scatter+.122*farBank+.09*weather.z+.081*shelf);
  air = mix(air,min(.94,air+.129*veil+.082*scatter),storm);
  vec3 nearFog=sky*mix(vec3(.092,.204,.372),vec3(.37,.482,.633),storm);
  vec3 farFog=sky*mix(vec3(.375,.607,.856),vec3(1.,1.035,1.06),.19+.61*storm);
  vec3 fog=mix(nearFog,farFog,smoothstep(.179,1.13,veil+.16*farBank+.34*scatter));
  vec3 color=mix(ink,fog,air);
  // Daylight through the wet air over the flood wall. Intersect the
  // sightline with the spray, so adjacent streets retain their dark walls.
  if(site.z>49. && cameraPosition.z<57.) {
    float t=clamp((43.-cameraPosition.z)/max(.1,site.z-cameraPosition.z),0.,1.);
    vec2 through=mix(cameraPosition.xy,site.xy,t);
    float cloud=length((through-vec2(169.,7.))*vec2(.032,.027));
    float spray=(1.-smoothstep(.41,1.26,cloud))*smoothstep(49.,65.,site.z)
        *(1.-smoothstep(41.,57.,cameraPosition.z));
    float falloff=exp(-.081*max(.0,through.y-9.))*(1.-night*.79);
    vec3 mistColor=sky*mix(vec3(.31,.69,.92),vec3(.59,1.04,1.16),clearDay);
    color=mix(color,mistColor,spray*falloff*(.107+.315*clearDay)*smoothstep(10.,61.,dist));
  }
  // Seen from the roofs, cloud collects at the foot of the viaduct.
  // Let the opposite towers stand clear and keep the basin rim sharp.
  if(site.z>64. && cameraPosition.y>16.) {
    float view=smoothstep(16.,59.,cameraPosition.y)*smoothstep(64.,78.,site.z);
    #ifdef CITY_PAINT
      // Both near headlands lie in cloud shadow. A narrow strip of grass
      // on the terrace catches the light before the deeper walls below.
      float cutShade=1.-smoothstep(76.,100.,site.z+.53*(site.y-45.)+12.*(knife.r-.5));
      float flank=max(1.-smoothstep(163.,180.,site.x),smoothstep(200.,217.,site.x));
      float notch=smoothstep(.41,.58,.47*rake.r+.53*knife.g-.11*shaft);
      float lee=flank*(.51+.49*cutShade)*view*day*(.54+.46*notch);
      color*=mix(vec3(1.),vec3(.191,.249,.481),lee);
      color+=vec3(.06,.082,.155)*lee*(1.-smoothstep(25.,64.,site.y));
      float grazing=flank*view*day*smoothstep(.51,.73,face.y)*smoothstep(39.,68.,site.y);
      color+=grazing*vec3(.16,.21,.052)*(.57+.72*knife.r);
    #endif
    float back=smoothstep(92.,137.,site.z);
    float heightFog=1.-smoothstep(-7.,19.2,site.y);
    float f=clamp(.014+.34*back+.32*heightFog+.07*veil,0.,.77);
    vec3 plume=sky*mix(vec3(.281,.428,.74),vec3(.768,.862,1.12),.42*back+.48*heightFog);
    color=mix(color,plume,f*view*(.5+.5*day));
  }
  color=intoSky(color,site);
  #endif
  gl_FragColor=vec4(color,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
