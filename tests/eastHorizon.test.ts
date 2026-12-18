import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EAST_WALL } from '../src/east/Bounds';
import { buildSkylineGeometry } from '../src/visuals/RuinedSkyline';
import { buildHighlandRim } from '../src/visuals/HighlandRim';
import { hazeBank, buildRidges } from '../src/visuals/EnvironmentBackdrop';
import { buildEscarpments } from '../src/visuals/Escarpments';
import { createRuinBelt } from '../src/visuals/RuinBelt';
import { createWindbreak } from '../src/visuals/Windbreak';

describe('east line panorama',()=>{
  it('clears the former east boundary and the entire new walking area of non-collidable scenery',()=>{
    const rim = buildHighlandRim(), belt = createRuinBelt(new THREE.MeshStandardMaterial());
    const wood = createWindbreak({},new THREE.Texture()).children[0];
    const pieces = [...rim.children, ...belt.children.slice(0,4), wood, new THREE.Mesh(buildEscarpments()),
      new THREE.Mesh(buildSkylineGeometry())] as THREE.Mesh[];
    const p = new THREE.Vector3();
    for (const mesh of pieces) {
      const {position} = mesh.geometry.attributes;
      mesh.updateMatrixWorld();
      let intrusion=0;
      for (let i=0;i<position.count;i++) {
        p.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld);
        if(p.y>=0) intrusion=Math.max(intrusion,Math.min(p.x-47,EAST_WALL-1-p.x,47-Math.abs(p.z)));
      }
      expect(intrusion, 'piece '+pieces.indexOf(mesh)).toBe(0);
    }
  });

  it('keeps the new horizon low above the white ring and stacks high-rises beyond the east cliff',()=>{
    const skyline = buildSkylineGeometry().attributes.position;
    let highest=0, nearest=Infinity;
    for (let i=0;i<skyline.count;i++) {
      if(Math.abs(skyline.getZ(i))<48 && skyline.getX(i)>0) {
        nearest=Math.min(nearest,skyline.getX(i));
        highest=Math.max(highest,skyline.getY(i));
      }
    }
    expect(highest).toBeGreaterThan(60);
    expect(nearest).toBeGreaterThan(220);
    const ground = (buildHighlandRim().children[0] as THREE.Mesh).geometry.attributes.position;
    let lip=-Infinity;
    for (let i=0;i<ground.count;i++) {
      if(ground.getX(i)>140 && ground.getZ(i)<-50) lip=Math.max(lip,ground.getY(i));
    }
    expect(lip).toBeGreaterThan(0);
    expect(lip).toBeLessThan(6);
  });

  it('keeps the repeating mist textures continuous at the two semicircles and the seam',()=>{
    for(const [radius,cycles] of [[85,4],[151,5]]) {
      const {uv}=hazeBank(radius,72).attributes;
      const last=uv.count/2-1;
      let gap=0;
      for(let i=1;i<=last;i++) gap=Math.max(gap,Math.abs(uv.getX(i)-uv.getX(i-1))*cycles);
      expect(gap).toBeLessThan(.35);
      const repeats=cycles*(uv.getX(last)-uv.getX(0));
      expect(repeats).toBeCloseTo(Math.round(repeats));
    }
  });

  it('seals both long edges under a flying camera and carries translucent banks beyond the roof',()=>{
    const material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
    const skirt=new THREE.Mesh(buildRidges(),material);
    const banks=[45,64,85,151].map(r=>new THREE.Mesh(hazeBank(r,72),material));
    const direction=new THREE.Vector3();
    for (const x of [50,76,121,170,192]) for(const side of [-1,1]) {
      const ray=new THREE.Raycaster(new THREE.Vector3(x,22,0),direction.set(0,-.17,side).normalize());
      expect(ray.intersectObject(skirt).length).toBeGreaterThan(0);
      const fog=new THREE.Raycaster(new THREE.Vector3(x,13,0),direction.set(1,0,side*.21).normalize());
      expect(fog.intersectObjects(banks)[0].point.x).toBeGreaterThan(EAST_WALL);
    }
  });
});
