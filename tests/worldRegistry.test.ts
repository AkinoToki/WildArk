import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import {
  REGIONS, getRegion, nearestRegion, offsetOf, projectPoint, regionAt, siteRegion,
  toLocal, toWorld, type RegionId,
} from '../src/world/WorldRegistry';
import { projectLandmark } from '../src/ui/Compass';
import { chooseRoute, waypoint, type RouteState } from '../src/ui/FieldRoute';
import { HighlandTrials } from '../src/sandbox/HighlandTrials';
import { LakeTrial } from '../src/sandbox/LakeTrial';
import { Letters } from '../src/east/Letters';
import { createRecoveryWorld } from '../src/recovery/sim/engine';
import { windowLetter, supplyTip } from '../src/recovery/view/WindowLetter';
import { atlas, destinations } from '../src/recovery/view/FieldAtlas';
import { localSites, tileRegions } from '../src/recovery/world/RegionalSites';
import { newHomestead, place, stations } from '../src/recovery/sim/homestead';
import { type Tile } from '../src/recovery/sim/architecture';

const survey: [RegionId, number, number, number, number, number][] = [
  ['frostlake', -26, -2, -420, -140, 18],
  ['outpost07', 52, 6, -120, -260, 26],
  ['maplevale', 56, 20, 180, -320, 14],
  ['highlands', 0, 0, -380, 220, 68],
  ['quarry04', 52, -10, 460, -140, -12],
  ['singularity', -20, 24, -60, 340, 54],
  ['whitecove', 120, 0, 380, 260, 42],
];

