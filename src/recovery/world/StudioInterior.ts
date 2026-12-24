import { glazing } from './WindowLight';
import { artBays, floorDecor, type Decor, type FloorDecor } from '../sim/decor';
import { blinds, galleryPrint, mullions } from './DecorModel';
import {finishRooms} from './RoomFinish';
import {polygonInterior,addDividers,floorBoardsByStyle} from './PlanModel';
import { hasStairs, upperPanels } from '../sim/studioStairs';
import { buildStairModel } from './StudioStairModel';
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {hangingWalls,hanger} from '../sim/hangings';
import { topOf,tones,standard,type Ornament } from '../sim/surface';
import { furniture,type Furnishing, type FurnitureKind, type StudioDesign } from '../sim/studio';
import type { RoomBay } from '../sim/roomPlan';
import { span } from '../sim/stairLayout';
import { PaintedBatch } from './PaintedBatch';

const birch = 0xffdc98, oak = 0xc87d45, cedar = 0x985534, nut = 0x623a31, slate = 0x293943;
const brass = 0xeeb55b, ivory = 0xffedc9, cream = 0xfff6dd, amber = 0xfba43c, coral = 0xd96345;
const pine = 0x2b6362, sage = 0x72aaa0, ink = 0x272936;
export const themes = [
  { wall: 0xffebc3, trim: 0x31635d, cloth: 0x55a598, lining: 0xa5ceac },
  { wall: 0xffdbb0, trim: 0x97483e, cloth: 0xc46045, lining: 0xffad76 },
  { wall: 0xe1e8e9, trim: 0x354566, cloth: 0x5973a5, lining: 0x9ebada },
  { wall: 0xffedc7, trim: 0x885634, cloth: 0xe49b31, lining: 0xffcc64 },
];
type Theme = typeof themes[number];
const sides = [-1, 1];
const quarter = Math.PI / 2;
const soft = new RoundedBoxGeometry(1, 1, 1, 1, .22);
const bevel = new RoundedBoxGeometry(1, 1, 1, 1, .07);
const shade = new T.CylinderGeometry(.29, .5, 1, 16);
const leaf = new T.SphereGeometry(.5, 8, 5);
const loop = new T.TorusGeometry(.4, .095, 5, 16);
const peaks = new T.ShapeGeometry(new T.Shape().moveTo(-.5, -.5).lineTo(-.5, -.23)
  .lineTo(-.25,.15).lineTo(-.13,.06).lineTo(.05,.4).lineTo(.34,-.09)
  .lineTo(.5,.01).lineTo(.5,-.5).closePath());
const spine = [pine, 0xbc503b, birch, 0x87adb2, 0xcd7b43, slate, 0x9eac6a];

// Each independently hidden wall is one opaque batch plus backlit panes.
// Keep the templates CPU-only, so a room can release every geometry it mounts.
function mount(root: T.Group, batch: PaintedBatch, backlit = false) {
  const geometry = batch.bake();
  if (!geometry.attributes.position.count) return;
  const material = backlit
    ? new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
    : new T.MeshStandardMaterial({ vertexColors: true, roughness: .88 });
  const mesh = new T.Mesh(geometry, material);
  mesh.receiveShadow = mesh.castShadow = !backlit;
  root.add(mesh);
  return mesh;
}

// A tiny radial mesh avoids canvas textures, hard black ovals and extra lights.
function shadow(root: T.Group, w: number, d: number) {
  const p: number[] = [], colors: number[] = [], indices: number[] = [];
  const steps = 20;
  for (const [radius, alpha] of [[0, .43], [.55, .34], [.81, .17], [1, 0]]) {
    for (let i = 0; i < steps; i++) {
      const angle = i * 2 * Math.PI / steps;
      const j = p.length / 3, next = i === steps - 1 ? j - steps + 1 : j + 1;
      p.push(Math.cos(angle) * radius * w * .5, .004, Math.sin(angle) * radius * d * .5);
      colors.push(.042, .018, .012, alpha);
      if (radius) indices.push(j - steps, next - steps, j, next - steps, next, j);
    }
  }
  const geometry = new T.BufferGeometry().setIndex(indices)
    .setAttribute('position', new T.Float32BufferAttribute(p, 3))
    .setAttribute('color', new T.Float32BufferAttribute(colors, 4));
  const mesh = new T.Mesh(geometry, new T.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, toneMapped: false,
  }));
  mesh.name = 'contact';
  mesh.raycast = () => {};
  root.add(mesh);
}

function greenery(b: PaintedBatch, x: number, y: number, z: number, scale: number) {
  b.add('round', nut, x, y + .038 * scale, z, .46 * scale, .076 * scale, .46 * scale);
  b.add(shade, coral, x, y + .274 * scale, z, .53 * scale, .43 * scale, .53 * scale, 0, Math.PI);
  b.add('round', birch, x, y + .47 * scale, z, .55 * scale, .082 * scale, .55 * scale);
  b.add('round', nut, x, y + .512 * scale, z, .462 * scale, .023 * scale, .462 * scale);
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4, h = .43 + .42 * i / 14, r = .22 + .094 * Math.sin(i * 8.17);
    const dx = r * Math.sin(a), dz = r * Math.cos(a);
    b.limb([x, y + .51 * scale, z], [x + dx * scale, y + (.55 + h) * scale, z + dz * scale],
      .024 * scale, pine, 'hex');
    b.add(leaf, [0x477946, 0x6ea14e, 0x285d47, 0xa1b952][i % 4],
      x + dx * scale, y + (.53 + h) * scale, z + dz * scale,
      .257 * scale, .51 * scale, .105 * scale, a, .42 + .68 * (1 - i / 14));
  }
}

