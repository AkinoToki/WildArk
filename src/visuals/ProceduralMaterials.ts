import * as THREE from 'three';
import { getBrushField } from './BrushField';
import { finishSurface } from './SurfaceFinish';

export interface ProceduralMaterialSet {
  concretePanel: THREE.MeshStandardMaterial;
  concreteDark: THREE.MeshStandardMaterial;
  rivetedIron: THREE.MeshStandardMaterial;
  oxidizedCopper: THREE.MeshStandardMaterial;
  warmWood: THREE.MeshStandardMaterial;
  meadowGround: THREE.MeshLambertMaterial;
  stonePath: THREE.MeshStandardMaterial;
  nightWindowWarm: THREE.MeshStandardMaterial;
  rhodesBeaconCyan: THREE.MeshStandardMaterial;
  hazardYellow: THREE.MeshStandardMaterial;
}

let activeAniso = 4;

function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1,
  srgb = true
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = activeAniso;
  return tex;
}

/**
 * Generates zero-external-asset procedural PBR textures (albedo + bump)
 * featuring riveted iron plates, oxidized copper patina, timber wood grain
 * and concrete seams. MeadowShade supplies the turf pigment.
 */
export function createProceduralMaterials(maxAnisotropy = 4): ProceduralMaterialSet {
  activeAniso = Math.max(1, Math.min(4, maxAnisotropy));
  let seed = 706;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  // 1. Riveted Iron Plates with subtle rust streaks & bolt heads
  const ironAlbedo = makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#555f6c';
    ctx.fillRect(0, 0, w, h);
    // Subtle layered iron panels
    ctx.fillStyle = '#46515e';
    ctx.fillRect(0, 0, w / 2, h / 2);
    ctx.fillStyle = '#606b77';
    ctx.fillRect(w / 2, h / 2, w / 2, h / 2);
    // Brushed micro-grain & subtle rust weathering
    for (let i = 0; i < 420; i++) {
      const rx = random() * w;
      const ry = random() * h;
      ctx.fillStyle = i % 7 === 0 ? 'rgba(154,78,42,0.22)' : 'rgba(255,255,255,0.04)';
      ctx.fillRect(rx, ry, 2 + random() * 14, 1.5);
    }
    // Crisp dark plate seams
    ctx.strokeStyle = '#14181f';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
    ctx.beginPath();
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w / 2, h);
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();
    // Rivet rows along seams
    const rivetCoords = [12, 40, 68, 96, 114, 142, 170, 198, 226, 244];
    for (const r of rivetCoords) {
      for (const line of [10, h / 2 - 10, h / 2 + 10, h - 10]) {
        ctx.fillStyle = '#1b1f27';
        ctx.beginPath();
        ctx.arc(r + 1, line + 1, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#6b778c';
        ctx.beginPath();
        ctx.arc(r, line, 2.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, 2, 2);

  const ironBump = makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#202020';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, w - 4, h - 4);
    ctx.beginPath();
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w / 2, h);
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();
    const rivetCoords = [12, 40, 68, 96, 114, 142, 170, 198, 226, 244];
    for (const r of rivetCoords) {
      for (const line of [10, h / 2 - 10, h / 2 + 10, h - 10]) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(r, line, 3.0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, 2, 2, false);

  // 2. Oxidized Copper Pipes (Warm copper + verdigris patina bands)
  const copperAlbedo = makeCanvasTexture(128, 128, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#a66241');
    grad.addColorStop(0.5, '#7c533c');
    grad.addColorStop(1, '#4c8e7c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = i % 3 === 0 ? 'rgba(94, 194, 166, 0.25)' : 'rgba(226, 149, 102, 0.16)';
      ctx.beginPath();
      ctx.arc(random() * w, random() * h, 2 + random() * 8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#2b2420';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.25);
    ctx.lineTo(w, h * 0.25);
    ctx.moveTo(0, h * 0.75);
    ctx.lineTo(w, h * 0.75);
    ctx.stroke();
  }, 1, 2);

  // Patina is rougher than exposed copper. Reuse the same oxide flecks
  // without interpreting an sRGB texture as linear roughness data.
  const copperSurface = makeCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.drawImage(copperAlbedo.image, 0, 0);
    const pixels = ctx.getImageData(0, 0, w, h);
    const d = pixels.data;
    for (let i = 0; i < d.length; i += 4) {
      d[i] = d[i + 1] = d[i + 2] = THREE.MathUtils.clamp(134 + d[i + 1] - d[i], 70, 240);
    }
    ctx.putImageData(pixels, 0, 0);
  }, 1, 2, false);

  // 3. Warm Timber Wood Planks (grain + plank seams + nail dots)
  const woodAlbedo = makeCanvasTexture(256, 256, (ctx, w, h) => {
    const plankColors = ['#b47644', '#a56738', '#bf824e', '#9c6033'];
    const plankH = h / 4;
    for (let p = 0; p < 4; p++) {
      ctx.fillStyle = plankColors[p];
      ctx.fillRect(0, p * plankH, w, plankH);
      for (let g = 0; g < 26; g++) {
        ctx.strokeStyle = g % 2 === 0 ? 'rgba(68, 36, 14, 0.14)' : 'rgba(255, 224, 178, 0.08)';
        ctx.lineWidth = 1 + random() * 2;
        ctx.beginPath();
        const y0 = p * plankH + random() * plankH;
        ctx.moveTo(0, y0);
        ctx.bezierCurveTo(w * 0.33, y0 + (random() - 0.5) * 8, w * 0.66, y0 + (random() - 0.5) * 8, w, y0);
        ctx.stroke();
      }
      ctx.strokeStyle = '#3d210e';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(0, p * plankH, w, plankH);
      // Nail heads
      ctx.fillStyle = '#29190e';
      ctx.beginPath();
      ctx.arc(14, p * plankH + plankH * 0.5, 2.5, 0, Math.PI * 2);
      ctx.arc(w - 14, p * plankH + plankH * 0.5, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 1, 1);

  const woodBump = makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#909090';
    ctx.fillRect(0, 0, w, h);
    const plankH = h / 4;
    for (let p = 0; p < 4; p++) {
      ctx.strokeStyle = '#1a1a1a';
      ctx.lineWidth = 4;
      ctx.strokeRect(0, p * plankH, w, plankH);
      for (let g = 0; g < 18; g++) {
        ctx.strokeStyle = 'rgba(220,220,220,0.22)';
        ctx.beginPath();
        const y = p * plankH + random() * plankH;
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    }
  }, 1, 1, false);

  // 4. Rhodes Island Architectural Concrete Panel
  const concreteAlbedo = makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#e7ecf2';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 48; i++) {
      const shade = 223 + Math.floor(random() * 12);
      ctx.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`;
      ctx.fillRect(random() * w, random() * h, 17+random()*41, 5+random()*21);
    }
    // Architectural bevel seams + bolt indents
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.15)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();
    for (const bx of [16, w - 16]) {
      for (const by of [16, h / 2 - 16, h / 2 + 16, h - 16]) {
        ctx.fillStyle = 'rgba(71, 85, 105, 0.22)';
        ctx.beginPath();
        ctx.arc(bx, by, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, 2, 2);

  const concreteRelief = makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#eeeeee';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#777777';
    ctx.lineWidth = 2;
    for (const y of [0, h / 2]) ctx.strokeRect(0, y, w, h / 2);
    ctx.fillStyle = '#444444';
    for (const x of [16, w - 16]) for (const y of [16, h / 2 - 16, h / 2 + 16, h - 16]) {
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, 2 * Math.PI);
      ctx.fill();
    }
  }, 2, 2, false);

  // 6. Hazard Yellow Industrial Stripe
  const hazardAlbedo = makeCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#18181b';
    for (let i = -h; i < w + h; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 14, 0);
      ctx.lineTo(i - h + 14, h);
      ctx.lineTo(i - h, h);
      ctx.closePath();
      ctx.fill();
    }
  }, 2, 1);

  const materials = {
    concretePanel: new THREE.MeshStandardMaterial({
      map: concreteAlbedo,
      bumpMap: concreteRelief, bumpScale: .025,
      roughness: 0.72,
      metalness: 0.08,
    }),
    concreteDark: new THREE.MeshStandardMaterial({
      map: concreteAlbedo,
      bumpMap: concreteRelief, bumpScale: .025,
      color: 0x475569,
      roughness: 0.78,
      metalness: 0.14,
    }),
    rivetedIron: new THREE.MeshStandardMaterial({
      map: ironAlbedo,
      bumpMap: ironBump, bumpScale: .034,
      roughness: 0.48,
      metalness: 0.35,
    }),
    oxidizedCopper: new THREE.MeshStandardMaterial({
      map: copperAlbedo,
      roughnessMap: copperSurface, roughness: .95,
      bumpMap: copperSurface, bumpScale: .014,
      metalness: .42,
    }),
    warmWood: new THREE.MeshStandardMaterial({
      map: woodAlbedo,
      bumpMap: woodBump, bumpScale: .022,
      roughness: 0.76,
      metalness: 0.04,
    }),
    meadowGround: new THREE.MeshLambertMaterial({
      vertexColors: true,
    }),
    stonePath: new THREE.MeshStandardMaterial({
      color: 0xe2dfd3, roughness: .64,
    }),
    nightWindowWarm: new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xffb347,
      emissiveIntensity: 0.18,
      roughness: 0.2,
    }),
    rhodesBeaconCyan: new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.85,
      roughness: 0.18,
      metalness: 0.25,
    }),
    hazardYellow: new THREE.MeshStandardMaterial({
      map: hazardAlbedo,
      roughness: 0.55,
      metalness: 0.15,
    }),
  };
  finishSurface(materials.concretePanel, 'concrete');
  finishSurface(materials.concreteDark, 'concrete');
  finishSurface(materials.rivetedIron, 'steel');
  for(const mat of [materials.concretePanel,materials.concreteDark]) satinFinish(mat);
  return materials;
}

/** An object-space dominant plane avoids stretching on piers. Prime repeats
 * and small rotations break up the periodic wash without a detail pass. */
export function satinFinish(material:THREE.MeshStandardMaterial, wetness={value:0}) {
  const previous=material.customProgramCacheKey(), paint=material.onBeforeCompile;
  material.customProgramCacheKey=()=>previous+'-satin-5';
  material.onBeforeCompile=(shader,renderer)=>{
    paint.call(material,shader,renderer);
    shader.uniforms.vaPigment={value:getBrushField()};
    shader.uniforms.vaWet=wetness;
    const varyings='varying vec2 vaPlane; varying float vaUp;\n';
    shader.vertexShader=varyings+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec3 vaAxis=abs(normal);
      vaPlane=vaAxis.y>=max(vaAxis.x,vaAxis.z) ? position.xz :
        vaAxis.x>vaAxis.z ? position.zy : position.xy;
      vaUp=max(0.,normal.y);
    `);
    shader.fragmentShader=varyings+`
      uniform sampler2D vaPigment;
      uniform float vaWet;
      float vaStroke(vec2 p,float period,float angle) {
        mat2 turn=mat2(1.,angle,-angle,1.);
        return texture2D(vaPigment,turn*p/period,1.15).r-.5;
      }
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float vaNear=1.-smoothstep(52.,85.,length(vViewPosition));
      if (vaNear>0.) {
        float ink=vaStroke(vaPlane,7.,.069)+vaStroke(vaPlane,11.,-.048)
          +vaStroke(vaPlane,17.,.085)+vaStroke(vaPlane,23.,-.109)+vaStroke(vaPlane,31.,.024);
        diffuseColor.rgb *= 1.+vaNear*clamp(.185*ink,-.10,.10);
      }
      diffuseColor.rgb*=1.-.13*vaWet*vaUp;
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor *= 1.-.39*vaWet*vaUp;
    `);
  };
  return material;
}

