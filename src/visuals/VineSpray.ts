import * as THREE from 'three';

const V = THREE.Vector3;
const up = new V(0, 1, 0), forward = new V(0, 0, 1);

// XY stores the rotating cross-section, not a wrapped U coordinate. Thus a
// strand crossing the back seam retains its phase when the cord bows. The
// blade uses signed width and distance from its petiole instead (z < 0).
export function shadeFibres(shader: THREE.WebGLProgramParametersWithUniforms) {
  shader.vertexShader = 'attribute vec3 fibre; varying vec3 vFibre;\n' +
    shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vFibre=fibre;');
  shader.fragmentShader = 'varying vec3 vFibre;\n' +
    shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 f = vFibre;
      float x = abs(f.x);
      float a = atan(f.y,f.x);
      float arc = f.z*7.;
      float grain = a*9. + .83*sin(arc + a*3.) + .31*sin(arc*3.3+a);
      float rib = f.z < 0. ? (f.y-.13*x-.051*x*x)*42. : grain;
      // Attenuate the fine marks before the stems shrink to a few pixels.
      float line = smoothstep(.46,.99,cos(rib))*(1.-smoothstep(.4,2.4,fwidth(rib)));
      if (f.z < 0.) {
        diffuseColor.rgb *= .95 + .21*line*(1.-x);
      } else {
        float flute = .5+.5*sin(3.*a-.5*sin(arc));
        diffuseColor.rgb *= vec3(.91,.82,.76)+.28*flute+vec3(.61,.32,.12)*line;
      }`);
}

export function vineMaterial() {
  const mat = new THREE.MeshLambertMaterial({
    vertexColors: true, side: THREE.DoubleSide, emissive: 0x042016,
  });
  // Retain the variegation under girders. The fine turquoise filaments
  // catch more light than the dark green woody tissue underneath them.
  mat.onBeforeCompile = shader => {
    shadeFibres(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      totalEmissiveRadiance += diffuseColor.rgb*(.26+.51*smoothstep(.22,.75,diffuseColor.b));`);
  };
  return mat;
}

/** One indexed surface for a whole shoot. Growth runs along each branch, so
 * a lateral leaf can open when the shoot reaches its petiole. */
export class VineSpray {
  private xyz: number[] = [];
  private fibre: number[] = [];
  private rgb: number[] = [];
  private faces: number[] = [];
  private growth: number[] = [];

  get indexCount() { return this.faces.length; }

  private vertex(p: THREE.Vector3, c: THREE.Color, light: number, t: number) {
    this.xyz.push(p.x,p.y,p.z);
    this.rgb.push(c.r*light,c.g*light,c.b*light);
    this.growth.push(t);
  }

  stem(path: THREE.Vector3[], baseRadius: number, tipRadius: number,
       baseHex = 0x24533e, tipHex = 0x90c65f, sides = 6, start = 0, end = 1) {
    const tangent = new V(), u = new V(), v = new V(), p = new V();
    const root = new THREE.Color(baseHex), tip = new THREE.Color(tipHex), ink = new THREE.Color();
    const last = path.length-1;
    let arc = 0;
    for (let i = 0; i <= last && last > 0; i++) {
      const t = i/last;
      if (i) arc += path[i].distanceTo(path[i-1]);
      tangent.subVectors(path[Math.min(i+1,last)], path[Math.max(i-1,0)]).normalize();
      if (!tangent.lengthSq()) tangent.copy(up);
      // Transport a radial vector rather than switching axes at each bend.
      u.addScaledVector(tangent,-tangent.dot(u));
      if (u.lengthSq() < .0001) u.crossVectors(tangent, Math.abs(tangent.y) > .9 ? forward : up);
      u.normalize();
      v.crossVectors(tangent,u);
      ink.lerpColors(root,tip,t);
      const r = THREE.MathUtils.lerp(baseRadius,tipRadius,t);
      const row = this.growth.length;
      for (let j = 0; j < sides; j++) {
        const a = j*Math.PI*2/sides + .7*t;
        const radius = r * (1 + .065*Math.cos(a*3 + t*5));
        p.copy(path[i]).addScaledVector(u,radius*Math.cos(a)).addScaledVector(v,radius*Math.sin(a));
        this.fibre.push(Math.cos(a),Math.sin(a),arc);
        this.vertex(p,ink,.89+.21*Math.sin(2*a),start+(end-start)*t);
        if (i) {
          const x = row+j, y = row+(j+1)%sides;
          this.faces.push(x-sides,y-sides,x,y-sides,y,x);
        }
      }
    }
  }

  /** A folded lanceolate blade, with a short petiole, domed shoulders and
   * one bright, tapering midrib. Roll zero presents the blade to the sky. */
  leaf(root: THREE.Vector3, direction: THREE.Vector3, length: number,
       roll = 0, tintHex = 0x8bc544, start = .75, end = 1) {
    const axis = direction.clone().normalize();
    if (length <= 0 || !axis.lengthSq()) return;
    const side = new V().crossVectors(Math.abs(axis.y) > .94 ? forward : up,axis)
      .normalize().applyAxisAngle(axis,roll);
    const face = new V().crossVectors(axis,side);
    const middle = new V(), p = new V();
    const leaf = new THREE.Color(tintHex);
    const vein = leaf.clone().lerp(new THREE.Color(0xf1f797),.47);
    const neck = root.clone().addScaledVector(axis,length*.16).addScaledVector(face,.046*length);
    this.stem([root,neck],.026*length,.016*length,0x488453,0x89bc57,3,start,start+.16*(end-start));
    for (const [t,width,arch] of [[.15,.017,.043],[.34,.183,.085],[.57,.174,.104],[.8,.098,.064]]) {
      middle.copy(root).addScaledVector(axis,t*length).addScaledVector(face,arch*length)
        .addScaledVector(side,.06*length*t*t);
      const row = this.growth.length, time = start+t*(end-start);
      for (let j=0; j<4; j++) {
        const inner = j===1 || j===2;
        const w = inner ? (j===1 ? -.043 : .043) : j===0 ? -1 : .94;
        p.copy(middle).addScaledVector(side,w*width*length)
          .addScaledVector(face,inner ? 0 : -.32*width*length);
        this.fibre.push(w,t,-1);
        this.vertex(p,inner ? vein : leaf, (.55+t*.76)*(j===0 ? .7 : 1), time);
        if (t > .15 && j>0) {
          const k = row+j;
          this.faces.push(k-5,k-1,k-4, k-4,k-1,k);
        }
      }
    }
    const tip = this.growth.length;
    this.fibre.push(0,1,-1);
    this.vertex(p.copy(root).addScaledVector(axis,length).addScaledVector(side,length*.06),vein,1.24,end);
    for (let i=tip-4;i<tip-1;i++) this.faces.push(i,tip,i+1);
  }

  geometry() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(this.xyz,3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(this.rgb,3));
    geometry.setAttribute('fibre',new THREE.Float32BufferAttribute(this.fibre,3));
    geometry.setAttribute('growth',new THREE.Float32BufferAttribute(this.growth,1));
    geometry.setIndex(this.faces);
    geometry.computeVertexNormals();
    return geometry;
  }
}