function clock(b: PaintedBatch, x: number, y: number) {
  for (const [r, z, color] of [[.65, .055, nut], [.59, .093, brass], [.535, .115, ivory]])
    b.add('round', color, x, y, z, r, .05, r, 0, quarter);
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    b.add('box', cedar, x + .213 * Math.sin(a), y + .213 * Math.cos(a), .143,
      .018, i % 3 ? .03 : .062, .007, 0, 0, -a);
  }
  b.limb([x, y, .156], [x - .116, y + .08, .156], .029, slate, 'box');
  b.limb([x, y, .156], [x + .163, y + .104, .156], .025, coral, 'box');
  b.add('round', brass, x, y, .165, .061, .024, .061, 0, quarter);
}

// A self-lit, layered view across the lake. All layers face the room.
function vista(b: PaintedBatch, x: number, y: number, z: number, w: number, h: number, seed: number, sun = false) {
  b.add('box', 0xffe0a4, x, y, z, w, h, .003);
  b.add('box', 0x96d4e9, x, y + .156 * h, z + .003, w, .684 * h, .003);
  b.add('box', 0xbbe9e4, x, y + .055 * h, z + .006, w, .43 * h, .003);
  if (sun) b.add('round', 0xfff3bf, x + (seed % 2 ? .24 : -.23) * w, y + .253 * h, z + .01,
    .21 * h, .005, .21 * h, 0, quarter);
  for (let j = 0; j < 3; j++)
    b.add(leaf, 0xfff5d5, x + .23 * Math.sin(seed + j) * w, y + (.16 + j * .088) * h,
      z + .017, (.37 - j * .06) * w, .034, .005);
  for (let j = 0; j < 2; j++)
    b.add(peaks, j ? 0x579491 : 0x82b4bc, x, y - (.115 + .095 * j) * h, z + .023 + j * .003,
      w, h * (.61 - .11 * j - .11 * Math.sin(seed) ** 2), 1);
  b.add('box', 0x8fcbc4, x, y - .372 * h, z + .031, w, h * .25, .002);
  for (let i = 0; i < 10; i++) {
    const t = i / 9, height = (.24 + .22 * Math.cos(7 * t + seed) ** 2) * h;
    b.add('spire', i % 2 ? 0x396967 : 0x477e70, x + (t - .5) * .86 * w,
      y - .5 * h + height / 2, z + .039, w * .125, height, .008);
  }
}

// Polygon windows are seeded by their edge and bay index. Count the
// upper-storey suffix only for free plans, whose run numbers span both floors.
export function accentBay(d: StudioDesign, level: number, edge: number, seed: number) {
  const options = floorDecor(d, level);
  if (!options?.art) return false;
  const bays = artBays(d, level);
  const slot = bays[(options.slot ?? 0) % bays.length];
  const n = (level ? d.upperOutline ?? d.outline : d.outline)?.length;
  if (!slot || slot.edge !== (n ? edge % n : edge)) return false;
  return seed === d.seed + edge * 31 + (n ? 0 : 17 * level) + slot.index;
}

export function windowBay(b: PaintedBatch, light: PaintedBatch, x: number, w: number,
                   theme: Theme, seed: number, drapes: boolean, sun: boolean,
                   options?: FloorDecor, accent = false, wall?: T.Group) {
  if (accent && options?.art) return galleryPrint(b, x, w, options.art);
  const { frame = 0, curtain = 0 } = options ?? {};
  b.add('box', [nut, nut, slate, ivory][frame], x, 1.645, .039, w + .105, 1.546, .076);
  if (curtain !== 3) {
    if (wall) glazing(wall,x,w,curtain===2);
    vista(light, x, 1.655, .084, w, 1.394, seed, sun);
    if (frame) mullions(b, x, w, frame);
    else {
      b.add('box', oak, x, 1.702, .141, .058, 1.416, .064);
      b.add('box', oak, x, 1.921, .141, w, .061, .064);
    }
  }
  b.add('box', birch, x, .902, .11, w + .195, .087, .244);
  b.add('box', cedar, x, .846, .071, w + .104, .047, .161);
  b.add('round', brass, x, 2.458, .159, .043, w + .319, .043, 0, 0, quarter);
  if (curtain >= 2) return blinds(b, x, w, curtain === 3);
  if (curtain === 1 || drapes) {
    if (curtain === 1) theme = { ...theme, lining: cream, cloth: 0xffddb4 };
    for (const side of sides) {
      for (let i = 0; i < 4; i++) {
        const dx = side * (w * .5 + .064 - i * .06);
        b.add(soft, i % 2 ? theme.lining : theme.cloth, x + dx, 1.99, .193, .1, .92, .098,
          0, 0, side * (.035 + .052 * i));
        b.add(soft, i % 2 ? theme.cloth : theme.lining, x + dx + side * .049, 1.201,
          .193, .09, .678, .098, 0, 0, -side * (.085 + .043 * i));
      }
      b.add(soft, brass, x + side * (w * .5 + .021), 1.532, .21, .236, .079, .137);
    }
  } else {
    for (let j = 0; j < 4; j++)
      b.add('box', j % 2 ? oak : birch, x, 2.362 - j * .064, .185, w + .123, .058, .06, 0, -.48);
    for (const side of sides)
      b.add('box', nut, x + side * w * .3, 2.285, .228, .018, .26, .012);
  }
}

export function doorway(b: PaintedBatch, light: PaintedBatch, theme: Theme, lamps: boolean, x = 0) {
  b.add('box', nut, x, 1.15, .06, 1.62, 2.3, .161);
  b.add('box', birch, x, 1.12, .148, 1.464, 2.24, .04);
  b.add('box', theme.trim, x, 1.097, .168, 1.4, 2.194, .048);
  for (const side of sides) {
    b.add('box', theme.cloth, x + side * .3, .542, .198, .502, .717, .022);
    b.add('box', theme.trim, x + side * .3, .542, .214, .449, .656, .018);
    for (const y of [1.25, 1.75])
      (lamps ? light : b).add('box', lamps ? 0xffd17e : theme.lining, x + side * .286, y, .204, .51, .444, .027);
  }
  b.add('round', brass, x + .548, .993, .246, .127, .084, .127, 0, quarter);
  b.add(leaf, brass, x + .548, .993, .298, .127, .127, .127);
  b.add('box', oak, x, .035, .229, 1.636, .07, .204);
}

