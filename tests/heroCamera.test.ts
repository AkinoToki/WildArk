import { describe, expect, it } from 'vitest';
import { Group, Vector3 } from 'three';
import { HeroCamera, HERO_PATHS, matte, envelope } from '../src/cinematic/HeroCameraSpline';
import { fovToFocalLength } from '../src/cinematic/Lens';
import { lookout } from '../src/cinematic/Lookout';
import { VISIT_IDS } from '../src/cinematic/VisitTracker';
import { titleFor } from '../src/cinematic/RegionShowcase';
import { REGIONS } from '../src/world/WorldRegistry';

describe('arrival camera contracts',()=>{
  it('binds a separate dolly to every footprint and both hidden stops',()=>{
    expect(Object.keys(HERO_PATHS).sort()).toEqual([...VISIT_IDS].sort());
    expect(new Set(VISIT_IDS.map(id=>HERO_PATHS[id])).size).toBe(9);
    for(const region of REGIONS) expect(region.showcase).toBe(HERO_PATHS[region.id]);
    expect(titleFor('whitecove')).toMatchObject({code:'SECTOR 07',coordinates:'N 380°  E 260°',elevation:'+42.0M'});
    expect(titleFor('deepMine04').elevation).toBe('-12.0M');
  });

  it('hands the view back after the lettering fades and never shows the title over gameplay',()=>{
    expect(envelope(0)).toEqual({blend:0,title:0,move:0});
    expect(envelope(.5)).toMatchObject({blend:1,title:0});
    expect(envelope(2.1)).toMatchObject({blend:1,title:1,move:.5});
    expect(envelope(3.95).title).toBe(0);
    expect(envelope(4.2)).toEqual({blend:0,title:0,move:1});
  });

  it.each(VISIT_IDS)('%s keeps both travellers inside the lower part of the same 21:9 gate',id=>{
    const path=HERO_PATHS[id], shot=new HeroCamera(path);
    const pair=new Group().add(new Group(), new Group());
    const ledge=lookout(id,pair);
    ledge.updateMatrixWorld();
    expect(path.durationSec).toBe(4.2);
    expect(fovToFocalLength(shot.camera.fov)).toBeCloseTo(28);
    const start=shot.sample(0,16/9).position.clone();
    expect(start.distanceTo(shot.sample(4.2,16/9).position)).toBeGreaterThan(1);
    const still=shot.sample(0,16/9,true).matrixWorld.clone();
    expect(shot.sample(4.2,16/9,true).matrixWorld.equals(still)).toBe(true);
    for(const t of [.5,1.3,2.1,3.5,3.9]) {
      const reference:Vector3[]=[];
      for(const aspect of [16/9,9/16,4/3,21/9,32/9]) {
        const gate=matte(aspect);
        expect(aspect*gate.width/gate.height).toBeCloseTo(21/9);
        const camera=shot.sample(t,aspect);
        expect(camera.position.y-path.ledge[1]).toBeLessThan(2.2);
        for(const [i,child] of pair.children.entries()) {
          const foot=child.getWorldPosition(new Vector3());
          const head=foot.clone().add(new Vector3(0, i===0?1.98:1.65,0)).project(camera);
          foot.project(camera);
          foot.x/=gate.width;
          foot.y/=gate.height;
          expect(Math.abs(foot.x)).toBeLessThan(.4);
          expect(foot.y).toBeGreaterThan(-1);
          expect(head.y/gate.height).toBeLessThan(-.15);
          expect(head.y/gate.height-foot.y).toBeGreaterThan(.23);
          if(reference[i]) expect(reference[i].distanceTo(foot)).toBeLessThan(1e-6);
          else reference[i]=foot;
        }
      }
    }
  });
});
