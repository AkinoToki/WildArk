import factory from '../../../data/recovery/factory.json';
import { validGridTopology } from '../../power/PowerGridSim';
import { siteRegion, toWorld } from '../../world/WorldRegistry';
import { irrigateEstate } from './farmEstate';
import { ECOLOGY_CONFIG } from './ecology';
import type { StudioHouse } from './studio';
import type { RecoverySnapshot } from './types';

const { watts, waterOutMlPerTick: flow } = factory.machines.waterPump;
const { waterDoseMl: dose, moistureCapMl: capacity } = ECOLOGY_CONFIG.field;

/** Open once, after the factory and intertie have settled their priority loads.
 * Exports to industrial service already paid by house storage are not a second
 * generator. Factory-to-house transfers reserve power before other consumers. */
export function openFeeder(state: RecoverySnapshot, enabled: boolean) {
  const g = state.grid;
  if (!g) return;
  const f = state.factory;
  const industry = f?.unlocked && f.machines.length ? f : undefined;
  const exchangedW = (industry?.intertie?.feedW ?? 0) - (industry?.intertie?.boostW ?? 0);
  g.allocatedW = (industry?.allocatedW ?? 0) + exchangedW;
  g.requestedW = (industry?.requestedW ?? 0) + exchangedW;
  const industrialW = g.allocatedW;
  const supplyW = f?.sourceW ?? factory.debugSourceW;
  // A circuit either receives its complete grid share this tick or falls
  // back to the existing battery. Never pay twice or consume a partial share.
  const draw = (w: number) => {
    g.requestedW += w;
    if (g.allocatedW + w > supplyW) return false;
    g.allocatedW += w;
    return true;
  };
  const pylons = g.nodes.filter(n => n.kind === 'subPylon' && n.powered);
  return {
    feed(house: StudioHouse, w: number) {
      if (!enabled || !pylons.length) return false;
      const { x, z } = toWorld(siteRegion(house.at), house.at);
      if (!pylons.some(n => Math.hypot(n.pos[0] - x, n.pos[2] - z) <= n.supplyRadiusM)) return false;
      if (!draw(w)) return false;
      g.indoorJ += w / 10;
      return true;
    },
    finish() {
      g.pumpRunning = enabled && g.nodes.some(n => n.id === 'pump' && n.powered) && draw(watts);
      g.overloaded = g.requestedW > g.allocatedW;
      g.industrialJ += industrialW / 10;
      g.suppliedJ += g.allocatedW / 10;
      if (!g.pumpRunning) return;
      g.pumpSpentJ += watts / 10;
      g.pumpedMl += flow;
      g.channelMl += flow;
      // The open flume irrigates in the same whole doses as the watering
      // action. Overflow returns downstream; no free seedbed or first unlock.
      const field = state.ecology?.field;
      if (field && (field.stage === 'growing' || field.stage === 'bloom') &&
          field.moistureMl + dose <= capacity && g.channelMl >= dose) {
        g.channelMl -= dose;
        g.irrigatedMl += dose;
        field.moistureMl += dose;
      }
      if (state.farmEstate && g.channelMl >= capacity) {
        irrigateEstate(state.farmEstate);
        g.channelMl -= dose;
        g.irrigatedMl += dose;
      }
      if (g.channelMl > capacity) {
        g.returnedMl += g.channelMl - capacity;
        g.channelMl = capacity;
      }
    },
  };
}

export function validGrid(state: RecoverySnapshot) {
  const g = state.grid;
  if (g === undefined) return true;
  if (!validGridTopology(g) || g.revision > state.header.revision) return false;
  const { tick } = state.header;
  const fieldInput = (state.farmEstate?.irrigatedMl ?? 0) + (state.ecology?.ledger.waterUsedMl ?? 0) + (state.ecology?.field.moistureMl ?? 0);
  return [g.suppliedJ, g.industrialJ, g.indoorJ, g.pumpSpentJ, g.pumpedMl, g.channelMl, g.returnedMl, g.irrigatedMl,
      g.requestedW, g.allocatedW].every(n => Number.isSafeInteger(n) && n >= 0) &&
    g.allocatedW <= factory.debugSourceW && g.allocatedW <= g.requestedW &&
    g.allocatedW % 10 === 0 && g.requestedW % 10 === 0 &&
    g.overloaded === (g.requestedW > g.allocatedW) &&
    typeof g.pumpRunning === 'boolean' &&
    (!g.pumpRunning || (g.allocatedW >= watts && g.pumpedMl >= flow &&
      g.nodes.some(n => n.id === 'pump' && n.powered))) &&
    g.suppliedJ === g.industrialJ + g.indoorJ + g.pumpSpentJ &&
    g.suppliedJ <= tick * (factory.debugSourceW / 10) && g.suppliedJ >= g.allocatedW / 10 &&
    g.pumpedMl % flow === 0 && g.pumpedMl / flow <= tick &&
    g.pumpSpentJ === (g.pumpedMl / flow) * (watts / 10) &&
    g.pumpedMl === g.channelMl + g.returnedMl + g.irrigatedMl &&
    g.channelMl <= capacity && g.channelMl % flow === 0 && g.returnedMl % flow === 0 &&
    g.irrigatedMl % dose === 0 && g.irrigatedMl <= fieldInput;
}