function panel(d: StudioDesign, level: number, side: number, open = false, bays?: RoomBay[]) {
  const b = new PaintedBatch(), light = new PaintedBatch(), root = new T.Group();
  const w = (bays ? bays.length * span : side % 2 ? d.depth : d.width) + .25;
  const distance = (side % 2 ? d.width : d.depth) / 2;
  const theme = themes[d.wallStyle ?? d.palette], seed = d.seed + 31 * side + 17 * level;
  const options = floorDecor(d, level);
  const yaw = side * quarter;
  root.name = 'wall-' + side;
  root.userData.wall = side;
  root.rotation.y = yaw + Math.PI;
  if (bays) {
    for (const bay of bays) {
      root.position.x += bay.x;
      root.position.z += bay.z;
    }
    root.position.divideScalar(bays.length);
  } else root.position.set(Math.sin(yaw) * distance, 0, Math.cos(yaw) * distance);
  // In the live house all low trim and planks stop at each jamb. Opening
  // the door should expose the actual exterior from either side of the sill.
  const gap = open ? .75 : 0;
  function rail(color: number, y: number, z: number, height: number, depth: number) {
    if (!open || y - height / 2 >= 2.55) b.add('box', color, 0, y, z, w, height, depth);
    else {
      const part = w / 2 - gap;
      for (const sign of sides)
        b.add('box', color, sign * (gap + part / 2), y, z, part, height, depth);
    }
  }
  rail(theme.wall, 1.4, -.085, 2.8, .17);
  rail(theme.trim, .381, .015, .762, .03);
  if (open) {
    b.add('box', theme.wall, 0, 2.675, -.085, 1.5, .25, .17);
    b.add('box', oak, 0, 2.595, -.015, 1.72, .09, .46);
    for (const sign of sides)
      b.add('box', nut, sign * .805, 1.275, -.015, .11, 2.55, .46);
  }
  const count = Math.ceil(w / .48);
  for (let i = 0; i < count; i++) {
    const x = w * ((i + .5) / count - .5);
    if (open && Math.abs(x) - w / count / 2 < gap) continue;
    b.add('box', theme.cloth, x, .402, .034, w / count - .017, .612, .019);
    b.add('box', theme.trim, x, .402, .048, w / count - .074, .548, .015);
  }
  for (const [height, color, thickness, depth] of [
    [.077, nut, .154, .122], [.151, oak, .044, .136], [.73, nut, .081, .124],
    [.796, birch, .042, .141], [2.61, cedar, .069, .11], [2.712, nut, .153, .093],
  ]) rail(color, height, -.016, thickness, depth * 2);
  b.add('box', oak, 0, 2.764, -.063, side % 2 ? w + .15 : w - .144, .072, .296);
  for (const sign of sides) {
    b.add('box', nut, sign * (w / 2 + .04), 1.387, -.028, .179, 2.774, .213);
    b.add('box', oak, sign * (w / 2 - .044), 1.375, .07, .076, 2.75, .042);
    b.add('box', brass, sign * (w / 2 - .046), .825, .074, .089, .079, .061);
  }
  if (bays) {
    for (const [i, bay] of bays.entries()) {
      const x = -(bay.x - root.position.x) * Math.cos(yaw) + (bay.z - root.position.z) * Math.sin(yaw);
      if (bay.kind === 'door') { if (!open) doorway(b, light, theme, d.lamps, x); }
      else if (bay.kind === 'window') {
        windowBay(b, light, x, 2.15, theme, seed + i, d.awning, side === 2, undefined, false,root);
        if ((seed + i) % 2) greenery(b, x + .18, .944, .155, .234);
      } else if (i === 0 && side === 1) clock(b, x, 1.9);
      else if ((seed + i) % 3 === 0) {
        b.add('box', nut, x, 1.72, .046, 1.78, 1.194, .09);
        b.add('box', ivory, x, 1.72, .103, 1.694, 1.10, .025);
        vista(b, x, 1.72, .119, 1.54, .943, seed + i);
      }
    }
  } else if (!side && level && hasStairs(d)) windowBay(b,light,0,2.15,theme,seed,d.awning,false,options,false,root);
  else if (!side && !open) doorway(b, light, theme, d.lamps);
  else if (side === 2 || side === 3) {
    const windows = Math.max(1, Math.min(d.windows, Math.floor(w / 1.75)));
    const bay = w / windows;
    for (let i = 0; i < windows; i++) {
      const x = (i + .5) * bay - w / 2;
      const accent = accentBay(d, level, side, seed + i);
      windowBay(b, light, x, Math.min(2.15, bay - .56), theme, seed + i, d.awning,
        side === 2 && seed % windows === i, options, accent,root);
      if (!accent && options?.curtain !== 3 && (seed + i) % 2) greenery(b, x + .18, .944, .155, .234);
    }
  } else if (side === 1) {
    const frame = Math.min(2.15, w * .405);
    const x = -.13 * w;
    b.add('box', nut, x, 1.721, .046, frame + .157, 1.305, .094);
    b.add('box', ivory, x, 1.721, .103, frame + .056, 1.207, .025);
    if (d.kind === 'atelier') {
      b.add('box', slate, x, 1.721, .126, frame, 1.151, .021);
      for (let i = -4; i <= 4; i++) {
        b.add('box', pine, x + i * frame / 10, 1.721, .142, .013, 1.15, .008);
        b.add('box', pine, x, 1.721 + i * .11, .142, frame, .013, .008);
      }
      for (const s of sides) {
        b.limb([x, 2.08, .165], [x + s * frame * .387, 1.786, .165], .042, ivory, 'box');
        b.add('box', ivory, x + s * frame * .308, 1.616, .163, .025, .376, .023);
      }
      b.add('box', ivory, x, 1.421, .163, frame * .701, .024, .018);
    } else vista(b, x, 1.721, .119, frame, 1.151, seed);
    clock(b, w * .287, 1.912);
  }
  if (d.lamps && side !== 2 && side !== 3) {
    for (const s of sides) {
      const x = s * (w / 2 - .333);
      b.add('box', slate, x, 2.09, .086, .239, .509, .15);
      light.add(soft, 0xffdd86, x, 2.09, .171, .176, .394, .117);
      for (const t of sides) b.add('box', brass, x, 2.09 + t * .203, .157, .227, .05, .165);
    }
  }
  // Recess mouldings and the window sill into the panel itself. A tall
  // shelf can sit flush at the placement boundary without trim jutting through.
  for (const mesh of [mount(root, b), mount(root, light, true)]) {
    if (!mesh) continue;
    mesh.scale.z = .48;
    mesh.position.z = -.129;
  }
  return root;
}

