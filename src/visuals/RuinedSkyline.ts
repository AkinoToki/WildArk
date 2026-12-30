import { EAST_SHIFT } from '../east/Horizon';
import { skyField } from './SkyField';
import * as THREE from 'three';
import { landscapeLod } from './LandscapeLod';
import ruinsUrl from '../assets/HighriseRuins.webp?url';
import { reflectInLake } from './LakeReflection';
import valleyAir from './ValleyAir.glsl?raw';

// Bearing from north, distance, height, atlas tile, depth layer, optional local origin X.
// The first two buildings flank the lake and are reflected in its surface.
const districts = [
  [-29, 101, 79, 0, 0], [-52, 135, 74, 1, 1], [-6, 142, 48, 1, 1],
  [37, 136, 80, 2, .85], [78, 111, 61, 1, .15, EAST_SHIFT],
  [107, 129, 77, 0, .15, EAST_SHIFT], [135, 143, 64, 1, 1],
  [190, 119, 68, 2, .45], [217, 137, 52, 1, .9], [271, 126, 60, 2, .6],
  // Office windows look out over the southern districts. Leave the northern
  // opening clear for the floating islands and the white ring.
  [187, 108, 50, 0, .77, 67], [150, 139, 74, 2, .81, 95],
  [114, 135, 47, 1, .74, 114], [61, 139, 53, 2, .93, EAST_SHIFT],
] as const;

export interface SkylineReflection {
  texture: THREE.Texture;
  planes: THREE.Vector4[];
}

// Depth in metres behind the nearest facade. Trace the painted corners
// in atlas space so the broken roof, slab faces and lower terraces stay
// connected when the player flies past. The left satellite is set back.
function relief(tile: number, u: number, v: number, deck = false): number {
  const step = THREE.MathUtils.smoothstep;
  const plinth = step(v, .07, .22);
  if (tile === 0) {
    const seam = u - (.37 + .32 * v);
    const wall = Math.max(-seam * 18, seam * 21);
    const recess = step(seam, -.018, .06) * (1 - step(v, .75, .84));
    return (Math.min(8, wall) + 2.8 * recess) * plinth;
  }
  if (tile === 1) {
    const left = 21 * Math.abs(u - .34);
    const right = 25 * Math.abs(u - .73) + 2;
    const core = step(u, .48, .55) * (1 - step(u, .65, .73));
    return (Math.min(left, right) + core * (7 - 5 * step(v, .34, .41))) * plinth;
  }
  // A straight flat-roofed slab in front of a separate, leaning glass tower.
  const leaning = 4 + 19 * Math.abs(u - .17 - .21 * v);
  const upright = 18 * Math.abs(u - .90 + .02 * v);
  // Continue the upright wall into the void under the broken skybridge.
  // Switching to the satellite there would shear the joints of the truss.
  return (deck ? upright : Math.min(leaning, upright)) * plinth;
}

// Trace the exposed floors in the same coordinates as the painted shell.
// Only the three landmark districts get projecting ribs. Repetitions of the
// same atlas tile across the valley retain the simpler broken silhouette.
type Rib = (u: number, v: number, x: number, y: number, width: number, depth?: number) => void;
function fracture(bearing: number, rib: Rib) {
  if (bearing === -29) {
    // Slabs fan out from the shaded face of the leaning lakeside tower.
    rib(.617,.648,.902,.594,.86,3.3);
    rib(.771,.704,.753,.615,.58);
    rib(.842,.605,.83,.549,.34);
    rib(.745,.564,.867,.548,.35);
    rib(.873,.602,.888,.519,.29);
    rib(.863,.604,.885,.544,.21);
    rib(.815,.69,.916,.68,.44,1.2);
    // Torn upper service gallery, with a narrow open slit over the plants.
    rib(.679,.879,.808,.924,.66,2.6);
    rib(.707,.847,.794,.902,.34);
    rib(.801,.92,.814,.96,.33);
    rib(.791,.915,.766,.828,.26);
    rib(.847,.817,.894,.955,.36);
    // A wind-battered crown above the intake. Pull the railing out from
    // the painted shell, leaving the cleft in the roof open.
    rib(.485,.923,.649,.987,.33,.78);
    rib(.535,.92,.594,1.059,.38);
    rib(.591,.936,.628,1.046,.24);
    rib(.57,1.008,.677,1.038,.28);
    rib(.567,.988,.62,1.03,.17);
    rib(.62,1.03,.607,.976,.17);
    rib(.631,.983,.707,.944,.38,.62);
    rib(.717,.897,.79,.848,.19);
    rib(.819,.74,.899,.731,.37,.73);
    rib(.874,.73,.883,.677,.27);
    rib(.862,.684,.91,.637,.21);
  } else if (bearing === 37) {
    // A snapped transfer deck projects over the gap between the north-east
    // offices. Keep the sky open around the torn end and below the truss.
    rib(.562,.703,.367,.768,1.02,3.2);
    rib(.555,.661,.41,.709,.49,1.5);
    rib(.542,.671,.448,.74,.63);
    rib(.494,.726,.455,.695,.43);
    rib(.465,.691,.429,.747,.55);
    rib(.409,.753,.415,.697,.47);
    rib(.382,.761,.36,.733,.29);
    rib(.632,.792,.411,.753,.23);
    rib(.627,.803,.49,.778,.29);
  } else if (bearing === 271) {
    // Service risers against the western sky.
    rib(.63,.856,.651,.924,.79);
    rib(.635,.87,.712,.889,.57);
    rib(.714,.881,.727,.951,.4);
    rib(.655,.864,.692,.917,.27);
  }
}

