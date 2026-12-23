import * as T from 'three';
import { commitCourtyard, onPlot, type Courtyard } from '../sim/courtyard';
import { flat, reach, type HomesteadState, type Location } from '../sim/homestead';
import { enclosed, studioDoor, studioLimit, studioSiteError, templates } from '../sim/studio';
import type { Vec3Like } from '../sim/types';
import { snap, type HomesteadScene } from './HomesteadScene';
import { buildExterior } from './StudioExterior';

export function courtyardModel(plan: Courtyard) {
  const group = new T.Group();
  for (const { at, design } of plan.parts) {
    const model = buildExterior(design);
    model.position.copy(at);
    model.rotation.y = (at.turn * Math.PI) / 2;
    group.add(model);
  }
  return group;
}

type Survey = Pick<HomesteadScene, 'probeStudio' | 'canArrive' | 'ground'>;
type Plot = { at: Location; reason: string; locations: Location[] };

/** The same survey is repeated at confirmation. A crate can move between
 * opening a plan and placing it; no Rapier handles are stored on the plan. */
export function probeCourtyard(
  scene: Survey,
  h: HomesteadState,
  feet: Vec3Like,
  plan: Courtyard,
  x: number,
  z: number,
  turn: number,
): Plot {
  const at = { x: snap(x), z: snap(z), y: feet.y, turn };
  const locations: Location[] = [];
  const fail = (reason: string) => ({ at, reason, locations: [] });
  if ((h.studios?.length ?? 0) + plan.parts.length > studioLimit) return fail('剩余建筑名额不足');
  if (!Number.isInteger(turn) || turn < 0 || turn > 3 || !plan.parts.length)
    return fail('院落朝向或布局无效');
  // Reject inexpensive range, reserved-zone and footprint conflicts first.
  const projected = plan.parts.map(({ at: p }) => onPlot(at, p.x, p.z, p.turn));
  for (const [i, p] of projected.entries()) {
    const { design } = plan.parts[i];
    const reason = studioSiteError(h, design, p, feet);
    if (reason) return fail(templates[design.kind] + ' · ' + reason);
  }
  for (const [i, p] of projected.entries()) {
    const { design } = plan.parts[i];
    const result = scene.probeStudio(h, feet, design, p.x, p.z, p.turn);
    if (result.reason) return fail(templates[design.kind] + ' · ' + result.reason);
    if (i === 0) at.y = result.at.y;
    if (Math.abs(result.at.y - at.y) > 0.16) return fail('院内高差过大');
    locations.push(result.at);
  }
  // Leave a person-sized approach through the centre, and a branch to the
  // workshop. The porch and fence decorations do not count as doorways.
  const junction = onPlot(at, 0, 1.5);
  const targets = [onPlot(at, 0, plan.depth / 2)];
  plan.parts.forEach(({ design }, i) => {
    if (enclosed(design)) targets.push({ ...studioDoor({ at: locations[i], design }), turn });
  });
  for (const target of targets) {
    const steps = Math.max(1, Math.ceil(flat(target, junction) / 0.5));
    // A gentle slope can span more height over the entire gate path than
    // a single step. Reject sudden drops between neighbouring samples.
    let lastY = junction.y;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const walk = {
        x: junction.x + (target.x - junction.x) * u,
        z: junction.z + (target.z - junction.z) * u,
        y: junction.y + (target.y - junction.y) * u,
        turn,
      };
      const ground = scene.ground(walk.x, walk.z, walk.y);
      if (ground === null || Math.abs(ground - lastY) > 0.16) return fail('院内通道不平或悬空');
      walk.y = lastY = ground;
      if (!scene.canArrive(walk)) return fail('院门至房门的通道有障碍');
    }
  }
  return { at, reason: '', locations };
}

export function findCourtyard(scene: Survey, h: HomesteadState, feet: Vec3Like, plan: Courtyard): Plot {
  const probe = (dx: number, dz: number, turn: number) =>
    probeCourtyard(scene, h, feet, plan, feet.x + dx, feet.z + dz, turn);
  // The two compact designs make use of the narrow strip beside 07. Offsets
  // are suggestions only; all checks run even at the initial spawn.
  const first =
    flat(feet, { x: 53.48, z: 1.32 }) > 1 || plan.kind === 'compound'
      ? probe(0, -Math.min(plan.depth / 2 + 0.75, reach(h) - 3.75), 0)
      : plan.kind === 'veranda'
        ? probe(plan.seed % 2 ? -8 : -7.5, 3.75, 2)
        : probe(-6.75, 3.25, 0);
  if (!first.reason || (h.studios?.length ?? 0) + plan.parts.length > studioLimit) return first;
  // Aim the entrance toward the operator. Large courts may comfortably
  // surround their builder, so also try standing inside the central path.
  const max = reach(h);
  for (let r = max; r >= 1.5; r -= 0.5) {
    for (let j = 0; j < 24; j++) {
      const angle = (j * Math.PI) / 12;
      const facing = Math.round(j / 6) % 4;
      for (const delta of [0, 1, 3, 2]) {
        const plot = probe(-Math.sin(angle) * r, -Math.cos(angle) * r, (facing + delta) % 4);
        if (!plot.reason) return plot;
      }
    }
  }
  return first;
}

export function buildCourtyard(
  scene: Survey,
  h: HomesteadState,
  feet: Vec3Like,
  plan: Courtyard,
  at: Location,
) {
  const survey = probeCourtyard(scene, h, feet, plan, at.x, at.z, at.turn);
  return survey.reason || commitCourtyard(h, plan, survey.locations, feet);
}