function floorBoards(b: PaintedBatch, level: number, seed: number,
                     cx: number, cz: number, w: number, depth: number) {
  const boards = floorBoardsByStyle[level];
  const rows = Math.round(depth / .325), spacing = depth / rows;
  for (let j = 0; j < rows; j++) {
    const z = cz - depth / 2 + (j + .5) * spacing;
    let x = cx - w / 2;
    for (let i = 0; x < cx + w / 2; i++) {
      const length = Math.min(i ? 2.36 : 1.13 + ((seed + j * 23) % 11) * .116, cx + w / 2 - x);
      const center = x + length / 2, n = (seed + i * 17 + j * 31) % 7;
      if (length > .009)
        b.add('box', boards[n % 4], center, -.0302, z, length - .008, .058, spacing - .008);
      if (length > .6) {
        for (const sign of sides)
          b.add('box', boards[(n + 1) % 4], center + sign * length * .11, -.00125, z + sign * spacing * .273,
            length * .46, .0025, .013 + .004 * (n % 3));
      }
      x += length;
    }
  }
}

export function buildInterior(d: StudioDesign, level: number, open = false) {
  const room = d.outline ? polygonInterior(d, open, level) : builtRoom(d, level, open);
  if (hasStairs(d)) room.add(buildStairModel(d, level));
  if(d.dividers?.length)addDividers(room,d,level);
  finishRooms(room,d,level);
  if(d.hangings?.length){
    const walls=hangingWalls(d,level);
    const panels=room.children.filter(o=>o.userData.wall!==undefined);
    for(const h of d.hangings){
      if(h.level!==level)continue;
      const run=walls.find(w=>w.edge===h.edge);
      if(!run)continue;
      const {point,yaw}=hanger(run,h);
      const p=point(h.edge<0?.069:.02);
      const item=new T.Group(),b=new PaintedBatch(),lit=new PaintedBatch();
      item.name='hanging-'+h.kind;
      if(h.kind==='dial')clock(b,0,0);
      if(h.kind==='view'){
        b.add(bevel,nut,0,0,.025,1.04,.72,.06);
        b.add('box',ivory,0,0,.059,.974,.65,.012);
        vista(b,0,0,.069,.89,.56,d.seed+h.at,true);
      }
      if(h.kind==='sconce'){
        const beam=h.beam??standard;
        b.add(bevel,slate,0,0,.04,.287,.51,.09);
        (beam.power?lit:b).add(soft,beam.power?tones[beam.tone].rgb:0x74675c,0,0,.11,.223,.382,.126);
        for(const sign of sides)b.add(bevel,brass,0,.213*sign,.099,.314,.057,.173);
        b.add('box',pine,0,0,.174,.029,.41,.018);
      }
      mount(item,b);mount(item,lit,true);
      item.position.set(p.x,h.height/10,p.z);
      item.rotation.y=yaw;
      // Parent exterior objects to the actual cutaway, including oblique walls.
      const parent=h.edge<0?room:panels[h.edge];
      if(!parent)continue;
      if(parent!==room){
        item.position.sub(parent.position).applyQuaternion(parent.quaternion.clone().invert());
        item.rotation.y=yaw-parent.rotation.y;
      }
      parent.add(item);
    }
  }
  return room;
}
function builtRoom(d: StudioDesign, level: number, open: boolean) {
  const root = new T.Group();
  root.name = 'studio-room-' + level;
  const b = new PaintedBatch(), w = d.width, depth = d.depth;
  const cut = d.kitPlan?.cut;
  // Split the plinth and boards along the return wall. Extend each plinth
  // layer outside the wall only, without stacking coplanar boxes at the join.
  const wideDepth = depth - (cut?.depth ?? 0);
  const wideZ = cut ? -Math.sign(cut.z) * cut.depth / 2 : 0;
  const wingX = cut ? -Math.sign(cut.x) * cut.width / 2 : 0;
  const upstairs = level === 1 && hasStairs(d);
  function plate(color: number, height: number, thickness: number, pad: number) {
    if (upstairs) {
      for (const p of upperPanels(d,pad/2)) b.add('box',color,p.x,height,p.z,p.w,thickness,p.d);
      return;
    }
    b.add('box', color, 0, height, wideZ, w + pad, thickness, wideDepth + pad);
    if (cut) b.add('box', color, wingX, height, cut.z + Math.sign(cut.z) * pad / 2,
      w - cut.width + pad, thickness, cut.depth);
  }
  plate(nut, -.204, .292, .481);
  plate(oak, -.103, .092, .506);
  plate(brass, -.283, .025, .49);
  plate(cedar, -.032, .054, .432);
  if (upstairs) {
    for (const p of upperPanels(d)) floorBoards(b,d.floorStyle ?? level,d.seed,p.x,p.z,p.w,p.d);
  } else floorBoards(b, d.floorStyle ?? level, d.seed, 0, wideZ, w, wideDepth);
  if (cut) floorBoards(b, d.floorStyle ?? level, d.seed + 71, wingX, cut.z, w - cut.width, cut.depth);
  const floor = mount(root, b)!;
  floor.name = 'floor';
  // Darken the wall joins and cast a soft, warm window pool across the planks.
  const { position, color } = floor.geometry.attributes;
  for (let i = 0; i < color.count; i++) {
    if (position.getY(i) < -.06) continue;
    const x = position.getX(i), z = position.getZ(i);
    const recess = cut ? Math.hypot(Math.max(0, Math.abs(x - cut.x) - cut.width / 2),
      Math.max(0, Math.abs(z - cut.z) - cut.depth / 2)) : Infinity;
    const edge = Math.min(w / 2 - Math.abs(x), depth / 2 - Math.abs(z), recess);
    const shade = .66 + .34 * Math.min(1, Math.max(0, edge) / .52);
    const sun = .47 * Math.exp(-((x + .29 * w) ** 2 + (z + depth * .246) ** 2) / 2.24);
    color.setXYZ(i, color.getX(i) * (shade + sun), color.getY(i) * (shade + sun * .91),
      color.getZ(i) * (shade + sun * .55));
  }
  if (d.kitPlan) {
    // Six straight walls for any L. Keep actual window and entrance positions
    // without adding a new mesh and overlapping mouldings for each kit tile.
    const runs = new Map<string, RoomBay[]>();
    for (const bay of d.kitPlan.bays) {
      const key = bay.side + ':' + (bay.side % 2 ? bay.x : bay.z);
      if (!runs.has(key)) runs.set(key, []);
      runs.get(key)!.push(bay);
    }
    for (const bays of runs.values()) {
      if (open && bays.some(b => b.kind === 'door')) {
        // An entrance may sit off-centre or on the recessed return.
        for (const b of bays) root.add(panel(d, level, b.side, b.kind === 'door', [b]));
      } else root.add(panel(d, level, bays[0].side, false, bays));
    }
  } else {
    for (let i = 0; i < 4; i++) root.add(panel(d, level, i, open && i === 0 && level === 0));
  }
  return root;
}

