import { inRegion } from '../../world/WorldFrame';
import { buildDeepMine } from './DeepMine';
import * as THREE from 'three';
import type { StimulusPayload } from '../../arts/types';
import type { PhysicsWorld, SandboxBody } from '../../physics/PhysicsWorld';
import type { ShoreChannel } from './ShoreChannel';
import { advanceEpochForReset, observeFracture } from '../sim/engine';
import {
  WORLD_CONFIG,
  type FractureReceipt,
  type ItemId,
  type PendingDrop,
  type RecoverySnapshot,
  type VeinState,
} from '../sim/types';
import {
  buildDropPileMesh,
  buildOreNodeMesh,
  buildShortMineCave,
  type CaveBuildResult,
  type OreVisualHandle,
} from './MineCave';

interface RegisteredOreRef {
  veinId: string;
  epoch: number;
  itemId: ItemId;
  units: number;
  visual: OreVisualHandle;
}

/**
 * Bridges real Rapier/Chemistry brittle fracture events to the pure recovery ledger.
 * Uses a runtime WeakMap<SandboxBody, RegisteredOreRef> (never serialized) and a
 * staged receipt queue drained after physics.step().
 */
export class FractureBridge {
  private readonly bodyToVein = new WeakMap<SandboxBody, RegisteredOreRef>();
  private readonly activeOreBodies = new Map<string, { body: SandboxBody; visual: OreVisualHandle }>();
  private readonly dropMeshes = new Map<string, THREE.Group>();
  private readonly dropRoot = new THREE.Group();
  private readonly pendingReceipts: FractureReceipt[] = [];
  deep?:ReturnType<typeof buildDeepMine>;
  private cave?: CaveBuildResult;
  private quarry?: CaveBuildResult;
  private mountedWorld?: PhysicsWorld['world'];
  private receiptSeq = 1;

  constructor(private readonly physics: PhysicsWorld, private readonly channel?: ShoreChannel) {
    this.dropRoot.name = 'recovery_pending_drops';
    this.physics.scene.add(this.dropRoot);
    this.physics.frame?.bind('outpost07',this.dropRoot);
  }

  /**
   * Called directly from PhysicsWorld.applyStimulusToBody when BRITTLE_BROKEN triggers.
   * Ignores unregistered bodies (e.g. Z-01 riftWall) and silent removals.
   */
  public onBrittleFracture = (
    body: SandboxBody,
    stimulus: StimulusPayload,
    position: THREE.Vector3
  ): void => {
    this.channel?.record(body);
    const ref = this.bodyToVein.get(body);
    if (!ref) return;
    if (!body.fractured || body.removedSilently) return;

    const reason: FractureReceipt['reason'] = stimulus.isExplosion
      ? 'explosion'
      : stimulus.isPhysicalImpact
      ? 'impact'
      : body.state.temperature <= -30
      ? 'cryo_kinetic'
      : 'brittle';

    this.pendingReceipts.push({
      receiptId: `fx:${ref.veinId}:e${ref.epoch}:s${this.receiptSeq++}`,
      veinId: ref.veinId,
      epoch: ref.epoch,
      fractured: true,
      silent: false,
      units: ref.units,
      position: { x: position.x, y: position.y - 0.92, z: position.z },
      reason,
    });
  };

  /**
   * Mounts the Short Mine Cave and all unmined ore bodies for the current physics world.
   * Call after SandboxArena.rebuild() so stale handles are discarded and epochs match.
   */
  public mount(state: RecoverySnapshot, isReset = false): void {
    if (isReset) {
      advanceEpochForReset(state);
    }
    // Import and trial switches replace the ledger in the current arena.
    // Keep the bridge, rock and explosive in place, but rebuild every vein
    // and pile because two snapshots can reuse IDs at different positions.
    this.clearLedgerObjects();
    // Returning from a trial or importing a save can rebuild the physics
    // world without advancing the formal mine epoch. The old colliders
    // then belong to a freed Rapier world, even though this isn't a reset.
    if (isReset || this.mountedWorld !== this.physics.world) {
      this.mountedWorld = this.physics.world;
      this.quarry?.dispose();
      this.quarry=undefined;
      this.cave?.dispose();
      this.cave = undefined;
      this.deep?.dispose();
      this.deep=undefined;
    }
    // Only 07 owns ore, drops and receipts. The 04 ramp is a separate
    // entrance shell, with no duplicate resources or simulation ticks.
    this.cave ??= buildShortMineCave(this.physics, this.physics.frame ? 'service' : 'linked');
    inRegion(this.physics,'quarry04',()=>{
      if (this.physics.frame) this.quarry ??= buildShortMineCave(this.physics,'quarry');
      const deep = this.deep ??= buildDeepMine(this.physics,(this.quarry ?? this.cave!).waterTime);
      // restore() replaces the sled. It must inherit the 04 owner too.
      deep.scale.restore(state);
      deep.annex.circuit.restore(state);
      deep.annex.show(state);
    });

    // Remap any legacy surface cave_* anchors from earlier S1 saves onto the underground grotto floor
    const legacyAnchorMap: Record<string, string> = {
      cave_w1: 'grotto_w1',
      cave_w2: 'grotto_w2',
      cave_n1: 'grotto_n1',
      cave_e1: 'grotto_e1',
      cave_e2: 'grotto_e2',
      cave_s1: 'grotto_c1',
    };
    const anchorsById = new Map(WORLD_CONFIG.anchors.map((a) => [a.id, a]));
    for (const vein of state.veins) {
      const mappedId = legacyAnchorMap[vein.anchorId];
      if (mappedId && anchorsById.has(mappedId)) {
        const a = anchorsById.get(mappedId)!;
        vein.anchorId = mappedId;
        vein.position = { x: a.x, y: a.y, z: a.z };
      }
      if (vein.remainingUnits <= 0) continue;
      this.spawnOreBody(vein);
    }

    this.syncDropMeshes(state);
    this.physics.world.updateSceneQueries();
  }

