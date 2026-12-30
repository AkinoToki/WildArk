import factory from '../../data/recovery/factory.json';
import { addItemsAtomic, countInInventory, removeItemsAtomic } from '../recovery/sim/inventory';
import type { RecoverySnapshot } from '../recovery/sim/types';
import { CORE_POS, PUMP_POS } from './PowerSites';

export type Point3 = [number, number, number];
export type PowerNodeKind = 'protocolCore' | 'relayTower' | 'subPylon' | 'stationBox' | 'generator';
type Pole = 'relayTower' | 'subPylon';
export interface PowerNode {
  id: string;
  kind: PowerNodeKind;
  pos: Point3;
  maxSpanM: number;
  supplyRadiusM: number;
  maxLinks: number;
  powered: boolean;
  hopDistance: number;
}
export interface PowerLink {
  id: string;
  fromId: string;
  toId: string;
  lengthM: number;
  sagM: number;
}
export interface PowerGrid {
  nodes: PowerNode[];
  links: PowerLink[];
  kits: number;
  revision: number;
  requestedW: number;
  allocatedW: number;
  overloaded: boolean;
  suppliedJ: number;
  industrialJ: number;
  indoorJ: number;
  pumpRunning: boolean;
  pumpSpentJ: number;
  pumpedMl: number;
  channelMl: number;
  returnedMl: number;
  irrigatedMl: number;
}

export const MAX_SPAN_M = 75;
export const SUPPLY_RADIUS_M = 24;
const starterKits = 8;
const maxNodes = 256;
const sockets = { protocolCore: 8, relayTower: 4, subPylon: 3, stationBox: 1, generator: 1 };
const horizontal = (a: Point3, b: Point3) => Math.hypot(a[0]-b[0], a[2]-b[2]);
const span = (a: Point3, b: Point3) => Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]);
const source = (kind: PowerNodeKind) => kind === 'protocolCore' || kind === 'generator';

function node(id: string, kind: PowerNodeKind, pos: Point3): PowerNode {
  return {
    id, kind, pos: [...pos], maxSpanM: MAX_SPAN_M, maxLinks: sockets[kind],
    supplyRadiusM: kind === 'subPylon' ? SUPPLY_RADIUS_M : kind === 'protocolCore' ? 48 : 0,
    powered: source(kind), hopDistance: source(kind) ? 0 : -1,
  };
}

function link(from: PowerNode, to: PowerNode): PowerLink {
  const lengthM = span(from.pos, to.pos);
  return {
    id: from.id + '>' + to.id, fromId: from.id, toId: to.id,
    lengthM, sagM: Math.min(3.2, lengthM * .045),
  };
}

// Keep save data acyclic. A detached preview must never be able to spend
// ingots from, or refund them to, the real save.
const owners = new WeakMap<PowerGrid, RecoverySnapshot>();
export function ensureGrid(state: RecoverySnapshot): PowerGrid {
  const g = state.grid ??= {
    nodes: [node('core', 'protocolCore', CORE_POS), node('pump', 'stationBox', PUMP_POS)],
    links: [], kits: starterKits, revision: 0,
    requestedW: 0, allocatedW: 0, overloaded: false, suppliedJ: 0, industrialJ: 0, indoorJ: 0,
    pumpRunning: false, pumpSpentJ: 0, pumpedMl: 0, channelMl: 0, returnedMl: 0, irrigatedMl: 0,
  };
  owners.set(g, state);
  return g;
}

function owner(g: PowerGrid) {
  const state = owners.get(g);
  return state?.grid === g ? state : undefined;
}

export function gridIron(g: PowerGrid) {
  const s = owner(g);
  return s?.rewards.firstIrrigation ? countInInventory(s.bag, 'fe') : 0;
}

/** Shortest hops in an undirected cable graph. Passive receivers never feed
 * the network back through their coverage circle. No saved flag is trusted. */
