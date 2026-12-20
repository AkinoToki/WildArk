import config from '../../../data/recovery/factory.json';
import type { FactoryState, MachineKind, PlacedMachine } from './factory';

const nextKind: Partial<Record<MachineKind, MachineKind>> = {
  drill: 'mill', mill: 'wash', wash: 'furnace', furnace: 'outBin',
};
const directions = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const cell = (m: PlacedMachine) => m.gz * config.gridWidth + m.gx;
export const coordinates = (m: { gx: number; gz: number }) => `X${m.gx + 1} Z${m.gz + 1}`;

export function isCellInBounds(gx: number, gz: number): boolean {
  return Number.isInteger(gx) && gx >= 0 && gx < config.gridWidth &&
    Number.isInteger(gz) && gz >= 0 && gz < config.gridHeight;
}

export interface LineGroup {
  id: string;
  name: string;
  members: PlacedMachine[];
  paused: boolean;
}

/**
 * Connected components are for display and controls only. Deliveries always use
 * directed edges to a specific receiving machine, never a component-wide pool.
 * No cached route survives an edit, rotation or save/load.
 */
export function traceFactory(factory: FactoryState) {
  const grid = new Map(factory.machines.map(m => [cell(m), m]));
  const at = (x: number, z: number) =>
    isCellInBounds(x, z) ? grid.get(z * config.gridWidth + x) : undefined;
  const neighbors = new Map(factory.machines.map(m => [m, new Set<PlacedMachine>()]));
  function link(a: PlacedMachine, b: PlacedMachine) {
    neighbors.get(a)!.add(b);
    neighbors.get(b)!.add(a);
  }

  const outputs = new Map<PlacedMachine, PlacedMachine>();
  const routes = new Map<PlacedMachine, PlacedMachine[]>();
  const gaps = new Map<PlacedMachine, string>();
  for (const source of factory.machines) {
    const target = nextKind[source.kind];
    if (!target) continue;

    const belts = new Set<PlacedMachine>();
    let cursor = source;
    while (true) {
      const [dx, dz] = directions[cursor.rot / 90];
      const next = at(cursor.gx + dx, cursor.gz + dz);
      if (next?.kind === target) {
        link(source, next);
        for (const belt of belts) link(source, belt);
        const blocked = [...belts, next].find(m => !m.enabled);
        if (blocked) {
          gaps.set(source, `${coordinates(blocked)} · ${config.machines[blocked.kind].name}已停机`);
        } else if (source.enabled) {
          outputs.set(source, next);
          routes.set(source, [...belts]);
        }
        break;
      }
      if (!next || next.kind !== 'belt' || belts.has(next)) {
        const reason = next && belts.has(next) ? '传送带成环' : '出口未接通';
        gaps.set(source, `${coordinates(cursor)} · ${reason}，沿箭头接到${config.machines[target].name}`);
        break;
      }
      belts.add(next);
      cursor = next;
    }
  }

  // Short service connections must be straight, clear and exclusive. Match
  // nearest pairs first, breaking ties by cell, independent of build order.
  // Disabled equipment keeps its port so neighbors cannot steal its connection.
  function pair(from: MachineKind, to: MachineKind) {
    const choices: { a: PlacedMachine; b: PlacedMachine; distance: number }[] = [];
    for (const a of factory.machines) {
      if (a.kind !== from) continue;
      for (const [dx, dz] of directions) {
        for (let distance = 1; distance <= config.serviceReach; distance++) {
          const b = at(a.gx + dx * distance, a.gz + dz * distance);
          if (!b) continue;
          if (b.kind === to) choices.push({ a, b, distance });
          break;
        }
      }
    }
    choices.sort((x, y) => x.distance - y.distance || cell(x.a) - cell(y.a) || cell(x.b) - cell(y.b));
    const peers = new Map<PlacedMachine, PlacedMachine>();
    for (const { a, b } of choices) {
      if (peers.has(a) || peers.has(b)) continue;
      peers.set(a, b);
      peers.set(b, a);
      link(a, b);
    }
    return peers;
  }

  const water = pair('wash', 'waterPump');
  const tails = pair('wash', 'tailBin');
  const presses = pair('tailBin', 'brickPress');
  // Brick presses ship to the finished goods bin reached by their own
  // washer's connected furnace, never the first available bin on the plot.
  for (const press of factory.machines) {
    if (press.kind !== 'brickPress') continue;
    const bin = presses.get(press);
    const wash = bin && tails.get(bin);
    const furnace = wash && outputs.get(wash);
    const out = furnace && outputs.get(furnace);
    if (!bin?.enabled) gaps.set(press, `${coordinates(press)} · 请直线相隔 1–2 格接入尾料箱`);
    else if (!out) gaps.set(press, `${coordinates(press)} · 请接通本线洗矿机、电炉和成品仓`);
    else outputs.set(press, out);
  }

  const groups: LineGroup[] = [];
  const visited = new Set<PlacedMachine>();
  const paused = new Set<PlacedMachine>();
  for (const m of factory.machines) {
    if (visited.has(m)) continue;
    const members: PlacedMachine[] = [m];
    visited.add(m);
    for (const member of members) {
      for (const neighbor of neighbors.get(member)!) {
        if (visited.has(neighbor)) continue;
        visited.add(neighbor);
        members.push(neighbor);
      }
    }
    const anchor = members.find(s => s.kind === 'wash') ??
      members.find(s => nextKind[s.kind]) ??
      members.find(s => s.kind === 'outBin' || s.kind === 'brickPress');
    if (!anchor) continue;
    const isPaused = members.some(s => s.linePaused);
    if (isPaused) for (const s of members) paused.add(s);
    const north = anchor.id === 'loan:wash' && anchor.gx === 5 && [2, 5].includes(anchor.gz);
    const south = anchor.id === 'loan2:wash' && anchor.gx === 5 && [8, 10].includes(anchor.gz);
    const name = north ? '北线' : south ? '南线'
      : `${anchor.kind === 'wash' ? '洗矿线' : config.machines[anchor.kind].name} · ${coordinates(anchor)}`;
    groups.push({ id: anchor.id, name, members, paused: isPaused });
  }
  return { outputs, routes, gaps, water, tails, presses, groups, paused };
}

export type FactoryNetwork = ReturnType<typeof traceFactory>;