function legs(b: PaintedBatch, width: number, depth: number, h: number, size: number, color = nut) {
  for (const i of sides) for (const j of sides) {
    const x = i * (width / 2 - size), z = j * (depth / 2 - size);
    b.add('box', color, x, h / 2, z, size, h, size);
    b.add('box', brass, x, .046, z, size + .007, .04, size + .007);
  }
}

function bed(b: PaintedBatch) {
  legs(b, 1.48, 1.92, .246, .106);
  b.add(bevel, nut, 0, .25, 0, 1.472, .216, 1.946);
  b.add(bevel, oak, 0, .701, -.924, 1.493, .766, .151);
  for (let i = -3; i <= 3; i++) b.add(soft, i % 2 ? cedar : birch, i * .191, .787, -.843, .166, .42, .069);
  b.add(soft, ivory, 0, .438, .052, 1.373, .236, 1.766);
  b.add(soft, cream, 0, .664, -.588, .957, .208, .429, 0, .117);
  b.add(soft, pine, 0, .581, .284, 1.482, .193, 1.352);
  b.add(soft, sage, 0, .633, .252, 1.491, .166, 1.266);
  b.add(soft, ivory, 0, .672, -.281, 1.485, .132, .219);
  for (let i = -2; i <= 2; i++) {
    for (let j = 0; j < 3; j++) {
      const c = (i + j) % 2 ? 0x4a837e : 0x8ebdb0;
      b.add(bevel, c, i * .226, .716, .04 + j * .255, .21, .014, .24);
      if ((i + j) % 2) b.add('box', ivory, i * .226, .727, .04 + j * .255, .084, .011, .084, quarter / 2);
    }
  }
  b.add(bevel, oak, 0, .393, .939, 1.496, .238, .116);
}

function sofa(b: PaintedBatch) {
  legs(b, 1.844, .913, .22, .107);
  b.add(bevel, nut, 0, .207, .038, 1.885, .141, .819);
  b.add(soft, pine, 0, .326, 0, 1.98, .25, .909);
  b.add(soft, pine, 0, .71, -.37, 1.934, .828, .235);
  for (const s of sides) {
    b.add(soft, 0x4d9587, s * .879, .566, .037, .235, .524, .886);
    b.add(soft, 0x7db8a4, s * .38, .492, .089, .744, .221, .779);
    b.add(soft, 0x5ca18e, s * .397, .829, -.228, .784, .626, .229, 0, -.122);
    for (const j of sides) b.add(leaf, pine, s * .382 + j * .141, .859, -.115, .044, .044, .025);
    b.add(soft, s === 1 ? amber : coral, s * .563, .798, .028, .39, .406, .188, -.264 * s, -.199, -.254 * s);
    b.add(leaf, ivory, s * .551, .789, .124, .064, .064, .036);
  }
}

function desk(b: PaintedBatch, drafting: boolean,bare=false) {
  const h = drafting ? .813 : .491, depth = drafting ? .75 : 1;
  legs(b, 1.458, depth, h, .091);
  b.add(bevel, cedar, 0, h - .084, 0, 1.343, .16, depth - .097);
  b.add(bevel, oak, 0, h, 0, 1.495, .092, depth - .003);
  for (let j = -1; j <= 1; j++)
    b.add('box', j ? 0xe4a15e : 0xeaaa64, 0, h + .047, j * (depth - .06) / 3,
      1.395, .012, (depth - .06) / 3 - .006);
  if(bare)return;
  if (drafting) {
    b.add('box', pine, -.143, h + .06, .014, .793, .009, .488, -.094);
    for (let i = -2; i <= 2; i++)
      b.add('box', sage, -.143, h + .068, .014 + i * .081, .734, .005, .009);
    b.add('box', ivory, -.136, h + .071, -.012, .284, .008, .19, .143);
    b.add('round', cream, -.538, h + .133, 0, .136, .486, .136, -.094, quarter);
    b.add('round', slate, .513, h + .166, -.159, .161, .222, .161);
    for (let i = 0; i < 4; i++)
      b.add('hex', spine[i], .483 + i * .023, h + .312, -.151, .026, .292, .026, 0, 0, .27 - i * .164);
  } else {
    b.add(bevel, nut, -.164, h + .077, 0, .731, .053, .508);
    b.add(leaf, ivory, -.247, h + .226, -.036, .312, .25, .301);
    b.add('round', pine, -.247, h + .349, -.036, .194, .032, .194);
    b.add(leaf, brass, -.247, h + .383, -.036, .073, .055, .073);
    b.add(loop, pine, -.394, h + .267, -.036, .166, .176, .156);
    b.limb([-.153, h + .216, -.036], [-.024, h + .326, -.036], .102, ivory);
    b.add('round', coral, .043, h + .163, .123, .161, .119, .161);
    b.add('round', nut, .043, h + .224, .123, .133, .009, .133);
    greenery(b, .447, h + .057, -.129, .369);
  }
}