export function gridHops(nodes: readonly PowerNode[], links: readonly PowerLink[]) {
  const neighbors = new Map(nodes.map(n => [n.id, [] as string[]]));
  const hops = new Map<string, number>();
  const queue: string[] = [];
  const terminals = nodes.filter(n => n.kind === 'stationBox');
  for (const n of nodes) {
    if (source(n.kind)) {
      queue.push(n.id);
      hops.set(n.id, 0);
    }
    if (n.supplyRadiusM > 0) {
      for (const target of terminals) {
        if (horizontal(n.pos, target.pos) <= n.supplyRadiusM) neighbors.get(n.id)!.push(target.id);
      }
    }
  }
  for (const l of links) {
    neighbors.get(l.fromId)!.push(l.toId);
    neighbors.get(l.toId)!.push(l.fromId);
  }
  const ends = new Set(terminals.map(n => n.id));
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    if (ends.has(id)) continue;
    for (const next of neighbors.get(id)!) {
      if (hops.has(next)) continue;
      queue.push(next);
      hops.set(next, hops.get(id)! + 1);
    }
  }
  return hops;
}

function changed(g: PowerGrid) {
  g.revision++;
  const s = owner(g);
  if (s) s.header.revision++;
  const hops = gridHops(g.nodes, g.links);
  for (const n of g.nodes) {
    n.powered = hops.has(n.id);
    n.hopDistance = hops.get(n.id) ?? -1;
  }
  // Invalidate last tick's load immediately on a cut. Only a new, paid
  // simulation step can start a motor after connection.
  if (g.pumpRunning && !hops.has('pump')) {
    g.pumpRunning = false;
    g.requestedW -= factory.machines.waterPump.watts;
    g.allocatedW -= factory.machines.waterPump.watts;
  }
}

function validPosition(p: Point3) {
  return Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) &&
    Math.abs(p[0]) <= 700 && Math.abs(p[2]) <= 600 && Math.abs(p[1]) <= 150;
}

function plan(g: PowerGrid, fromId: string, targetId: string | null, kind: Pole, pos: Point3) {
  const from = g.nodes.find(n => n.id === fromId);
  if (!from?.powered || from.kind === 'stationBox' || !Number.isSafeInteger(g.revision + 1)) return;
  let to: PowerNode | undefined;
  if (targetId === null) {
    if ((kind !== 'relayTower' && kind !== 'subPylon') || !validPosition(pos) ||
        g.nodes.length >= maxNodes || (!g.kits && !gridIron(g)) ||
        g.nodes.some(n => horizontal(n.pos, pos) < 3)) return;
    to = node((g.kits ? 'kit-' : 'fe-') + (g.revision + 1), kind, pos);
  } else {
    to = g.nodes.find(n => n.id === targetId);
    if (!to || from === to) return;
  }
  if (span(from.pos, to.pos) > Math.min(from.maxSpanM, to.maxSpanM)) return;
  let a = 0, b = 0;
  for (const l of g.links) {
    const here = l.fromId === from.id || l.toId === from.id;
    const there = l.fromId === to.id || l.toId === to.id;
    if (here && there) return;
    if (here) a++;
    if (there) b++;
  }
  if (a >= from.maxLinks || b >= to.maxLinks) return;
  return { to, cable: link(from, to) };
}

export function canLink(g: PowerGrid, fromId: string, targetId: string | null, kind: Pole, pos: Point3) {
  return !!plan(g, fromId, targetId, kind, pos);
}

export function previewGrid(g: PowerGrid, fromId: string, targetId: string | null, kind: Pole, pos: Point3): string[] {
  const proposal = plan(g, fromId, targetId, kind, pos);
  if (!proposal || (targetId === null && kind !== 'subPylon')) return [];
  const nodes = targetId === null ? [...g.nodes, proposal.to] : g.nodes;
  const hops = gridHops(nodes, [...g.links, proposal.cable]);
  return g.nodes.filter(n => !n.powered && hops.has(n.id)).map(n => n.id);
}

export function connectGrid(g: PowerGrid, fromId: string, toId: string): boolean {
  if (typeof toId !== 'string') return false;
  const proposal = plan(g, fromId, toId, 'relayTower', CORE_POS);
  if (!proposal) return false;
  g.links.push(proposal.cable);
  changed(g);
  return true;
}

export function placeGrid(g: PowerGrid, fromId: string, kind: Pole, pos: Point3): PowerNode | undefined {
  const proposal = plan(g, fromId, null, kind, pos);
  if (!proposal) return;
  if (g.kits) g.kits--;
  else {
    const state = owner(g);
    if (!state || !removeItemsAtomic(state.bag, { fe: 1 })) return;
  }
  g.nodes.push(proposal.to);
  g.links.push(proposal.cable);
  changed(g);
  return proposal.to;
}

