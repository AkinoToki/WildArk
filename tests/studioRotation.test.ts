import { expect, it } from 'vitest';
import { Group, Mesh, Scene } from 'three';
import { preset, type Furnishing } from '../src/recovery/sim/studio';
import { StudioStage } from '../src/recovery/view/StudioStage';

it('keeps the workshop marker at model size and lets a visitor walk the clear corner', () => {
  // Exercise the actual workshop scene graph and controls without allocating a GPU.
  const scene = new Scene(),
    avatar = new Group(),
    placed = new Group();
  placed.userData.index = 0;
  const sofa: Furnishing = { kind: 'sofa', turn: 0, angle: 45, x: 0, z: 0, level: 0 };
  const stage: StudioStage = Object.assign(Object.create(StudioStage.prototype), {
    scene,
    avatar,
    design: preset(),
    layout: [sofa],
    props: [placed],
    level: 0,
    yaw: 0,
    stride: 0,
  });
  stage.preview(sofa, false, 0);
  const marker = scene.getObjectByName('marker') as Mesh;
  marker.geometry.computeBoundingBox();
  expect(marker.geometry.boundingBox!.max.x).toBeCloseTo(1.0225);
  expect(marker.geometry.boundingBox!.max.z).toBeCloseTo(0.5225);
  expect(marker.parent!.rotation.y).toBeCloseTo(Math.PI / 4);
  expect(placed.visible).toBe(false);
  stage.preview({ ...sofa, angle: 37 }, true, 0);
  expect(marker.parent!.rotation.y).toBeCloseTo((37 * Math.PI) / 180);
  stage.clearGhost();
  expect(placed.visible).toBe(true);
  avatar.position.set(0.85, 0, 0.75);
  stage.step(-1, 0, 0.05);
  expect(avatar.position.x).toBeCloseTo(0.705);
  stage.step(-1, 0, 0.05);
  stage.step(-1, 0, 0.05);
  expect(avatar.position.x).toBeCloseTo(0.56);
});
