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
  /** Only coordinated orders throttle a congested receiving crate. */
  backpressure?: string;
  fullOutput?: string;
  /** Transient factory readings, never written to the save. */
  binFull?: true;
  starved?: true;
}
export interface Waypoint {
  x: number;
  z: number;
}
// An automatic order owns a single aircraft at a time. "from" is the
// actual take-off point of the last shipment, never an abstract virtual bin.
export const supplierLimit = 8;
export interface AutoSupply {
  sources: string[];
  strategy: 'near' | 'stock' | 'flow';
  urgent: boolean;
  low: number;
}
export interface RoutePlan {
  auto?: AutoSupply;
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
  /** The low mark was crossed, but the high mark hasn't yet been covered. */
  filling?: true;
  /** First tick without local or incoming stock on a coordinated order. */
  emptySince?: number;
}
export interface DistributionState {
  version: 1;
  stores: Record<string, Partial<Cargo>>;
  routes: SupplyRoute[];
  nextId: number;
  cursor: number;
  expressRun?: number;
  /** Last dispatched route in each queue. Older saves fall back to cursor. */
  lastExpress?: number;
  lastRegular?: number;
  /** A ready order that lent one take-off slot to a higher-need peer. */
  nextRegular?: number;
  nextExpress?: number;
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
  return !!net && (!!net.stores[id] || net.routes.some((r) => r.from === id || r.to === id || r.auto?.sources.includes(id)));
}
