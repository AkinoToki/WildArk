import { Group, Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { verifyConservation } from '../src/recovery/sim/engine';
import { WORLD_CONFIG } from '../src/recovery/sim/types';
import type { StorageBackend } from '../src/recovery/storage/store';
import { RecoveryController } from '../src/recovery/world/RecoveryController';

function memBackend(): StorageBackend {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
  };
}

async function createControllerHarness(backend = memBackend()) {
  let ctrl!: RecoveryController;
  const logs: string[] = [];
  const physics = new PhysicsWorld(new Scene(), {
    onReactionLog: () => {},
    onFloatingNumber: () => {},
    onSound: () => {},
    onSpRefill: () => {},
    onBrittleFracture: (sb, stim, pos) => ctrl?.bridge.onBrittleFracture(sb, stim, pos),
  });
  await physics.init();
  physics.addStaticBox(new Vector3(52.8, -0.5, 0), new Vector3(30, 0.5, 30), new Group(), '地基');
  ctrl = new RecoveryController(
    physics,
    {
      onLog: (msg) => logs.push(msg),
    },
    backend
  );
  ctrl.mount(false);
  return { physics, ctrl, logs, backend };
}

describe('R03 / A08: full end-to-end 3D Rapier fracture -> bench -> battery -> pump -> seedbed flow & time rules', () => {
  it('completes full loop via real physics fracture, F pickups, bench queueing, pump install, and scaledDt stepping, and survives reload', async () => {
    const backend = memBackend();
    const { physics, ctrl } = await createControllerHarness(backend);
    try {
      // 1. Fracture all 3 ore bodies using real Cryo + Kinetic physics stimuli
      for (const vein of ctrl.state.veins) {
        const body = ctrl.bridge.getOreBody(vein.veinId)!;
        physics.applyStimulusToBody(
          body,
          { phase: 'cryo', tier: 't0', thermalDelta: -35, kineticImpulse: 5, baseDamage: 16 },
          new Vector3(0, 0, -1)
        );
        physics.applyStimulusToBody(
          body,
          { phase: 'kinetic', tier: 't0', thermalDelta: 0, kineticImpulse: 15, baseDamage: 18 },
          new Vector3(0, 0, -1)
        );
      }
      ctrl.update(0.016, 0.016, true);
      expect(ctrl.state.pendingDrops).toHaveLength(3);

      // 2. Walk up to each pending drop and pick it up with contextual F
      for (const drop of [...ctrl.state.pendingDrops]) {
        const cand = ctrl.findInteractable(drop.position, true);
        expect(cand?.kind).toBe('drop');
        expect(ctrl.performInteract(cand)).toBe(true);
      }
      expect(ctrl.state.pendingDrops).toHaveLength(0);

      // 3. Queue missing pump parts at bench, pause frames must NOT advance ticks (A08)
      expect(ctrl.uiQueueMissing()).toBe(14);
      ctrl.update(5.0, 5.0, false); // paused/title/codex
      expect(ctrl.state.header.tick).toBe(0);

      // 4. Slow-motion frames (0.2x scaledDt) accumulate fractional time accurately
      for (let i = 0; i < 10; i++) {
        ctrl.update(0.05 * 0.2, 0.05, true); // 10 * 10ms = 100ms -> exactly 1 tick!
      }
      expect(ctrl.state.header.tick).toBe(1);
      expect(ctrl.state.bench.activeJob?.ticksDone).toBe(1);

      // 5. Run remaining 319 crafting ticks (31.9s of active gameplay)
      for (let i = 0; i < 319; i++) {
        ctrl.update(0.1, 0.1, true);
      }
      expect(ctrl.state.header.tick).toBe(320);
      expect(ctrl.state.bench.output.kit).toBe(2);

      // 6. Collect finished pump kits, walk to pump, install via F, open valve via F, power on via F
      ctrl.uiCollectOutput();
      const pumpPos = WORLD_CONFIG.yard.pump;
      expect(ctrl.performInteract(ctrl.findInteractable(pumpPos, true))).toBe(true); // install 2 kits
      expect(ctrl.state.pump.installedKits).toBe(2);
      expect(ctrl.performInteract(ctrl.findInteractable(pumpPos, true))).toBe(true); // open valve
      expect(ctrl.state.pump.valveOpen).toBe(true);
      expect(ctrl.performInteract(ctrl.findInteractable(pumpPos, true))).toBe(true); // power on
      expect(ctrl.state.pump.powerOn).toBe(true);

      // 7. Run 99 pump ticks -> 9.9 L, NOT yet complete
      for (let i = 0; i < 99; i++) {
        ctrl.update(0.1, 0.1, true);
      }
      expect(ctrl.state.seedbed.waterMl).toBe(9900);
      expect(ctrl.state.rewards.firstIrrigation).toBe(false);

      // 8. Tick 420 -> 10.0 L, complete, 16,000 J remaining, persisted to storage
      ctrl.update(0.1, 0.1, true);
      expect(ctrl.state.header.tick).toBe(420);
      expect(ctrl.state.seedbed.waterMl).toBe(10000);
      expect(ctrl.state.battery.energyJ).toBe(16000);
      expect(ctrl.state.rewards.firstIrrigation).toBe(true);
      expect(ctrl.routeGuidance().done).toBe(true);
      expect(verifyConservation(ctrl.state)).toEqual({ ok: true, errors: [] });

      // 9. Fresh controller loading from the same backend stays completed & does not respawn ore
      const reloadPhysics = new PhysicsWorld(new Scene(), {
        onReactionLog: () => {},
        onFloatingNumber: () => {},
        onSound: () => {},
        onSpRefill: () => {},
      });
      await reloadPhysics.init();
      try {
        reloadPhysics.addStaticBox(new Vector3(52.8, -0.5, 0), new Vector3(30, 0.5, 30), new Group(), '地基');
        const reloaded = new RecoveryController(reloadPhysics, {}, backend);
        reloaded.mount(false);
        expect(reloaded.state.rewards.firstIrrigation).toBe(true);
        expect(reloaded.state.seedbed.waterMl).toBe(10000);
        expect(reloaded.state.battery.energyJ).toBe(16000);
        expect(reloaded.bridge.getOreBody(reloaded.state.veins[0].veinId)).toBeUndefined();
      } finally {
        reloadPhysics.world.free();
      }
    } finally {
      physics.world.free();
    }
  });

  it('caps catch-up ticks on huge frame dt so returning from background never bursts production', async () => {
    const { physics, ctrl } = await createControllerHarness();
    try {
      // Simulate huge 60-second dt spike after background tab
      const steps = ctrl.update(60.0, 60.0, true);
      expect(steps.length).toBeLessThanOrEqual(5);
      expect(ctrl.state.header.tick).toBeLessThanOrEqual(5);
    } finally {
      physics.world.free();
    }
  });
});
