import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { meadowHeight } from '../src/physics/MeadowReactions';
import { beacons } from '../src/sandbox/HighlandTrials';
import { highlandHint } from '../src/ui/HighlandHud';
import { HighlandBeacons } from '../src/visuals/HighlandBeacons';
import { LakeBeacon } from '../src/visuals/LakeBeacon';

const idle = {
  rift:false, tower:false, riftReady:false, rotorStopped:false,
  wallBroken:false, guardsLeft:2, onRoof:false, atConsole:null,
};

describe('Highland beacon landmarks', () => {
  it('shares the painted insets, leaving the tower walkway and machinery clear', () => {
    const scene = new THREE.Scene();
    new HighlandBeacons(scene);
    const rift = scene.getObjectByName('rift beacon')!;
    const tower = scene.getObjectByName('tower beacon')!;
    const a = rift.getObjectByName('Projector') as THREE.Mesh;
    const b = tower.getObjectByName('Projector') as THREE.Mesh;
    expect(a.geometry).toBe(b.geometry);
    expect(rift.position.toArray()).toEqual([beacons.rift.x,beacons.rift.y,beacons.rift.z]);
    expect(tower.position.toArray()).toEqual([beacons.tower.x,beacons.tower.y,beacons.tower.z]);
    scene.updateMatrixWorld();
    const inset = new THREE.Box3().setFromObject(a);
    for (const x of [inset.min.x,rift.position.x,inset.max.x]) {
      for (const z of [inset.min.z,rift.position.z,inset.max.z]) {
        expect(meadowHeight(x,z)).toBeCloseTo(inset.min.y,4);
      }
    }
    const bounds = new THREE.Box3().setFromObject(b);
    expect(bounds.min.y).toBeCloseTo(10);
    expect(bounds.max.y).toBeLessThan(10.11);
    expect(bounds.min.x).toBeGreaterThan(29.5+.85);
    expect(bounds.max.x).toBeLessThan(33.2-.84);
  });

  it('lights three independent columns only after activation and retracts on reset', () => {
    const scene = new THREE.Scene();
    const lake = new LakeBeacon(scene);
    const landmarks = new HighlandBeacons(scene);
    const rift = scene.getObjectByName('rift beacon')!;
    const tower = scene.getObjectByName('tower beacon')!;
    const lens = rift.getObjectByName('Lens')!;
    const beam = rift.getObjectByName('Pillar')!;
    const ready = {...idle,riftReady:true,rotorStopped:true};
    const rest = lens.position.y;
    landmarks.update(.3,ready);
    expect(lens.position.y).toBeGreaterThan(rest);
    expect(beam.visible).toBe(false);
    landmarks.update(.3,{...ready,rift:true});
    expect(beam.visible).toBe(true);
    expect(beam.scale.y).toBeGreaterThan(0);
    expect(beam.scale.y).toBeLessThan(1);
    expect(tower.getObjectByName('Pillar')!.visible).toBe(false);
    lake.update(0,[1,1,1],1);
    landmarks.update(1,{...ready,rift:true,tower:true});
    expect(beam.scale.y).toBe(1);
    expect(scene.getObjectByName('Beacon pillar')!.visible).toBe(true);
    expect(scene.getObjectsByProperty('name','Pillar').filter(node => node.visible)).toHaveLength(2);
    landmarks.update(0,idle);
    expect(beam.visible).toBe(false);
    expect(lens.position.y).toBeLessThan(rest+.06);
  });
});

describe('Highland field notes', () => {
  it('keeps the rift action hidden until the wall, guards and interaction checks pass', () => {
    const feet = new THREE.Vector3().copy(beacons.rift);
    expect(highlandHint(idle,new THREE.Vector3(0,0,22))).toBeNull();
    expect(highlandHint({...idle,atConsole:'rift'},feet)?.activate).toBe(false);
    const cleared = {...idle,wallBroken:true,guardsLeft:0,riftReady:true};
    expect(highlandHint({...idle,wallBroken:true,guardsLeft:1},feet)?.text).toContain('1');
    expect(highlandHint(cleared,feet)?.activate).toBe(false);
    expect(highlandHint({...cleared,atConsole:'rift'},feet)?.activate).toBe(true);
    expect(highlandHint({...cleared,rift:true},feet)).toBeNull();
  });

  it('does not offer the tower action to a flyover or after restoration', () => {
    const feet = new THREE.Vector3().copy(beacons.tower);
    const stopped = {...idle,rotorStopped:true};
    expect(highlandHint(idle,new THREE.Vector3(22.5,0,-29.8))?.zone).toBe('Z-04');
    expect(highlandHint(stopped,feet)?.activate).toBe(false);
    expect(highlandHint({...idle,onRoof:true,atConsole:'tower'},feet)?.activate).toBe(false);
    expect(highlandHint({...stopped,onRoof:true,atConsole:'tower'},feet)?.activate).toBe(true);
    expect(highlandHint({...stopped,tower:true},feet)).toBeNull();
  });
});