  private retireOre(veinId: string): void {
    const entry = this.activeOreBodies.get(veinId);
    if (!entry) return;
    this.bodyToVein.delete(entry.body);
    if (this.physics.owns(entry.body)) this.physics.retireBody(entry.body);
    this.activeOreBodies.delete(veinId);
  }

  private clearLedgerObjects(): void {
    this.pendingReceipts.length = 0;
    for (const id of this.activeOreBodies.keys()) this.retireOre(id);
    this.dropRoot.clear();
    this.dropMeshes.clear();
  }

  private spawnOreBody(vein: VeinState): void {
    const visual = buildOreNodeMesh(vein);
    const body = this.physics.addStaticBox(
      new THREE.Vector3(vein.position.x, vein.position.y, vein.position.z),
      new THREE.Vector3(0.95, 0.95, 0.95),
      visual.group,
      vein.label,
      ['BrittleRock']
    );
    this.bodyToVein.set(body, {
      veinId: vein.veinId,
      epoch: vein.epoch,
      itemId: vein.itemId,
      units: vein.remainingUnits,
      visual,
    });
    this.activeOreBodies.set(vein.veinId, { body, visual });
  }

  /**
   * Drains staged physical fracture receipts after physics.step(), commits them to
   * the pure ledger, and updates drop visuals.
   */
  public flushFractures(state: RecoverySnapshot): PendingDrop[] {
    if (this.pendingReceipts.length === 0) return [];
    const batch = this.pendingReceipts.splice(0, this.pendingReceipts.length);
    const created: PendingDrop[] = [];

    for (const receipt of batch) {
      const drop = observeFracture(state, receipt);
      if (drop) {
        created.push(drop);
        this.retireOre(receipt.veinId);
      }
    }

    if (created.length > 0) {
      this.syncDropMeshes(state);
    }
    return created;
  }

  public syncDropMeshes(state: RecoverySnapshot): void {
    const liveIds = new Set<string>();
    for (const drop of state.pendingDrops) {
      if (drop.inRecoveryBox || drop.qty <= 0) continue;
      liveIds.add(drop.dropId);
      let mesh = this.dropMeshes.get(drop.dropId);
      if (!mesh) {
        mesh = buildDropPileMesh(drop.itemId, drop.qty);
        mesh.position.set(drop.position.x, drop.position.y, drop.position.z);
        this.dropRoot.add(mesh);
        this.dropMeshes.set(drop.dropId, mesh);
      }
    }

    for (const [id, mesh] of this.dropMeshes) {
      if (!liveIds.has(id)) {
        this.dropRoot.remove(mesh);
        this.dropMeshes.delete(id);
      }
    }
  }

  public updateVisuals(time: number): void {
    for (const [veinId, entry] of this.activeOreBodies) {
      if (entry.body.state.destroyed) {
        this.retireOre(veinId);
        continue;
      }
      entry.visual.frostCracks.visible = entry.body.state.temperature <= -30;
    }

    const pulse = 1 + 0.08 * Math.sin(time * 4.2);
    for (const mesh of this.dropMeshes.values()) {
      const ring = mesh.getObjectByName('drop_ring');
      if (ring) ring.scale.setScalar(pulse);
    }
  }

  public getOreBody(veinId: string): SandboxBody | undefined {
    return this.activeOreBodies.get(veinId)?.body;
  }

  /** Downward views from the sky and every approach to the ramp retain
   * the interior. The west and east aprons hide it from low distant views. */
  public focusMine(view: THREE.Vector3, seconds = 0): void {
    if (!this.cave) return;
    // Use the scene clock once per frame, including in panoramas. Both
    // reaches and every reflection pass must see the same wave phase.
    this.cave.waterTime.value = seconds;
    if (this.quarry) this.quarry.waterTime.value = seconds;
    this.deep?.focus(view);
    const { x, z } = WORLD_CONFIG.yard.cavePortal;
    const range = 32 + Math.max(0,view.y)*2.5;
    const visible = Math.abs(view.x-x) <= range && Math.abs(view.z-z+13) <= range + 9;
    this.cave.shaft.visible = visible;
    if (this.quarry) this.quarry.shaft.visible = visible;
  }

  public getCaveObjects(): CaveBuildResult | undefined {
    return this.cave;
  }

  public nearestDrop(
    state: RecoverySnapshot,
    feet: { x: number; y: number; z: number },
    maxDist = 2.65
  ): PendingDrop | null {
    let best: PendingDrop | null = null;
    let bestDist = maxDist;
    for (const drop of state.pendingDrops) {
      if (drop.inRecoveryBox || drop.qty <= 0) continue;
      const d = Math.hypot(feet.x - drop.position.x, feet.z - drop.position.z);
      if (d <= bestDist && Math.abs(feet.y - drop.position.y) <= 2.2) {
        bestDist = d;
        best = drop;
      }
    }
    return best;
  }

  public dispose(): void {
    this.clearLedgerObjects();
    this.quarry?.dispose();
    this.quarry=undefined;
    this.cave?.dispose();
    this.cave = undefined;
    this.deep?.dispose();
    this.deep=undefined;
    this.physics.scene.remove(this.dropRoot);
  }
}