function chair(b: PaintedBatch) {
  legs(b, .73, .734, .451, .072, cedar);
  b.add(bevel, oak, 0, .469, 0, .712, .087, .705);
  b.add(soft, amber, 0, .558, .051, .628, .108, .531);
  for (const s of sides) b.add('round', cedar, s * .286, .814, -.316, .071, .642, .071);
  for (let i = -2; i <= 2; i++) b.add('round', oak, .093 * i, .807, -.316, .035, .561, .035);
  b.add(bevel, oak, 0, 1.104, -.316, .714, .141, .094);
}

function cupboard(b: PaintedBatch, books: boolean,bare=false) {
  const h = books ? 1.951 : .884, d = books ? .5 : .75;
  legs(b, 1.482, d, .195, .092);
  b.add('box', nut, 0, h / 2 + .076, .038 - d / 2, 1.444, h - .146, .064);
  for (const s of sides) b.add('box', oak, s * .682, h / 2 + .07, 0, .082, h - .142, d - .048);
  for (const y of [.169, h]) b.add(bevel, cedar, 0, y, 0, 1.493, .104, d - .005);
  if (books) {
    for (let j = 0; j < 4; j++) {
      const y = .224 + .439 * j;
      if (j) b.add('box', oak, 0, y - .033, 0, 1.343, .062, .455);
      for (let i = 0; i < 12; i++) {
        const height = .205 + .028 * ((i * 9 + j * 8) % 6), x = -.578 + .103 * i;
        if (j === 2 && i < 4) continue;
        if (j === 1 && i > 7) continue;
        b.add('box', spine[(i + 3 * j) % spine.length], x, y + height / 2, .016, .098, height, .318);
        b.add('box', birch, x, y + .069, .177, .096, .02, .009);
      }
      if (j === 2) greenery(b, -.407, y, .051, .234);
      if (j === 1) {
        b.add(bevel, 0xd7ba81, .419, y + .146, .022, .392, .292, .344);
        b.add('box', brass, .419, y + .176, .2, .132, .069, .016);
        b.add('box', nut, .419, y + .176, .211, .102, .031, .014);
      }
    }
  } else {
    b.add('box', nut, 0, .522, 0, 1.301, .671, .557);
    for (const s of sides) for (let i = 0; i < 2; i++) {
      b.add(bevel, i ? sage : pine, s * .323, .367 + i * .305, .309, .622, .283, .064);
      b.add('box', brass, s * .323, .371 + i * .305, .354, .166, .041, .03);
    }
    if(bare)return;
    greenery(b, -.413, h + .053, -.064, .519);
    for (let j = 0; j < 4; j++) {
      b.add('round', j % 2 ? ivory : sage, .364, h + .074 + .047 * j, -.054, .388, .045, .388);
    }
  }
}

function stove(b: PaintedBatch, light: PaintedBatch) {
  legs(b, .894, .674, .243, .107, ink);
  b.add(bevel, slate, 0, .612, 0, .934, .829, .646);
  for (const h of [.245, 1.018]) b.add(bevel, ink, 0, h, 0, .995, .085, .701);
  b.add(bevel, brass, 0, .634, .326, .731, .624, .04);
  b.add(bevel, ink, 0, .634, .344, .674, .568, .029);
  for (let i = -2; i <= 2; i++) {
    const height = .184 + .052 * (2 - Math.abs(i));
    light.add('spire', i % 2 ? 0xff8a30 : 0xffd064, i * .102, .423 + height / 2, .362, .165, height, .018);
  }
  for (const i of sides) b.add('box', ink, i * .139, .613, .371, .027, .488, .008);
  b.add('round', slate, 0, 1.619, -.165, .286, 1.166, .286);
  for (const h of [1.1, 1.662, 2.197]) b.add('round', ink, 0, h, -.165, .332, .077, .332);
}

function gramophone(b: PaintedBatch) {
  legs(b, .73, .493, .4, .064);
  b.add(bevel, cedar, 0, .469, 0, .742, .239, .481);
  b.add('box', slate, -.095, .477, .238, .403, .124, .017);
  for (let i = -4; i <= 4; i++) b.add('box', oak, -.095 + i * .041, .477, .248, .015, .138, .004);
  b.add('round', brass, .241, .477, .224, .089, .051, .089, 0, quarter);
  b.add('round', ink, -.071, .606, 0, .447, .039, .447);
  b.add('round', coral, -.071, .632, 0, .149, .013, .149);
  b.add('round', brass, -.071, .654, 0, .041, .038, .041);
  b.limb([.231, .592, -.143], [.231, .711, -.143], .037, brass, 'round');
  b.limb([.231, .711, -.143], [.064, .655, .091], .026, ivory, 'round');
}

const weaves = [
  [pine, coral, sage, ivory],
  [0x973f36, 0xf59e66, 0xda7049, 0xffe8b3],
  [0x263967, 0x699ebb, 0x477694, 0xe3f4dd],
  [0xd39130, 0x784936, 0xb47737, 0xfff1ca],
];

