import * as THREE from 'three';
import { PaintedParts, Finish, cargoPaint } from './CargoCase';
import { reflectInLake } from './LakeReflection';

const rubber = 0x1a2430;
const steel = 0x3e5059;
const edge = 0x8a9996;
const ivory = 0xf3eddb;
const coral = 0xef5045;
const ochre = 0xf5b72d;
const cyan = 0x91f7fc;

// The skirt is measured across the flats, matching the footprint of the box.
function plinth(parts: PaintedParts, halfWidth: number, floor: number, paint: number) {
  function tier(bottom: number, top: number, lo: number, hi: number, color: number) {
    const unit = halfWidth / Math.cos(Math.PI / 8);
    const shell = new THREE.CylinderGeometry(top * unit, bottom * unit, hi - lo, 8, 1, false, Math.PI / 8);
    parts.add(shell, [0, floor + (lo + hi) / 2, 0], color, 0, Finish.Steel);
  }
  tier(1, 1, 0, .105, rubber);
  tier(.98, .76, .105, .24, steel);
  tier(.76, .76, .24, .277, paint);
  tier(.73, .64, .277, .325, rubber);
}

// Stepped rings keep the silhouette legible when a marker is knocked over.
function disc(parts: PaintedParts, y: number, z: number, radius: number, depth: number, color: number) {
  const hub = new THREE.CylinderGeometry(radius, radius, depth, 32).rotateX(Math.PI / 2);
  parts.add(hub, [0, y, z], color, 0, Finish.Enamel);
}

function dial(parts: PaintedParts, y: number, z: number, color: number) {
  const quarter = Math.PI / 2;
  for (let i = 0; i < 4; i++) {
    const arc = new THREE.RingGeometry(.22, .302, 9, 1, i * quarter + .077, quarter - .154);
    parts.add(arc, [0, y, z], color);
  }
  parts.add(new THREE.CircleGeometry(.107, 32), [0, y, z], color);
}

function lightGeometry() {
  const parts = new PaintedParts();
  const center = .212;
  plinth(parts, .475, -.675, coral);
  parts.bevel([.57, .22, .44], [0, -.255, 0], edge, .04);
  disc(parts, center, 0, .463, .46, coral);
  for (const angle of [0, Math.PI]) {
    parts.turn = angle;
    disc(parts, center, .258, .461, .076, rubber);
    disc(parts, center, .301, .426, .044, steel);
    disc(parts, center, .33, .397, .034, coral);
    dial(parts, center, .349, ivory);
    parts.bevel([.294, .085, .052], [0, -.293, .219], rubber, .014);
    for (const x of [-.068, 0, .068]) parts.box([.03, .053, .008], [x, -.293, .245], ivory, -.45);

    // The round plate sits between two ivory yokes, each with a narrow sensor.
    parts.turn = angle + Math.PI / 2;
    parts.bevel([.254, .535, .191], [0, -.089, .348], steel, .034);
    parts.bevel([.326, .32, .118], [0, center, .408], ivory, .035, Finish.Enamel);
    parts.bevel([.247, .109, .026], [0, center, .459], rubber, .011);
    parts.box([.16, .032, .006], [0, center, .472], cyan);
  }
  return parts.merge();
}

function shieldGeometry() {
  const parts = new PaintedParts();
  plinth(parts, .625, -1.05, ochre);
  parts.bevel([1.04, 1.66, .78], [0, .064, 0], steel, .12);
  parts.bevel([.83, .205, .64], [0, .925, 0], rubber, .065);
  parts.bevel([.74, .12, .56], [0, .99, 0], ivory, .038, Finish.Enamel);

  // A clipped crown and tapered heel distinguish the heavy shield from a crate.
  const outline = new THREE.Shape();
  outline.moveTo(-.4, .89);
  outline.lineTo(.4, .89);
  outline.lineTo(.562, .71);
  outline.lineTo(.562, -.42);
  outline.lineTo(.31, -.73);
  outline.lineTo(-.31, -.73);
  outline.lineTo(-.562, -.42);
  outline.lineTo(-.562, .71);
  outline.closePath();
  function plate(z: number, depth: number, scale: number, color: number) {
    const panel = new THREE.ExtrudeGeometry(outline, {
      depth, bevelSegments: 1, bevelThickness: .022, bevelSize: .024,
    });
    parts.add(panel.scale(scale, scale, 1), [0, 0, z], color, 0, Finish.Enamel);
  }

  for (const angle of [0, Math.PI]) {
    parts.turn = angle;
    plate(.331, .117, 1.035, rubber);
    plate(.464, .041, .952, ochre);
    plate(.518, .018, .746, ivory);
    disc(parts, .083, .566, .377, .044, rubber);
    dial(parts, .083, .591, ochre);
    parts.bevel([.575, .132, .065], [0, .69, .544], rubber, .022);
    parts.box([.355, .042, .015], [0, .69, .579], cyan);
    for (const x of [-.112, 0, .112]) parts.box([.055, .124, .009], [x, -.41, .559], steel, -.48);
    for (const x of [-.485, .485]) {
      parts.bevel([.132, .92, .113], [x, .052, .54], steel, .024);
      for (const y of [-.333, .437]) {
        parts.add(new THREE.CylinderGeometry(.033, .036, .02, 6).rotateX(Math.PI / 2), [x, y, .6], edge);
      }
    }

    parts.turn = angle + Math.PI / 2;
    parts.bevel([.578, 1.416, .116], [0, .074, .53], rubber, .047);
    parts.bevel([.54, .683, .109], [0, .362, .57], ivory, .035, Finish.Enamel);
    const chevron = new THREE.Shape();
    chevron.moveTo(-.2, .075);
    chevron.lineTo(0, -.069);
    chevron.lineTo(.2, .075);
    chevron.lineTo(.2, -.005);
    chevron.lineTo(0, -.149);
    chevron.lineTo(-.2, -.005);
    for (const y of [.45, .30]) {
      parts.add(new THREE.ShapeGeometry(chevron), [0, y, .625], steel);
    }
    for (const y of [-.45, -.32, -.19]) parts.box([.392, .07, .044], [0, y, .59], ochre);
  }
  return parts.merge();
}

let light: THREE.BufferGeometry | undefined;
let shield: THREE.BufferGeometry | undefined;

/** One draw per dynamic marker. Only the neutral status tint belongs to the instance. */
export function buildRangeMarker(armored: boolean) {
  const geometry = armored ? (shield ??= shieldGeometry()) : (light ??= lightGeometry());
  const material = cargoPaint();
  const marker = new THREE.Mesh(geometry, material);
  marker.name = armored ? 'Range shield' : 'Range dial';
  marker.castShadow = marker.receiveShadow = true;
  marker.addEventListener('removed', () => material.dispose());
  reflectInLake(marker);
  return marker;
}
