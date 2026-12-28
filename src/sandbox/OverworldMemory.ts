import type { EnergyCircuit } from '../arts/EnergyCircuit';
import type { Letters } from '../east/Letters';
import type { WhaleTrail } from '../east/WhaleTrail';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { OverworldState } from '../recovery/sim/overworld';
import type { RecoveryController } from '../recovery/world/RecoveryController';
import type { FerryBridge } from './FerryBridge';
import type { HighlandTrials } from './HighlandTrials';
import type { LakeTrial } from './LakeTrial';
import type { SandboxArena } from './SandboxArena';

interface Field {
  trial: LakeTrial;
  highlands: HighlandTrials;
  journal: Letters;
  trail: WhaleTrail;
  arena: Pick<SandboxArena,'updateBeacons'|'hideCollectedCore'>;
  energy: EnergyCircuit;
  physics: PhysicsWorld;
  bridge: FerryBridge;
}

/** Reconstruct the results of completed actions against freshly mounted bodies.
 * Never replay attacks, quest rewards, archive writes, pickups or input events. */
export class OverworldMemory {
  constructor(private readonly field: Field) {}

  restore(saved?: OverworldState) {
    if (!saved) return;
    const {trial,highlands,journal,trail,arena,energy,physics,bridge} = this.field;
    saved.relays.forEach((solution,i) => {
      trial.solutions[i] = solution;
      trial.levels[i] = solution ? 1 : 0;
    });
    trial.count = saved.relays.filter(Boolean).length;
    trial.online = saved.beacons.includes('lake');
    trial.restored = trial.online ? 1 : 0;
    highlands.restore(saved,physics);
    arena.updateBeacons(highlands.rift,highlands.lake,highlands.tower);
    if (saved.core) {
      energy.restoreCore(saved.core === 'amplified');
      // A regular core collected before beacon three upgrades in the world.
      if (saved.core === 'amplified' || highlands.count !== 3) arena.hideCollectedCore();
    }
    bridge.update(physics,trial.restored);
    physics.world.updateSceneQueries();

    for (let i=0; i<4; i++) {
      if (saved.pages & (1<<i)) {
        journal.found.add(i);
        journal.archive.add(i);
      }
    }
    journal.bloomed = saved.bloomed;
    trail.count = 0;
    for (let i=0; i<trail.lit.length; i++) {
      const lit = !!(saved.whale & (1<<i));
      trail.lit[i] = lit;
      trail.charge[i] = lit ? 1 : 0;
      if (lit) trail.count++;
    }
    trail.unlocked ||= trail.complete;
  }

  sync(recovery: Pick<RecoveryController,'inTrial'|'state'|'saveNow'>) {
    if (recovery.inTrial) return;
    const {trial,highlands,journal,trail} = this.field;
    const {world} = highlands;
    const {state} = recovery;
    const old = state.overworld;
    // All milestones latch until the scene is rebuilt. No allocation, storage
    // access or revision bump on normal frames or for partial physical charges.
    if (!old && !trial.count && !highlands.count && !world.destroyedByGameplay.size &&
        !world.rotorStopped && !world.skyReward && !journal.found.size && !journal.bloomed && !trail.count) return;
    const guards = Number(world.destroyedByGameplay.has('rift.guard.0')) |
      (Number(world.destroyedByGameplay.has('rift.guard.1')) << 1);
    let pages = 0, whale = 0;
    for (let i=0; i<4; i++) if (journal.found.has(i)) pages |= 1 << i;
    for (let i=0; i<trail.lit.length; i++) if (trail.lit[i]) whale |= 1 << i;
    if (old && old.beacons.length === highlands.count &&
        old.wall === highlands.wallBroken && old.guards === guards && old.braked === world.rotorStopped &&
        old.core === world.skyReward && old.pages === pages && old.bloomed === journal.bloomed &&
        old.whale === whale && old.relays[0] === trial.solutions[0] &&
        old.relays[1] === trial.solutions[1] && old.relays[2] === trial.solutions[2]) return;
    state.overworld = {
      relays: [...trial.solutions], beacons:[...world.beacons],
      wall:highlands.wallBroken, guards, braked:world.rotorStopped, core:world.skyReward,
      pages, bloomed:journal.bloomed, whale,
    };
    state.header.revision++;
    recovery.saveNow();
  }
}
