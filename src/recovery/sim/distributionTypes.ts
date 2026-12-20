import type { Supply, Cargo } from './homestead';
import type { Vec3Like } from './types';

export interface NetworkPort {
  id: string;
  name: string;
  at: Vec3Like & { clearance?: number };
  kind: 'store' | 'output' | 'mill';
  /** Field supplies, including the converted yield of finished goods. */
  stock: Partial<Cargo>;
  blocked?: string;
}
export interface Waypoint {
  x: number;
  z: number;
}
export interface RoutePlan {
  from: string;
  to: string;
  item: Supply;
  batch: number;
  reserve: number;
  target: number;
  via: Waypoint[];
  repeat: boolean;
}
export interface Shipment {
  amount: number;
  elapsed: number;
  duration: number;
  relay: boolean;
}
export interface SupplyRoute extends RoutePlan {
  id: number;
  enabled: boolean;
  delivered: number;
  flight?: Shipment;
}
export interface DistributionState {
  version: 1;
  stores: Record<string, Partial<Cargo>>;
  routes: SupplyRoute[];
  nextId: number;
  cursor: number;
}
export interface NetworkResult {
  ok: boolean;
  message: string;
}
export const storageLimit = 120;
export const routeLimit = 16;
export const batchLimit = 16;
export const waypointLimit = 3;
export const convoyLimit = 4;

/** A facility can only move once its stock and attached routes are cleared. */
export function occupiedPort(h: import('./homestead').HomesteadState, id: string) {
  const net = h.distribution;
  return !!net && (!!net.stores[id] || net.routes.some((r) => r.from === id || r.to === id));
}