function carpet(b: PaintedBatch, rug = 0) {
  const [field, border, knot, thread] = weaves[rug];
  b.add(bevel, field, 0, .011, 0, 2.32, .022, 1.496);
  b.add('box', thread, 0, .024, 0, 2.209, .005, 1.377);
  b.add('box', border, 0, .029, 0, 2.158, .006, 1.326);
  b.add('box', field, 0, .034, 0, 1.884, .006, 1.09);
  for (const s of sides) {
    for (let i = -12; i <= 12; i++)
      b.add('box', i % 2 ? thread : birch, s * 1.194, .012, .056 * i, .111, .019, .035);
    for (let i = -6; i <= 6; i++)
      b.add('box', birch, i * .146, .034, s * .608, .059, .005, .059, quarter / 2);
  }
  for (let i = -1; i <= 1; i++) {
    const size = i ? .401 : .661;
    for (const [j, c] of [thread, knot, field, brass].entries())
      b.add('box', c, i * .61, .039 + j * .004, 0, size * (1 - j * .235), .004, size * (1 - j * .235), quarter / 2);
  }
}

export function mealBowl() {
  const root = new T.Group(), b = new PaintedBatch();
  root.name = 'meal-bowl';
  b.add('round', pine, 0, .029, 0, .16, .058, .16);
  b.add('round', slate, 0, .071, 0, .228, .058, .228);
  b.add('round', brass, 0, .104, 0, .239, .014, .239);
  b.add(soft, ivory, 0, .117, 0, .201, .04, .195);
  for (const side of sides) {
    b.add(soft, 0xe59a39, side*.041, .142, .006, .058, .025, .07);
    b.add(leaf, pine, .009, .148, .025*side, .041, .027, .071, 0, side*.5);
  }
  mount(root,b);
  return root;
}