export function removeGrid(g: PowerGrid, id: string): boolean {
  const n = g.nodes.find(n => n.id === id);
  if (!n || (n.kind !== 'relayTower' && n.kind !== 'subPylon') || !Number.isSafeInteger(g.revision + 1)) return false;
  if (id.startsWith('kit-')) {
    if (g.kits >= starterKits) return false;
    g.kits++;
  } else {
    const state = owner(g);
    if (!id.startsWith('fe-') || !state || !addItemsAtomic(state.bag, { fe: 1 })) return false;
  }
  g.links = g.links.filter(l => l.fromId !== id && l.toId !== id);
  g.nodes.splice(g.nodes.indexOf(n), 1);
  changed(g);
  return true;
}

export function installedGridIron(g: PowerGrid) {
  return g.nodes.filter(n => n.id.startsWith('fe-')).length;
}

/** Validate the durable graph before a save can be used for refunds or dispatch. */
export function validGridTopology(g: PowerGrid) {
  if (!g || !Array.isArray(g.nodes) || g.nodes.length < 2 || g.nodes.length > maxNodes ||
      !Array.isArray(g.links) || g.links.length > g.nodes.length * 2 ||
      !Number.isSafeInteger(g.revision) || g.revision < g.links.length ||
      !Number.isSafeInteger(g.kits) || g.kits < 0) return false;
  const byId = new Map<string, PowerNode>();
  const serials = new Set<number>();
  let kits = g.kits;
  for (const n of g.nodes) {
    if (!n || typeof n.id !== 'string' || n.id.length > 20 || byId.has(n.id) || !validPosition(n.pos)) return false;
    if (n.id === 'core' || n.id === 'pump') {
      const pos = n.id === 'core' ? CORE_POS : PUMP_POS;
      if (n.kind !== (n.id === 'core' ? 'protocolCore' : 'stationBox') ||
          !pos.every((v, i) => v === n.pos[i])) return false;
    } else {
      if ((n.kind !== 'relayTower' && n.kind !== 'subPylon') || !/^(kit|fe)-[1-9]\d*$/.test(n.id)) return false;
      const serial = Number(n.id.split('-')[1]);
      if (!Number.isSafeInteger(serial) || serial > g.revision || serials.has(serial)) return false;
      serials.add(serial);
      if (n.id.startsWith('kit-')) kits++;
    }
    const spec = node(n.id, n.kind, n.pos);
    if (n.maxSpanM !== spec.maxSpanM || n.maxLinks !== spec.maxLinks ||
        n.supplyRadiusM !== spec.supplyRadiusM) return false;
    for (const other of byId.values()) if (horizontal(other.pos, n.pos) < 3) return false;
    byId.set(n.id, n);
  }
  if (!byId.has('core') || !byId.has('pump') || kits !== starterKits) return false;
  const seen = new Set<string>();
  const degree = new Map<string, number>();
  for (const l of g.links) {
    if (!l) return false;
    const a = byId.get(l.fromId), b = byId.get(l.toId);
    if (!a || !b || a === b || a.kind === 'stationBox') return false;
    const spec = link(a, b);
    // Math.hypot may differ by a few ULPs across browser engines.
    if (l.id !== spec.id || !Number.isFinite(l.lengthM) || !Number.isFinite(l.sagM) ||
        Math.abs(l.lengthM - spec.lengthM) > 1e-9 || Math.abs(l.sagM - spec.sagM) > 1e-9 ||
        l.lengthM > MAX_SPAN_M || seen.has(l.id) || seen.has(b.id + '>' + a.id)) return false;
    seen.add(l.id);
    for (const n of [a, b]) {
      const count = 1 + (degree.get(n.id) ?? 0);
      if (count > n.maxLinks) return false;
      degree.set(n.id, count);
    }
  }
  const hops = gridHops(g.nodes, g.links);
  return g.nodes.every(n => n.powered === hops.has(n.id) && n.hopDistance === (hops.get(n.id) ?? -1));
}
