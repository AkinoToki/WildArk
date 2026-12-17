import { describe, expect, it } from 'vitest';
import { Group, Scene, Vector3 } from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { readCodex } from '../src/ui/DiscoveryCodex';

describe('PRTS discovery codex', () => {
  it('keeps the twelve selected experiments separate from other achievements', () => {
    const log = new Set(['lake_beacon','highland_restored','sky_core']);
    const {rows,count} = readCodex(log);
    expect(rows).toHaveLength(12);
    expect(new Set(rows.map(row => row.id)).size).toBe(12);
    expect(count).toBe(0);
    expect(rows.every(row => !row.done && row.text.length > 0)).toBe(true);
    expect(log.size).toBe(3);
  });

  it('only reveals observations for recorded reactions, including Astra overload', () => {
    const log = new Set<string>();
    const clues = readCodex(log);
    for (const id of ['astra_overload','steam_lift','astra_overload','repulsion_reflect_bullet']) log.add(id);
    const partial = readCodex(log);
    expect(partial.count).toBe(3);
    for (const [index,row] of partial.rows.entries()) {
      expect(row.done).toBe(log.has(row.id));
      expect(row.text !== clues.rows[index].text).toBe(row.done);
    }
    for (const row of partial.rows) log.add(row.id);
    expect(readCodex(log).count).toBe(12);
    log.clear();
    expect(readCodex(log)).toEqual(clues);
  });

  it('waits for both ends of a real tether before marking the experiment complete', async () => {
    const log = new Set<string>();
    const world = new PhysicsWorld(new Scene(), {
      onReactionLog: (_message,_phase,id) => { if (id) log.add(id); },
      onFloatingNumber() {}, onSound() {}, onSpRefill() {},
    });
    await world.init();
    try {
      const stones = [-2,2].map(x => world.addDynamicSphere(new Vector3(x,1,0),1,
        new Group(),'巨石',['MovableBody'],5.5,3));
      world.tryLinkBioTether(stones[0]);
      expect(readCodex(log).count).toBe(0);
      world.tryLinkBioTether(stones[1]);
      const {rows,count} = readCodex(log);
      expect(count).toBe(1);
      expect(rows.find(row => row.done)?.id).toBe('bio_spring_tether');
    } finally {
      world.world.free();
    }
  });
});
