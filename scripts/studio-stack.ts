import { sealFurniture } from '../src/recovery/sim/furnitureCare';
import { strict as assert } from 'node:assert';
import { readFileSync, writeFileSync } from 'node:fs';
import { verifyConservation } from '../src/recovery/sim/engine';
import { RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import { tickHomestead } from '../src/recovery/sim/homestead';
import { controls } from '../src/recovery/sim/homeWater';
import { fitOutlet, flow, levelWater } from '../src/recovery/sim/plumbing';
import { study, fitLegacyStairs, validLayout, arrange } from '../src/recovery/sim/studio';
const store = new RecoveryStore(null);
const read = (tag: string) =>
  store.importJson(readFileSync('.review/' + tag + '-demo.json', 'utf8')).snapshot!;
const s = read('Rain'),
  h = s.homestead!,
  room = h.studios![0],
  d = room.design;
study(h, 'upper');
h.locker!.wood! -= 2;
h.cargo.brick--;
d.floors = 2;
room.stairs = 1;
room.items = [
  ...fitLegacyStairs(
    d,
    room.items.filter((f) => !f.bundle),
  ),
  ...arrange(d, 1),
];
assert.ok(validLayout(d, room.items));
const audit = (t: typeof s) => {
  assert.ok(validateSnapshot(t).valid && verifyConservation(t).ok);
  const b = store.importJson(store.exportJson(t)).snapshot!;
  assert.deepEqual(b.homestead, t.homestead);
  assert.deepEqual(b.climate, t.climate);
  return b;
};
for (const tag of [
  'Supper',
  'Multi',
  'Evening',
  'Morning',
  'Hearth',
  'Rain',
  'Water',
  'Garden',
  'LegacyWet',
  'Flood',
]) {
  const previous = read(tag);
  assert.deepEqual(
    previous.homestead,
    JSON.parse(readFileSync('.review/' + tag + '-demo.json', 'utf8')).snapshot.homestead,
  );
  audit(previous);
  tickHomestead(previous.homestead!, true, true);
  audit(previous);
  console.log('legacy verified', tag);
}
const r = controls(room);
r.modes.w7 = 'open';
r.modes.w8 = 'open';
for (let i = 0; i < 300; i++) tickHomestead(h, true, true);
assert.equal(levelWater(room, 0), 1350);
assert.equal(levelWater(room, 1), 1050);
assert.equal(flow(room)?.drops.length, 2);
console.log('upstairs rain', levelWater(room, 0), levelWater(room, 1), h.ledger.rain);
const replay = audit(s);
writeFileSync('.review/Stack-demo.json', store.exportJson(s));
for (const t of [s, replay]) {
  const home = t.homestead!,
    a = home.studios![0],
    water = a.rain!;
  water.branches = ['tank', 'tank'];
  water.air![0].fan = 'auto';
  water.air![1].fan = 'on';
  for (let i = 0; i < 180; i++) tickHomestead(home, true, true);
  assert.ok(water.tankMl > 0 && !flow(a)?.drops.length);
  audit(t);
  water.modes.w7 = water.modes.w8 = 'closed';
  for (let i = 0; i < 80; i++) tickHomestead(home);
  console.log('after gravity', levelWater(a, 0), levelWater(a, 1), water.tankMl);
  water.drain = true;
  for (let i = 0; i < 100; i++) tickHomestead(home);
  assert.equal(levelWater(a, 0) + levelWater(a, 1), 0);
  const idx = a.items.findIndex((f) => f.kind === 'cabinet');
  assert.match(sealFurniture(home, a, idx), /防潮完成/);
  audit(t);
  console.log('final', water.tankMl, home.ledger.rain, home.locker);
}
// Import rotates recovery epochs and revision. Compare the simulated homestead state.
assert.deepEqual(s.homestead, replay.homestead);
r.tankMl++;
assert.ok(!validateSnapshot(s).valid);
r.tankMl--;
r.air![0].rh = 1001;
assert.ok(!validateSnapshot(s).valid);
console.log('PASS two-floor replay, sealing and tamper rejection');

// Closed-cycle audit. Exercise both routing directions, pumping, weather,
// overflow, and a reload under pressure, without editing production clocks.
let sample = read('Stack');
let maxError = 0;
for (let i = 0; i < 1200; i++) {
  const home = sample.homestead!,
    a = home.studios![0],
    water = a.rain!;
  if (i === 0) assert.match(fitOutlet(a, { x: 1, z: 1, level: 0 }), /已加装/);
  const part = Math.floor(i / 100) % 4;
  water.branches =
    part === 0
      ? ['off', 'off']
      : part === 1
        ? ['tank', 'out']
        : part === 2
          ? ['out', 'tank']
          : ['tank', 'tank'];
  water.gutter = i >= 500;
  water.drain = part === 3;
  const rain = part === 3 ? 0 : part === 2 ? 0.65 : 1;
  tickHomestead(home, rain > 0.45, true, { rain, wind: 0.48, phase: part === 0 ? 2 : 0 });
  const b = home.ledger.rain!;
  const tokens =
    water.tankMl + levelWater(a, 0) + levelWater(a, 1) + b.dried + b.overflow + b.watered + b.drained;
  maxError = Math.max(maxError, Math.abs(tokens - b.input));
  assert.equal(tokens, b.input);
  if (i % 100 === 99) sample = audit(sample);
}
console.log('1200 steps, 12 reloads, max mL error', maxError, sample.homestead!.ledger.rain);