// Project the original art from the centre of the map onto fixed relief
// billboards. There is no camera-facing rotation or second texture set.
export function buildSkylineGeometry(): THREE.BufferGeometry {
  const positions: number[] = [], uv: number[] = [], layers: number[] = [], index: number[] = [];
  const normals: number[] = [];
  const box = new THREE.BoxGeometry();
  const p = new THREE.Vector3(), n = new THREE.Vector3(), frame = new THREE.Matrix4();
  for (const [bearing, radius, height, tile, layer, originX = 0] of districts) {
    const a = THREE.MathUtils.degToRad(bearing);
    const back = new THREE.Vector3(Math.sin(a),0,-Math.cos(a));
    const right = new THREE.Vector3(Math.cos(a),0,Math.sin(a));
    const locate = (u: number, v: number, depth: number) => {
      const scale = (radius + depth - 4) / radius;
      return p.copy(back).multiplyScalar(radius).addScaledVector(right,(u-.5)*height*.95)
        .setY(-6+height*v).multiplyScalar(scale);
    };
    function vertex(u: number, v: number, depth: number) {
      positions.push(p.x+originX,p.y,p.z);
      normals.push(n.x,n.y,n.z);
      uv.push((tile + .002 + .996 * u) / 3, .012 + .988 * v);
      layers.push(layer + depth * .018);
    }
    const cols = layer > .5 ? 12 : 30, rows = layer > .5 ? 8 : 20;
    const stride = cols + 1;
    n.setScalar(0);
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const u = i / cols, v = j / rows, k = layers.length;
      const depth = relief(tile, u, v);
      locate(u,v,depth);
      vertex(u,v,depth);
      if (i < cols && j < rows) index.push(k, k+1, k+stride, k+stride, k+1, k+stride+1);
    }
    fracture(bearing, (u,v,x,y,width,thickness = width) => {
      const start = layers.length;
      // Sink the back edge into the relief, bringing the outer lip forward.
      const deck = bearing === 37;
      const d0 = relief(tile,u,v,deck), d1 = relief(tile,x,y,deck);
      const near = locate(u,v,d0).clone(), far = locate(x,y,d1).clone();
      frame.lookAt(far,near,back).setPosition(near.clone().lerp(far,.5).addScaledVector(back,-thickness*.36));
      const { position, normal } = box.attributes;
      const length = near.distanceTo(far);
      for (let i=0; i<position.count; i++) {
        p.fromBufferAttribute(position,i);
        const end = p.z > 0;
        p.set(p.x*width,p.y*thickness,p.z*length).applyMatrix4(frame);
        n.fromBufferAttribute(normal,i).transformDirection(frame);
        if (end) vertex(x,y,d1);
        else vertex(u,v,d0);
      }
      for (const i of box.index!.array) index.push(start+i);
    });
  }
  box.dispose();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('distanceLayer', new THREE.Float32BufferAttribute(layers, 1));
  geo.setIndex(index);
  return geo;
}

