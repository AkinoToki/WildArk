import { readFileSync } from 'node:fs';
import { parseAst, transformWithEsbuild } from 'vite';
import { MeshStandardMaterial, Scene, Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import { EastLine } from '../src/east/EastLine';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';

// A type-only import and a dynamic import both passed the route tests while
// leaving the whole district dependent on one extra request after deployment.
it('includes EastLine in the startup module graph after erasing types', async () => {
  const entry = 'src/main.ts';
  const {code} = await transformWithEsbuild(readFileSync(entry,'utf8'),entry);
  const imports = parseAst(code).body.filter(node => node.type === 'ImportDeclaration');
  expect(imports.map(node => node.source.value)).toContain('./east/EastLine');
});

it('keeps the city, walkable roof and quest flower bed when all three GLBs fail', async () => {
  const noop = () => {};
  const physics = new PhysicsWorld(new Scene(), {
    onReactionLog:noop, onSound:noop, onSpRefill:noop, onFloatingNumber:noop,
  });
  await physics.init();
  const warn = vi.spyOn(console,'warn').mockImplementation(noop);
  try {
    const loadAsync = vi.fn().mockRejectedValue(new Error('model unavailable'));
    const east = new EastLine(physics, {
      warmWood:new MeshStandardMaterial(), stonePath:new MeshStandardMaterial(),
    }, {loadAsync});
    await east.ready;
    expect(loadAsync).toHaveBeenCalledTimes(3);
    expect(east.root.parent).toBe(physics.scene);
    expect(east.root.visible).toBe(true);
    expect(east.root.getObjectByName('归港号 · 驾驶舱远景')).toBeDefined();
    expect(physics.bodies.some(b=>b.state.label==='树庭 · 金盏菊花床')).toBe(true);
    const roof = physics.raycast(new Vector3(76,14.3,12),new Vector3(0,-1,0),2);
    expect(roof?.point.y).toBeCloseTo(13.5,2);
  } finally {
    warn.mockRestore();
    physics.world.free();
  }
});
