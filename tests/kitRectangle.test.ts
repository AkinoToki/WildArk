import { describe, expect, it } from 'vitest';
import { campPorts, type Tile } from '../src/recovery/sim/architecture';
import { newHomestead } from '../src/recovery/sim/homestead';
import { furnishKitRoom, furnishLiveKitRoom, kitRooms, liveKitRooms, validateKitRooms } from '../src/recovery/sim/kitRoom';
import { nearestDoor } from '../src/recovery/sim/roomPlan';
import { validLayout, type Furnishing } from '../src/recovery/sim/studio';

function house(n: number) {
  const h = newHomestead();
  h.tiles = Array.from({length:n}, (_,i): Tile => ({
    id:i+1, at:{x:14+i*3.5,y:0,z:28,turn:0}, roof:'roof', ridge:0,
    sides:[i===0?'door':'wall', i===n-1?'door':null, 'window',i===0?'wall':null],
  }));
  return h;
}
const chair: Furnishing = { kind:'chair',level:0,x:0,z:0,turn:0 };
describe('Rectangular kit rooms use the actual assembled frame', () => {
  it.each([1,2,4])('preserves the %i-bay outline, offset door and second doorway', n => {
    const h=house(n), [r]=liveKitRooms(h), d=r.design;
    expect([d.width,d.depth]).toEqual([3.5*n,3.5]);
    expect(d.kitPlan!.cut).toBeUndefined();
    expect(d.kitPlan!.bays.length).toBe(2*n+2);
    expect(d.kitPlan!.entry).toEqual({x:1.75*(1-n),z:1.75});
    expect(nearestDoor(d,d.width/2,0)).toMatchObject({side:1,x:d.width/2,z:0});
    expect(validLayout(d,r.items)).toBe(true);
    expect(furnishLiveKitRoom(h,r.id,[{...chair,x:d.width/2-1}])).toBe(false);
    expect(furnishLiveKitRoom(h,r.id,[{...chair,x:d.kitPlan!.entry.x}])).toBe(false);
    expect(furnishLiveKitRoom(h,r.id,[])).toBe(true);
    expect(liveKitRooms(h)[0].items).toEqual([]);
    expect(validateKitRooms(h)).toBe(true);
  });

  it('adapts an R9 clamped save once, clears travel points and never rewrites cargo or the source snapshot', () => {
    const h=house(4);
    expect(kitRooms(h)[0].design.width).toBe(10);
    expect(furnishKitRoom(h,1001,[{...chair,x:-3.75,z:0},{...chair,x:2.5,z:-1}])).toBe(true);
    const old=structuredClone(h);
    expect(validateKitRooms(h)).toBe(true);
    const [room]=liveKitRooms(h);
    expect(room.items).toHaveLength(2);
    expect(room.items).toContainEqual({...chair,x:3.5,z:-.75});
    expect(room.items).not.toContainEqual({...chair,x:-5.25});
    expect(validLayout(room.design,room.items)).toBe(true);
    expect(h).toEqual(old);
    expect(furnishLiveKitRoom(h,room.id,room.items)).toBe(true);
    expect(h.kitLayouts![0].footprint).not.toBe(old.kitLayouts![0].footprint);
    expect(validateKitRooms(h)).toBe(true);
    expect(liveKitRooms(h)).toEqual([room]);
    expect(campPorts(h)).toEqual(campPorts(old));
    expect(h.cargo).toEqual(old.cargo);
    h.kitLayouts![0].items=[{...chair,x:6}];
    expect(validateKitRooms(h)).toBe(false);
  });
});