export function addRuinedSkyline(scene: THREE.Scene, lighting: Record<string, THREE.IUniform>): SkylineReflection {
  const texture = new THREE.TextureLoader().load(ruinsUrl);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 2;
  const material = new THREE.ShaderMaterial({
    uniforms: { ...lighting, uAtlas: { value: texture } },
    vertexShader: `
      uniform vec3 uSunDir;
      attribute float distanceLayer;
      varying float vLayer, vRib;
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vLayer = distanceLayer;
        // Only the solid ribs have face normals. Their exposed edges catch
        // real sun while the atlas keeps its broad painted masses.
        vRib = .1*dot(normal,normal) + .51*max(0.,dot(normal,uSunDir)) + .28*max(0.,normal.y);
        vUv = uv;
        vWorld = position;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
      }`,
    fragmentShader: `
      uniform sampler2D uAtlas;
      varying float vLayer, vRib;
      varying vec2 vUv;
      varying vec3 vWorld;
      ${skyField}
      ${valleyAir}
      float windowDistance(vec2 offset) {
        vec2 d = abs(offset) / vec2(.012, .005);
        return max(d.x, d.y);
      }
      // Only the ochre-green paint in the atlas seeds plants. Desaturated
      // concrete and the cooler blue glazing should remain bare.
      float moss(vec4 paint) {
        return smoothstep(.006,.058,min(paint.g-paint.b,paint.g-paint.r+.014))*paint.a;
      }
      // Coverage, light across the fold, contact shade on supporting concrete.
      vec3 hangingVine(vec2 uv, float slope, float width, float fall) {
        float y = uv.y - slope*uv.x;
        float t = 1.-smoothstep(.13,1.,abs(uv.x)/width);
        float depth = min(y+fall*t,.028*t-y);
        float grow = smoothstep(-.007,.004,depth)*smoothstep(0.,.15,t);
        return vec3(grow, smoothstep(-.048,.032,y), t*smoothstep(-.034,.001,depth));
      }
      void main() {
        vec4 paint = texture2D(uAtlas, vUv);
        if (paint.a < .48 && vRib == 0.) discard;
        float luma = dot(paint.rgb,vec3(.26,.64,.10));
        float sun = smoothstep(.06,.66,luma);
        vec3 shade = mix(vec3(.70,.86,1.04), vec3(.69,.38,.52), uDusk);
        vec3 facade = paint.rgb * mix(shade, 1.35*uSunColor, sun);
        // Keep entire wall planes in blue shadow. Expose the paper colour
        // only in broken patches along the slanted concrete and window bands.
        vec2 local = vec2(fract(vUv.x * 3.),vUv.y);
        vec2 sheet = vec2(local.x - (vUv.x < 1./3. ? .34 : .06)*local.y, local.y);
        vec4 knife = texture2D(uPigment, sheet*vec2(3.8,2.1));
        vec3 wash = texture2D(uPigment, sheet*vec2(1.6,1.1)+.42).rgb;
        float edge = .48*wash.r + .34*knife.r + .18*knife.g;
        float exposure = smoothstep(.32,.53,luma + .24*(edge-.5) + .04*(knife.b-.5));
        vec3 ink = vec3(.66,.76,1.) * (max(.009, .56*luma-.044)+.013*knife.g);
        vec3 chalk = mix(vec3(.24,.30,.34),vec3(.76,.78,.71), smoothstep(.25,.80,edge));
        vec3 panel = mix(ink, chalk, exposure);
        panel += vec3(.63,.66,.56) * knife.a * smoothstep(.35,.56,edge) * (.10+sun*.63);
        facade = mix(facade, panel, .91 * (1.-uDusk-uNight));
        // Follow each painted terrace. A short, broad crown catches
        // the sky, with cooler tendrils descending from the same edge.
        float vines = texture2D(uNoise,local*vec2(9.,1.8)).r;
        float trail = .007+.018*vines*vines;
        vec4 above = textureLod(uAtlas,vec2(vUv.x,min(.999,vUv.y+trail)),3.);
        float below = moss(textureLod(uAtlas,vec2(vUv.x,max(.001,vUv.y-.010)),3.));
        float overhead = moss(above);
        float growth = max(moss(paint),max(below,.95*overhead));
        float top = .36+.48*below-.4*overhead;
        if (vUv.x < 1./3.) {
          float fall = .021+.076*vines*vines+.012*knife.g;
          vec2 p = local + vec2(.008*(knife.g-.5),.022*(edge-.5)+.009*(knife.g-.5));
          // Roof and exposed floor occupy adjacent parts of the first tile.
          vec3 drape = p.x < .60
            ? hangingVine(p-vec2(.518,.945),.35,.082,.71*fall)
            : hangingVine(p-vec2(.72,.782),.27,.12,1.31*fall);
          facade *= 1.-.59*drape.z;
          growth = max(growth,drape.x);
          top = mix(top,drape.y,drape.x);
        }
        float light = smoothstep(.19,.96,.57*edge+.29*knife.g+.45*top);
        vec3 leaves = mix(vec3(.013,.064,.043),vec3(.249,.415,.091),light*light);
        leaves *= mix(vec3(1.),vec3(.90,.48,.33),uDusk);
        facade *= 1.-.4*max(0.,above.g-paint.g)*above.a;
        facade = mix(facade,leaves,growth);
        // Recessed glass, with one broken ribbon of sun-grey mullions.
        // The stripes lean with the painted cores. Sample coverage fades
        // before a window becomes smaller than a pixel in a distant view.
        float summer=clamp(1.-uDusk-uNight,0.,1.)*(1.-.77*uWeather.x);
        float shear=vUv.x<1./3. ? .386 : (vUv.x>2./3. && local.x<.46 ? .244 : .004);
        vec2 course=vec2(local.x-shear*local.y,local.y-.27*local.x);
        vec2 bayUV=course*vec2(54.,32.);
        vec2 footprint=fwidth(bayUV);
        float resolve=1.-smoothstep(.37,.94,max(footprint.x,footprint.y));
        vec2 delta=abs(fract(bayUV)-.5);
        vec2 aa=clamp(footprint*.55,.015,.423);
        vec2 pane=1.-smoothstep(vec2(.404,.29)-aa,vec2(.404,.29)+aa,delta);
        float glass=pane.x*pane.y;
        float glazing=smoothstep(.011,.057,paint.b-paint.r)*(1.-smoothstep(.23,.41,luma));
        float openSide=vUv.x<1./3.?1.-smoothstep(.14,.217,course.x):1.;
        float pitch=glazing*openSide*resolve*(1.-growth);
        float blind=fract(33.168*fract(dot(floor(bayUV),vec2(.1351,.09431))));
        vec3 returnLight=vec3(.018,.037,.076)*(.48+.74*blind);
        float slab=smoothstep(.66,.78,1.-delta.y*2.);
        float glint=smoothstep(.74,.935,blind)*step(.83,fract(local.x*9.+knife.r*.26));
        vec3 cell=mix(facade*1.52+vec3(.074,.111,.142),returnLight,glass);
        cell+=vec3(.41,.61,.77)*glint*glass*slab;
        facade=mix(facade,cell,.93*pitch*(.3+.7*summer));
        float lime=smoothstep(.248,.531,luma+.13*(knife.g-.5))*(1.-growth);
        float chip=smoothstep(.29,.73,.53*knife.g+.47*wash.r+.31*knife.a);
        facade+=lime*vec3(.61,.57,.44)*(.31+.69*chip)*summer;
        facade+=leaves*growth*(.1+.71*top)*summer;
        float sunbreak = cloudVisibility(uPigment,vWorld);
        facade *= mix(vec3(.56,.64,.78),vec3(1.07,1.04,1.),sunbreak);
        vec3 moon = vec3(.002,.006,.014) + leaves.g * vec3(.012,.037,.051);
        facade = mix(facade, mix(paint.rgb*vec3(.052,.107,.215),moon,growth),uNight);
        // Three warm slits tucked under the exposed slabs of the first tower.
        if (vUv.x < 1./3.) {
          vec2 bay = vec2(vUv.x * 3., vUv.y);
          bay.y += .22 * (bay.x - .65);
          float d = min(windowDistance(bay - vec2(.624,.533)), windowDistance(bay - vec2(.669,.533)));
          d = min(d, windowDistance(bay - vec2(.68,.639)));
          facade += vec3(1.7,.66,.18) * (1. - smoothstep(.4, 1., d)) * (uNight + .21*uDusk);
        }
        if (vRib > 0.) {
          vec3 iron = vec3(.029,.044,.071) + (.58+.53*edge)*vRib*vRib*uSunColor;
          facade = iron * mix(vec3(.42,.53,.79),vec3(1.),sunbreak) * (1.-.91*uNight);
        }
        vec3 color = throughValley(facade, vWorld, vLayer);
        gl_FragColor = vec4(intoSky(color,vWorld), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });

  const skyline = new THREE.Mesh(buildSkylineGeometry(), material);
  landscapeLod(skyline);
  reflectInLake(skyline);
  if (!scene.userData.openWorld) scene.add(skyline);
  const planes = districts.slice(0, 2).map(([bearing, radius, height]) => {
    const a = THREE.MathUtils.degToRad(bearing);
    return new THREE.Vector4(Math.sin(a), -Math.cos(a), radius, height);
  });
  return { texture, planes };
}