describe('M0 world registry', () => {
  it('matches all seven survey origins and keeps the story elevation independent of the floor', () => {
    expect(REGIONS.map(r => r.id)).toEqual(survey.map(row => row[0]));
    expect(new Set(REGIONS.map(r => r.stationId)).size).toBe(7);
    for (const [i, [id, x, z, X, Z, elevation]] of survey.entries()) {
      const region = getRegion(id);
      expect(region.code).toBe('SECTOR 0' + (i + 1));
      expect(region.anchor).toEqual([X,0,Z]);
      expect(region.elevationM).toBe(elevation);
      expect(offsetOf(id)).toEqual({ x:X-x, z:Z-z });
      expect(toWorld(id, {x,z})).toEqual({x:X,z:Z});
      expect(regionAt({x:X,z:Z})).toBe(id);
      expect(nearestRegion({x:X,z:Z})).toBe(id);
    }
  });

  it('round trips local and world XYZ, preserving Y and the original vector', () => {
    const p = new Vector3(13.75, -17.2, 31.5);
    for (const [id] of survey) {
      const world = toWorld(id,p);
      expect(world).not.toBeInstanceOf(Vector3);
      expect(toLocal(id, world)).toEqual({x:13.75,y:-17.2,z:31.5});
      expect(toWorld(id, toLocal(id,world))).toEqual(world);
    }
    expect(p.toArray()).toEqual([13.75,-17.2,31.5]);
  });

  it('uses closed nonoverlapping footprints and an unambiguous frame in wilderness', () => {
    for (const a of REGIONS) {
      const [x,,z] = a.anchor;
      expect(regionAt({x:x+a.boundsRadius,z})).toBe(a.id);
      expect(regionAt({x:x+a.boundsRadius+.01,z})).toBeUndefined();
      for (const b of REGIONS) if (b !== a) {
        expect(Math.hypot(x-b.anchor[0], z-b.anchor[2])).toBeGreaterThan(a.boundsRadius+b.boundsRadius);
      }
    }
    const middle = { x:-270, z:-200 };
    expect(regionAt(middle)).toBeUndefined();
    expect(nearestRegion(middle)).toBe('frostlake');
    expect(nearestRegion({...middle,x:-269.99})).toBe('outpost07');
  });

  it('keeps every projected marker at the same physical point after rebasing', () => {
    const marker = { id:'combat', label:'遭遇', shortCode:'Z-05', color:'#fff', position:{x:-18,y:1,z:24} };
    for (const [id] of survey) {
      const shown = projectLandmark(marker,id);
      expect(toWorld(id,shown.position)).toEqual(toWorld('singularity',marker.position));
    }
    expect(marker.position).toEqual({x:-18,y:1,z:24});
    expect(projectLandmark(marker,'singularity')).toBe(marker);
  });

  it('distinguishes identical local mine mouths and prevents false auto-selection of the east line', () => {
    const point = { x:53,y:0,z:-4 };
    const state: RouteState = {
      regionId:'outpost07', trials:new HighlandTrials(), lake:new LakeTrial(), east:new Letters(),
      core:null, sky:point, anchor:point, wall:point, rotor:point, slope:point,
      bowling:{ hits:0,peakSpeed:0 }, bossWon:false, bossActive:false, flight:false,
      relay:{point,tip:'04',done:false},
      recovery:{point,tip:'07',done:false,stageLabel:'07',waterMl:0,targetMl:10000},
    };
    expect(waypoint('recovery',state,point).point).toBe(point);
    const relay = waypoint('relay',state,{ ...point });
    expect(toWorld('outpost07',relay.point)).toEqual(toWorld('quarry04',point));
    expect(chooseRoute('auto',null,state,point)?.stop).toBe('lake');
    expect(chooseRoute('auto',null,{...state,regionId:'whitecove'},point)?.stop).toBe('east');
  });

  it('projects atlas distances and preserves legacy station ownership', () => {
    const h = newHomestead();
    const feet = {x:0,y:0,z:0};
    expect(stations.map(siteRegion)).toEqual(['frostlake','whitecove','whitecove']);
    const spot = destinations(h)[0];
    const p = projectPoint(spot,'outpost07','highlands');
    const svg = atlas(h,feet,'yard','','highlands');
    expect(svg).toContain('取消标记 · '+Math.round(Math.hypot(p.x,p.z))+' m');
    for (const r of REGIONS) expect(svg).toContain(r.nameZh);
  });

  it('shows the same world distance on the warm window letter, restock hint and map', () => {
    const h = newHomestead();
    h.cargo.metal = 0;
    const feet = stations[0], state = createRecoveryWorld();
    const a = toWorld('frostlake',feet), b = toWorld('whitecove',stations[1]);
    const metres = Math.round(Math.hypot(b.x-a.x,b.z-a.z))+' m';
    expect(windowLetter(state,h,feet,'frostlake')).toContain(metres);
    expect(supplyTip(h,'shelter',feet,'frostlake')).toContain(metres);
    expect(atlas(h,feet,stations[1].id,'','frostlake')).toContain('取消标记 · '+metres);
  });

  it('filters scene ownership without renumbering or mutating R47 placements', () => {
    const h = newHomestead();
    for (const x of [14,64]) {
      const at = { x,y:0,z:28,turn:0 };
      expect(place(h,'shelter',at,{...at,z:32})).toBe('');
    }
    const before = JSON.stringify(h);
    const town = localSites(h,'whitecove');
    expect(town.pieces[0].at).toBeNull();
    expect(town.pieces[1]).toBe(h.pieces[1]);
    expect(localSites(h,'highlands').pieces[1].at).toBeNull();
    expect(JSON.stringify(h)).toBe(before);
  });

  it('keeps a contiguous kit house in one region even across a legacy plot boundary', () => {
    const tile = (id:number,x:number):Tile => ({
      id, at:{x,y:0,z:24,turn:0}, sides:[null,null,null,null],roof:null,ridge:0,
    });
    const owners = tileRegions([tile(2,63.5),tile(1,60),tile(3,67),tile(4,84)]);
    expect(owners.get(1)).toBe('maplevale');
    expect(owners.get(2)).toBe(owners.get(1));
    expect(owners.get(3)).toBe(owners.get(1));
    expect(owners.get(4)).toBe('whitecove');
  });
});
