import { describe, expect, it } from 'vitest';
import { scratchStore } from '../src/core/Playtest';
import {
  canLink, connectGrid, ensureGrid, gridHops, gridIron, placeGrid, previewGrid, removeGrid,
  type Point3, type PowerGrid,
} from '../src/power/PowerGridSim';
import { CORE_POS, PUMP_POS } from '../src/power/PowerSites';
import { applyEcologyAction } from '../src/recovery/sim/ecology';
import {
  advanceRecovery, collectFactoryToBag, createRecoveryWorld, stepRecovery, verifyConservation,
} from '../src/recovery/sim/engine';
import { deployStarterLine, deployTwinLines } from '../src/recovery/sim/factory';
import { breaker, meter } from '../src/recovery/sim/homePower';
import { newHomestead } from '../src/recovery/sim/homestead';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { createIrrigatedTrial, RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';

const at = (x: number, z = 0, y = 0): Point3 => [CORE_POS[0]+x, CORE_POS[1]+y, CORE_POS[2]+z];
const pump = (g: PowerGrid) => g.nodes.find(n => n.id === 'pump')!;
function line(g: PowerGrid) {
  const a = placeGrid(g, 'core', 'relayTower', at(60))!;
  const b = placeGrid(g, a.id, 'relayTower', at(120))!;
  const c = placeGrid(g, b.id, 'relayTower', at(180))!;
  expect(connectGrid(g, c.id, 'pump')).toBe(true);
  return { a, b, c };
}

describe('07 station grid', () => {
  it('solves a loop in shortest hops, cuts dead branches and reconnects without stale power', () => {
    const state = createRecoveryWorld(), g = ensureGrid(state);
    const { a, b, c } = line(g);
    expect(g.nodes.find(n => n.id === 'core')!.pos).toEqual(CORE_POS);
    expect(pump(g)).toMatchObject({ pos: PUMP_POS, powered: true, hopDistance: 4 });
    const bypass = placeGrid(g, 'core', 'relayTower', at(62, 15))!;
    expect(connectGrid(g, bypass.id, b.id)).toBe(true);
    const before = structuredClone(g);
    expect(gridHops(g.nodes, g.links).get('pump')).toBe(4);
    expect(g).toEqual(before);
    expect(removeGrid(g, a.id)).toBe(true);
    expect(pump(g).hopDistance).toBe(4);
    stepRecovery(state);
    expect(g.pumpRunning).toBe(true);
    expect(removeGrid(g, bypass.id)).toBe(true);
    expect([b, c, pump(g)].map(n => n.hopDistance)).toEqual([-1, -1, -1]);
    expect(g.pumpRunning).toBe(false);
    expect(placeGrid(g, c.id, 'subPylon', at(185))).toBeUndefined();
    const source = placeGrid(g, 'core', 'relayTower', at(60))!;
    const backup = structuredClone(state);
    expect(previewGrid(g, source.id, b.id, 'relayTower', b.pos).sort()).toEqual([b.id,c.id,'pump'].sort());
    expect(state).toEqual(backup);
    expect(connectGrid(g, source.id, b.id)).toBe(true);
    expect(connectGrid(g, b.id, source.id)).toBe(false);
    expect(pump(g).powered).toBe(true);
    expect(validateSnapshot(state)).toEqual({ valid: true });
  });

  it('checks 3D span, free sockets, coordinates and sag before spending materials', () => {
    const state = createRecoveryWorld(), g = ensureGrid(state);
    const before = structuredClone(state);
    for (const p of [at(75.001), at(75,0,1), at(2), at(NaN), at(Infinity), at(1000)]) {
      expect(canLink(g, 'core', null, 'relayTower', p)).toBe(false);
      expect(placeGrid(g, 'core', 'relayTower', p)).toBeUndefined();
    }
    expect(removeGrid(g, 'core')).toBe(false);
    expect(removeGrid(g, 'pump')).toBe(false);
    expect(connectGrid(g, 'core', 'core')).toBe(false);
    expect(state).toEqual(before);
    const pole = placeGrid(g, 'core', 'subPylon', at(75))!;
    expect(g.links[0]).toMatchObject({ lengthM: 75, sagM: 3.2 });
    placeGrid(g, pole.id, 'relayTower', at(85));
    placeGrid(g, pole.id, 'relayTower', at(95));
    expect(g.links[1].sagM).toBeCloseTo(.45);
    expect(placeGrid(g, pole.id, 'relayTower', at(105))).toBeUndefined();
    expect(g.kits).toBe(before.grid!.kits - 3);
  });

  it('previews automatic service at exactly 24 m without adding a free cable or enabling backfeed', () => {
    const state = createRecoveryWorld(), g = ensureGrid(state);
    const a = placeGrid(g, 'core', 'relayTower', at(70))!;
    const b = placeGrid(g, a.id, 'relayTower', at(140))!;
    const atRadius: Point3 = [PUMP_POS[0]-24, PUMP_POS[1], PUMP_POS[2]];
    const out: Point3 = [atRadius[0]-.01, atRadius[1], atRadius[2]];
    expect(previewGrid(g, b.id, null, 'subPylon', out)).toEqual([]);
    expect(previewGrid(g, b.id, null, 'relayTower', atRadius)).toEqual([]);
    expect(previewGrid(g, b.id, null, 'subPylon', atRadius)).toEqual(['pump']);
    const p = placeGrid(g, b.id, 'subPylon', atRadius)!;
    expect(pump(g)).toMatchObject({ powered: true, hopDistance: 4 });
    expect(g.links).toHaveLength(3);
    expect(placeGrid(g, 'pump', 'relayTower', at(250))).toBeUndefined();
    expect(removeGrid(g, p.id)).toBe(true);
    expect(pump(g).powered).toBe(false);
  });

  it('pays for every 100 mL once, conserves channel overflow, and never unlocks the old S1 mission', () => {
    const state = createRecoveryWorld(), g = ensureGrid(state);
    const { b } = line(g);
    const battery = state.battery.energyJ;
    expect(g.pumpRunning).toBe(false);
    advanceRecovery(state, 27);
    expect(g).toMatchObject({ pumpRunning: true, pumpedMl: 2700, channelMl: 2000, returnedMl: 700,
      pumpSpentJ: 5400, allocatedW: 2000, requestedW: 2000, overloaded: false });
    expect(state.battery.energyJ).toBe(battery);
    expect(state.rewards.firstIrrigation).toBe(false);
    const before = structuredClone(state);
    stepRecovery(state, { paused: true });
    expect(state).toEqual(before);
    stepRecovery(state, { powered: false });
    expect(g.pumpRunning).toBe(false);
    removeGrid(g, b.id);
    advanceRecovery(state, 25);
    expect(g.pumpedMl).toBe(2700);
    expect(g.pumpSpentJ).toBe(5400);
    expect(verifyConservation(state)).toEqual({ ok: true, errors: [] });
  });

  it('waters an actual dry crop in whole doses and reloads the same ledger', () => {
    const state = createIrrigatedTrial(), g = ensureGrid(state);
    expect(applyEcologyAction(state,'plant').ok).toBe(true);
    line(g);
    advanceRecovery(state, 10);
    expect(state.ecology!.field.moistureMl).toBe(1000);
    advanceRecovery(state, 120);
    expect(state.ecology!.field.stage).toBe('mature');
    expect(state.seedbed.waterMl).toBe(10000);
    expect(g.irrigatedMl).toBe(state.ecology!.ledger.waterUsedMl + state.ecology!.field.moistureMl);
    expect(g.pumpedMl).toBe(g.channelMl + g.irrigatedMl + g.returnedMl);
    expect(validateSnapshot(state)).toEqual({ valid: true });
    const memory = scratchStore();
    expect(new RecoveryStore(memory).save(state).ok).toBe(true);
    const back = new RecoveryStore(memory).load().snapshot;
    expect(ensureGrid(back)).toEqual(g);
    stepRecovery(back);
    stepRecovery(state);
    expect(back.grid).toEqual(g);
  });

  it('sheds the remote pump after industrial priority loads and resumes only on funded steps', () => {
    const state = createIrrigatedTrial(), g = ensureGrid(state), f = state.factory!;
    f.sourceW = 14000;
    deployTwinLines(f);
    line(g);
    stepRecovery(state);
    expect(f.allocatedW).toBe(14000);
    expect(g).toMatchObject({ requestedW: 16000, allocatedW: 14000, overloaded: true, pumpRunning: false,
      pumpedMl: 0, pumpSpentJ: 0 });
    f.sourceW = 24000;
    stepRecovery(state);
    expect(g).toMatchObject({ allocatedW: 16000, overloaded: false, pumpRunning: true, pumpedMl: 100,
      suppliedJ: 3000, industrialJ: 2800, pumpSpentJ: 200 });
    expect(validateSnapshot(state)).toEqual({ valid: true });
  });

  it('bills an existing home panel on the same feeder with battery fallback after a cut', () => {
    const state = createRecoveryWorld(), g = ensureGrid(state), h = (state.homestead = newHomestead());
    const room: StudioHouse = {
      id: 1, at: { x: 45, y: 0, z: 4, turn: 1 }, design: { ...preset(), width: 7, depth: 5 },
      items: [{ kind: 'lamp', x: -2, z: 0, turn: 0, level: 0 }],
    };
    h.studios = [room];
    breaker(room);
    const p = placeGrid(g,'core','subPylon', at(-10,5))!;
    stepRecovery(state);
    expect(meter(room)!.draw).toBe(20);
    expect(state.battery.lastDrawW).toBe(0);
    expect(g).toMatchObject({ indoorJ:2, allocatedW:20 });
    removeGrid(g, p.id);
    stepRecovery(state);
    expect(state.battery.lastDrawW).toBe(20);
    expect(room.rain!.board).toMatchObject({ spentJ:4, gridJ:2 });
    expect(verifyConservation(state)).toEqual({ ok: true, errors: [] });
  });

  it('limits the starter pool, charges actual ingots for extensions and refunds only once', () => {
    const state = createIrrigatedTrial(), g = ensureGrid(state);
    let from = 'core';
    for(let i=1; i<=8; i++) from = placeGrid(g, from, 'relayTower', at(0, i*10))!.id;
    expect(g.kits).toBe(0);
    expect(placeGrid(g, from, 'relayTower', at(0,90))).toBeUndefined();
    deployStarterLine(state.factory!);
    advanceRecovery(state, 240);
    const { fe } = collectFactoryToBag(state);
    expect(fe).toBeGreaterThan(0);
    const pole = placeGrid(g, from, 'relayTower', at(0,90))!;
    expect(gridIron(g)).toBe(fe-1);
    expect(validateSnapshot(state)).toEqual({ valid:true });
    // A return to a full inventory must not cut either the tower or its wire.
    const blocked = structuredClone(state);
    const full = ensureGrid(blocked);
    blocked.bag.slots.fill({ itemId: 'cu', qty: blocked.bag.stackMax });
    const before = structuredClone(blocked);
    expect(removeGrid(full, pole.id)).toBe(false);
    expect(blocked).toEqual(before);
    const doubled = structuredClone(state);
    doubled.bag.slots.find(slot => slot?.itemId === 'fe')!.qty++;
    expect(validateSnapshot(doubled).valid).toBe(false);
    const reloaded = new RecoveryStore(null).importJson(JSON.stringify(state)).snapshot!;
    const grid = ensureGrid(reloaded);
    expect(removeGrid(grid, pole.id)).toBe(true);
    expect(removeGrid(grid, pole.id)).toBe(false);
    expect(gridIron(grid)).toBe(fe);
    expect(grid.kits).toBe(0);
    expect(removeGrid(grid, from)).toBe(true);
    expect(grid.kits).toBe(1);
    expect(gridIron(grid)).toBe(fe);
    expect(validateSnapshot(reloaded)).toEqual({ valid:true });
  });

  it('migrates v1 lazily and rejects fabricated refunds, links, supply, IDs and pump records', () => {
    const store = new RecoveryStore(null);
    const state = store.importJson(JSON.stringify(createRecoveryWorld())).snapshot!;
    expect(state.grid).toBeUndefined();
    const g = ensureGrid(state);
    line(g);
    stepRecovery(state);
    expect(validateSnapshot(state).valid).toBe(true);
    const damage: ((grid: PowerGrid) => void)[] = [
      v => v.kits++, v => v.nodes.push(v.nodes[2]), v => v.links.push(v.links[1]),
      v => v.links[0].toId = 'missing', v => v.links[0].lengthM++, v => v.links[0].sagM = 0,
      v => v.nodes[0].pos[0] += .1, v => v.nodes[2].supplyRadiusM = 500,
      v => v.nodes[1].hopDistance = 0, v => v.nodes[1].powered = false, v => v.nodes[3].kind = 'generator',
      v => v.pumpSpentJ++, v => v.pumpedMl++, v => v.channelMl++, v => v.indoorJ++, v => v.suppliedJ++,
    ];
    for (const mutate of damage) {
      const copy = structuredClone(state);
      mutate(copy.grid!);
      expect(store.importJson(JSON.stringify(copy)).ok, mutate.toString()).toBe(false);
    }
  });
});
