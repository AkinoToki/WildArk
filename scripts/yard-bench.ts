// Local CPU bench: real home frame work and fixed-step simulation, no GPU or browser.
import { Scene, PerspectiveCamera, Vector3 } from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { HomesteadScene } from '../src/recovery/world/HomesteadScene';
import { createHomeTrial } from '../src/recovery/world/StormContract';
import { tickRunoff } from '../src/recovery/sim/homeWater';
import { studioLimit } from '../src/recovery/sim/studio';
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
function run(n: number, fn: (i: number) => void) {
  const samples = [];
  for (let k = 0; k < 9; k++) {
    const t = performance.now();
    for (let i = 0; i < n; i++) fn(i);
    if (k >= 2) samples.push((1000 * (performance.now() - t)) / n);
  }
  return samples.sort((a, b) => a - b)[3].toFixed(2);
}
for (const count of [1, 2, studioLimit]) {
  const h = createHomeTrial('home').homestead!,
    a = h.studios![0];
  h.studios = Array.from({ length: count }, (_, i) => {
    const s = structuredClone(a);
    s.id = i + 1;
    s.at.x = (i % 4) * 18;
    s.at.z = Math.floor(i / 4) * 18;
    s.at.turn = i % 4;
    return s;
  });
  const p = new PhysicsWorld(new Scene(), {
    onReactionLog() {},
    onFloatingNumber() {},
    onSound() {},
    onSpRefill() {},
  });
  await p.init();
  const scene = new HomesteadScene(p);
  scene.sync(h);
  const player = { position: new Vector3(0, 0, -10), camera: new PerspectiveCamera(), yaw: 0, pitch: 0 };
  const frame = run(1500, (i) => {
    player.position.x = 12 * Math.sin(i / 100);
    scene.homeFrame(player, 1 / 60);
  });
  const sync = run(80, () => scene.sync(h));
  const tick = run(80, () => tickRunoff(h, { rain: 1, wind: 0.47 }));
  assert.equal(h.studios.length, count);
  console.log(count, {
    frame,
    sync,
    tick,
    digest: createHash('sha256').update(JSON.stringify(h)).digest('hex').slice(0, 12),
  });
  p.world.free();
}

// Measure redecoration separately from steady-state updates. Run with
// node --expose-gc node_modules/vite-node/vite-node.mjs scripts/yard-bench.ts
// for a post-collection CPU heap sample. No driver or GPU usage is inferred.
{
  const physics = new PhysicsWorld(new Scene(), {
    onReactionLog() {}, onFloatingNumber() {}, onSound() {}, onSpRefill() {},
  });
  await physics.init();
  try {
    const h = createHomeTrial('home').homestead!;
    const scene = new HomesteadScene(physics);
    const current = h.studios![0];
    const base = structuredClone(current.items);
    const hero = {position:new Vector3(),camera:new PerspectiveCamera(),yaw:0,pitch:0};
    const animate = () => { for(let i=0;i<12;i++)scene.homeFrame(hero,.1); };
    const sample = () => {
      let nodes=0;
      physics.scene.traverse(()=>nodes++);
      return {nodes, bodies:physics.world.bodies.len(), colliders:physics.world.colliders.len()};
    };
    function visit() {
      hero.position.set(current.at.x,current.at.y+.18,current.at.z);
      animate();
      assert.ok(physics.scene.getObjectByName('实景室内 '+current.id));
      current.items = base.slice(1);
      scene.sync(h);animate();
      current.items = base.slice();
      scene.sync(h);animate();
      hero.position.set(-25,0,46);animate();
      return sample();
    }
    scene.sync(h);visit();
    const before=visit();
    globalThis.gc?.();
    const heap=process.memoryUsage().heapUsed;
    for(let n=0;n<30;n++)assert.deepEqual(visit(),before);
    globalThis.gc?.();
    console.log('30 rebuilds', {before,after:sample(),gc:!!globalThis.gc,heap,finalHeap:process.memoryUsage().heapUsed});
  } finally {physics.world.free();}
}