/** Sixteen curtain, pelmet and screen arrangements. RGB stores linear
 * lamplight per room and A is a stable occupancy threshold, not opacity. */
export function windowTexture() {
  const size=128, side=size/4, pixels=new Uint8Array(size*size*4);
  for(let room=0;room<16;room++) {
    const amber=.39+(room*7%5)*.039;
    for(let j=0;j<side;j++)for(let i=0;i<side;i++) {
      const u=(i+.5)/side,v=(j+.5)/side;
      const x=(room%4)*side+i,y=Math.floor(room/4)*side+j;
      const lamp=Math.max(0,1-2*Math.hypot(u-.52,v-.83));
      const curtain=(room&1 ? u : 1-u)<.11+.07*(room%4)+.11*v;
      const screen=room%3===0 && u>.63 && u<.71;
      const desk=v<.18+.14*(u<.45 ? 1:0) && room%4!==2;
      const shadow=(curtain?.34:1)*(screen?.19:1)*(desk?.35:1)*(v>.92?.51:1);
      const intensity=Math.min(1,(.40+.28*v+lamp*.76)*shadow);
      const idx=4*(x+y*size);
      pixels[idx]=255*intensity;
      pixels[idx+1]=255*intensity*(amber+lamp*.11);
      pixels[idx+2]=255*intensity*(.135+lamp*.15);
      pixels[idx+3]=8+room*16;
    }
  }
  const texture=new THREE.DataTexture(pixels,size,size);
  texture.name='Room lights and shutters';
  texture.minFilter=texture.magFilter=THREE.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}