function tabletop(obj:Ornament){
 const root=new T.Group(), b=new PaintedBatch(),lit=new PaintedBatch();
 root.name='top-'+obj.kind;
 if(obj.kind==='fern')greenery(b,0,0,0,.34);
 if(obj.kind==='books'){
   for(let i=0;i<3;i++){
     const h=.027+.056*i,c=[pine,coral,slate][i];
     b.add(bevel,c,0,h,0,.39,.055,.275,(i-1)*.065);
     b.add('box',ivory,0,h,.012,.38,.033,.267,(i-1)*.065);
   }
   b.add('box',brass,0,.169,0,.14,.006,.076,.065);
   b.add('box',coral,.119,.125,.155,.034,.013,.065);
 }
 if(obj.kind==='cup'){
   b.add('round',pine,-.025,.095,0,.168,.18,.168);
   b.add('round',ivory,-.025,.186,0,.174,.018,.174);
   b.add('round',nut,-.025,.196,0,.14,.006,.14);
   b.add(loop,brass,.065,.106,0,.122,.126,.15);
 }
 if(obj.kind==='crystal'){
   b.add('hex',slate,0,.036,0,.286,.072,.265);
   for(const i of sides)b.add('bud',i<0?pine:0x69d9ca,.069*i,.17,0,.133,.3,.145,0,.21,-.25*i);
   b.add('bud',0x97ece1,0,.256,0,.152,.402,.14,.43,.15);
 }
 if(obj.kind==='lantern'){
   const beam=obj.beam??standard;
   b.add('round',pine,0,.032,0,.24,.064,.24);
   b.add('round',brass,0,.22,0,.041,.37,.041);
   b.add('round',nut,0,.55,0,.08,.061,.08);
   (beam.power?lit:b).add(shade,beam.power?tones[beam.tone].rgb:0x88766a,0,.429,0,.328,.22,.328);
   b.add('round',brass,0,.321,0,.332,.022,.332);
 }
 mount(root,b);mount(root,lit,true);
 root.rotation.y=obj.turn*quarter;
 return root;
}
export function buildFurniture(k: FurnitureKind, decor?: Decor, level = 0,f?:Furnishing) {
  const root = new T.Group(), b = new PaintedBatch(), light = new PaintedBatch();
  const { w, d } = furniture[k];
  root.name = 'studio-' + k;
  switch (k) {
    case 'bed': bed(b); break;
    case 'bench':
      legs(b, 1.39, .64, .342, .087);
      b.add(bevel, oak, 0, .341, 0, 1.5, .105, .75);
      b.add('box', brass, 0, .295, .351, 1.38, .024, .035);
      for (const s of sides) {
        b.add(soft, sage, s*.36, .475, 0, .71, .199, .71);
        b.add('box', ivory, s*.508, .477, .35, .085, .124, .016);
        b.add(leaf, pine, s*.36, .57, 0, .05, .022, .05);
      }
      break;
    case 'console':
      legs(b, 1.39, .646, .782, .068, pine);
      b.add(bevel, birch, 0, .812, 0, 1.5, .108, .75);
      b.add('box', brass, 0, .765, 0, 1.48, .038, .731);
      b.add('box', oak, 0, .194, -.25, 1.32, .058, .091);
      for (const s of sides) {
        b.add(bevel, pine, s*.3, .675, 0, .591, .162, .649);
        b.add(bevel, brass, s*.3, .681, .34, .175, .032, .047);
      }
      break;
    case 'hutch':
      legs(b, 1.384, .64, .216, .096);
      b.add(bevel, nut, 0, .956, -.015, 1.44, 1.57, .68);
      b.add(bevel, oak, 0, 1.766, 0, 1.5, .096, .75);
      b.add('box', brass, 0, 1.707, 0, 1.454, .022, .702);
      for (const s of sides) {
        b.add(bevel, pine, s*.344, .952, .303, .675, 1.456, .076);
        b.add('box', sage, s*.344, 1.328, .34, .571, .549, .017);
        for (let j=-2;j<=2;j++) b.add('box', pine, s*.344+j*.109, 1.328, .356, .035, .565, .023);
        b.add(bevel, brass, s*.069, .894, .354, .037, .183, .039);
        b.add('box', oak, s*.344, .358, .34, .534, .12, .02);
      }
      break;
    case 'sofa': sofa(b); break;
    case 'table': desk(b, false,!!f?.surface); break;
    case 'chair': chair(b); break;
    case 'shelf': cupboard(b, true); break;
    case 'plant': greenery(b, 0, 0, 0, .667); break;
    case 'lamp':
      b.add('round', slate, 0, .05, 0, .442, .1, .442);
      b.add('round', brass, 0, .863, 0, .046, 1.663, .046);
      b.add(leaf, brass, 0, 1.444, 0, .148, .169, .148);
      light.add(shade, f?.beam?tones[f.beam.tone].rgb:0xffde8e, 0, 1.649, 0, .491, .395, .491);
      for (const [y, size] of [[1.467, .491], [1.836, .306]])
        b.add('round', brass, 0, y, 0, size, .035, size);
      break;
    case 'rug': carpet(b, (level ? decor?.upper : decor?.lower)?.rug); break;
    case 'desk': desk(b, true,!!f?.surface); break;
    case 'heater':
      b.add('round',slate,0,.09,0,.61,.18,.61);
      b.add('round',ivory,0,.81,0,.63,1.36,.63);
      b.add(leaf,cream,0,1.47,0,.63,.27,.63);
      for (const y of [.24,1.34]) b.add('round',pine,0,y,0,.65,.102,.65);
      for (const x of [-.17,.17]){
        b.add('round',brass,x,.32,.283,.041,.51,.041);
        b.add('round',x>0?coral:sage,x,.49,.283,.082,.08,.082);
      }
      b.add(bevel,slate,0,.98,.307,.276,.35,.068);
      b.add('box',sage,0,1.04,.344,.205,.095,.01);
      b.add('round',brass,0,1.224,.302,.209,.075,.209,0,quarter);
      b.add('round',cream,0,1.224,.343,.16,.012,.16,0,quarter);
      b.add('box',coral,.018,1.243,.353,.016,.079,.009,0,0,-.748);
      for(const side of sides) {
        b.add('box',slate,.173*side,.73,.272,.057,.465,.04);
        for(const y of [.61,.79]) b.add('hex',brass,.173*side,y,.304,.069,.028,.069,0,quarter);
      }
      b.add('round',brass,0,.90,.343,.082,.042,.082,0,quarter);
      break;
    case 'sink':
      b.add(bevel, pine, 0,.38,0,.9,.76,.64);
      for(const s of sides){
        b.add(bevel, sage,s*.214,.42,.32,.406,.59,.04);
        b.add('round',brass,s*.072,.55,.351,.04,.1,.04);
        b.add('round',s<0?coral:pine,s*.16,.88,-.245,.085,.088,.085);
      }
      b.add(bevel,cream,0,.8,0,1,.12,.74);
      // Soap dispenser, porcelain tray and a striped towel within the footprint.
      b.add(bevel,ivory,.379,.878,.07,.152,.037,.253);
      b.add(soft,coral,.379,.912,.059,.116,.052,.181);
      b.add(soft,pine,-.397,.953,-.213,.132,.205,.121);
      b.add('box',brass,-.376,1.08,-.213,.101,.053,.039);
      b.add(bevel,cream,-.252,.376,.354,.246,.399,.031);
      for(const y of [.23,.267]) b.add('box',pine,-.252,y,.371,.236,.017,.006);
      b.add('round',sage,0,.865,.055,.68,.018,.43);
      b.add('round',slate,0,.88,.055,.076,.016,.076);
      b.add('round',brass,0,.97,-.25,.054,.26,.054);
      b.add(bevel,brass,0,1.09,-.13,.06,.06,.29);
      break;
    case 'shower':
      b.add(bevel,ivory,0,.064,0,.99,.128,.99);
      b.add('box',sage,0,.13,0,.86,.02,.86);
      b.add('round',slate,.26,.148,.26,.16,.018,.16);
      b.add(bevel,pine,0,1.08,-.45,.97,2,.065);
      for(const s of sides) {
        b.add('round',brass,s*.46,1.07,.43,.04,2.07,.04);
        b.add('box',brass,s*.46,2.08,0,.045,.05,.92);
        b.add('round',brass,s*.08,1.05,-.33,.074,.09,.074);
      }
      b.add('box',brass,0,2.08,.43,.96,.05,.045);
      for(let j=0;j<6;j++){
        const x=-.425+.061*j,z=.4+.025*(j%2);
        b.add('round',j%2?sage:ivory,x,1.17,z,.092,1.77,.087);
        b.add('round',pine,x,.47,z,.095,.09,.09);
      }
      b.add('round',brass,0,1.43,-.356,.046,1.09,.046);
      b.add('box',brass,0,1.95,-.175,.055,.058,.41);
      b.add('round',cream,0,1.91,0,.32,.058,.32);
      b.add('round',slate,0,1.879,0,.27,.016,.27);
      b.add(bevel,brass,.288,1.248,-.312,.295,.046,.215);
      for(const side of sides) {
        const x=.288+.062*side;
        b.add(soft,side>0?ivory:coral,x,1.37,-.314,.091,.2,.105);
        b.add('round',slate,x,1.49,-.314,.061,.039,.061);
      }
      for(let i=0;i<5;i++) b.add('box',ivory,.26,.16,.209+.026*i,.1,.009,.009);
      break;
    case 'wc':
      b.add(bevel,ivory,0,.428,-.33,.62,.85,.29);
      b.add(bevel,pine,0,.855,-.33,.65,.057,.32);
      b.add('round',brass,0,.89,-.33,.105,.032,.105);
      b.add('round',cream,0,.225,.07,.46,.45,.64);
      b.add(leaf,ivory,0,.35,.09,.657,.366,.76);
      b.add('round',pine,0,.49,.1,.65,.075,.76);
      b.add(bevel,sage,0,.536,.1,.59,.052,.69);
      break;
    case 'stove': stove(b, light); break;
    case 'cabinet': cupboard(b, false,!!f?.surface); break;
    case 'radio': gramophone(b); break;
  }
  mount(root, b);
  mount(root, light, true);
  if(f?.surface)for(const obj of f.surface){
    const top=tabletop(obj);
    top.position.set(obj.u/20,topOf(f)!.y,obj.v/20);
    root.add(top);
  }
  if (k !== 'rug') shadow(root, w, d);
  return root;
}
