import { describe, expect, it } from 'vitest';
import { Raycaster, Vector3 } from 'three';
import { parts, type KitAction, type Level } from '../src/recovery/sim/architecture';
import { stairRise } from '../src/recovery/sim/stairLayout';
import { newHomestead, type HomesteadState } from '../src/recovery/sim/homestead';
import { KitEditor, kitPalette } from '../src/recovery/view/KitEditor';
import type { HomesteadScene } from '../src/recovery/world/HomesteadScene';

function setup(h = newHomestead()) {
  const feet = new Vector3(66, 0, 32),
    cursor = new Vector3();
  const node = (dataset = {}) => ({
    dataset,
    textContent: '',
    disabled: false,
    pressed: false,
    classList: { toggle() {} },
    setAttribute(k: string, v: string) {
      if (k === 'aria-pressed') this.pressed = v === 'true';
    },
  });
  const levels = [node({ level: '0' }), node({ level: '1' })],
    buttons = parts.map((part) => node({ part }));
  const elements = new Map<string, ReturnType<typeof node>>();
  const query = (k: string) => {
    if (!elements.has(k)) elements.set(k, node());
    return elements.get(k)!;
  };
  const panel = {
    querySelector: query,
    querySelectorAll: (selector: string) => (selector === '[data-level]' ? levels : buttons),
  };
  const scene = {
    preview: undefined as KitAction | undefined,
    hit: undefined as KitAction | undefined,
    surface: undefined as Vector3 | undefined,
    blocked: [] as number[],
    pickKit(_ray: Raycaster, level: Level, point: Vector3) {
      if (this.hit?.level !== level) return;
      if (this.surface) point.copy(this.surface);
      return this.hit;
    },
    previewKit(op: KitAction) {
      this.preview = op;
    },
    clearPreview() {
      this.preview = undefined;
    },
    probe() {
      return { at: { x: 66, y: 0, z: 27, turn: 0 }, reason: '' };
    },
    kitObstruction(_h: HomesteadState, op: KitAction) {
      return op.kind === 'stairs' && this.blocked.includes(op.at.turn) ? '外梯落脚处不平' : '';
    },
  };
  const warnings: string[] = [];
  const editor = new KitEditor(
    panel as unknown as HTMLElement,
    scene as unknown as HomesteadScene,
    feet,
    cursor,
    () => h,
    () => editor.paint(),
    (msg) => warnings.push(msg),
  );
  const install = (...numbers: number[]) => {
    for (const digit of numbers) {
      editor.number(digit - 1);
      editor.commit();
      expect(warnings).toEqual([]);
    }
  };
  editor.begin();
  editor.paint();
  return { editor, h, scene, warnings, install, levels, buttons, query, cursor, feet };
}

describe('House editor', () => {
  it('preserves the S5 shortcuts and fits a two-storey house in the starter kit', () => {
    expect([...kitPalette.matchAll(/data-part="(\w+)"/g)].map((m) => m[1])).toEqual([
      'base',
      'wall',
      'door',
      'window',
      'roof',
      'terrace',
      'stairs',
    ]);
    const { install, h, levels, buttons, scene, editor, query, feet } = setup();
    install(1, 3, 2, 6);
    expect(query('.field-prompt small').textContent).toContain('7');
    install(7);
    expect(h.tiles?.[0]).toMatchObject({ sides: ['door', null, 'wall', null], roof: 'terrace', stairs: 2 });
    expect(h.tiles?.[0].upper).toBeUndefined();
    expect(h.cargo.wood).toBe(4);
    expect(levels.map((b) => b.pressed)).toEqual([false, true]);
    expect(buttons[2].pressed).toBe(true);
    expect(scene.preview).toMatchObject({ kind: 'door', level: 1, at: { y: 0, turn: 2 } });
    expect(editor.aimHeight).toBeCloseTo(stairRise);
    feet.y = stairRise;
    expect(editor.aimHeight).toBeCloseTo(0);
    install(3, 2, 5);
    expect(h.tiles?.[0].upper).toMatchObject({ sides: ['wall', null, 'door', null], roof: 'roof' });
    expect(h.cargo).toMatchObject({ wood: 0, metal: 1, brick: 1 });
    expect(query('.field-prompt small').textContent).toContain('已封顶');
  });

  it('rejects floating parts and can reopen an S5 terrace to add stairs', () => {
    const { install, editor, warnings, h, query } = setup();
    install(1, 3, 2);
    const stock = { ...h.cargo };
    editor.toggleLevel();
    editor.commit();
    expect(h.cargo).toEqual(stock);
    expect(warnings.at(-1)).toContain('露台');
    expect(query('.field-prompt small').textContent).toContain('按 B');
    warnings.length = 0;
    editor.setLevel(0);
    install(6);
    const loaded = setup(JSON.parse(JSON.stringify(h)));
    loaded.editor.toggleLevel();
    loaded.editor.commit();
    expect(loaded.warnings.at(-1)).toContain('楼梯');
    loaded.warnings.length = 0;
    loaded.install(7, 3, 2, 6);
    expect(loaded.h.tiles?.[0].upper?.roof).toBe('terrace');
  });

  it('explains how to convert a pitched S5 roof, with enough returned materials to finish', () => {
    const old = setup();
    old.install(1, 3, 2, 5);
    const { editor, h, query, install } = setup(JSON.parse(JSON.stringify(old.h)));
    editor.setLevel(1);
    expect(query('.field-prompt small').textContent).toContain('拆下双坡顶');
    editor.setLevel(0);
    editor.toggle();
    editor.commit();
    expect(h.cargo.wood).toBe(7);
    install(6, 7, 3, 2, 5);
    expect(h.cargo.wood).toBe(0);
  });

  it('checks the outer landing when choosing, rotating, pointing and confirming', () => {
    const { install, editor, h, scene, warnings, query, cursor } = setup();
    install(1, 3, 2, 6);
    scene.blocked = [2];
    editor.choose('stairs');
    expect(scene.preview?.at.turn).toBe(1);
    editor.rotate();
    expect(query('[data-do="place"]').disabled).toBe(true);
    editor.rotate();
    cursor.x += 1;
    editor.point(new Raycaster());
    expect(scene.preview?.at.turn).toBe(3);
    expect(query('[data-do="place"]').disabled).toBe(false);
    const before = { ...h.cargo };
    scene.blocked.push(3);
    editor.commit();
    expect(warnings).toEqual(['外梯落脚处不平']);
    expect(h.cargo).toEqual(before);
    expect(h.tiles?.[0].stairs).toBeUndefined();
  });

  it('takes the stair direction from the visible terrace edge, not the ground behind it', () => {
    const { install, h, editor, scene, cursor } = setup();
    install(1, 3, 2, 6);
    editor.choose('stairs');
    const at = h.tiles![0].at;
    scene.hit = { kind: 'terrace', level: 0, at, remove: true };
    scene.surface = new Vector3(at.x + 1.4, stairRise, at.z);
    cursor.set(at.x, 0, at.z - 1.5);
    editor.point(new Raycaster());
    expect(scene.preview).toMatchObject({ kind: 'stairs', level: 0, at: { ...at, turn: 1 } });
  });

  it('cycles removal with R, and does not substitute a keyboard selection for a missed click', () => {
    const { install, h, editor, scene, warnings } = setup();
    install(1, 3, 2, 6, 7, 3, 2, 5);
    editor.toggle();
    expect(scene.preview).toMatchObject({ kind: 'roof', level: 1, remove: true });
    for (const kind of ['door', 'wall', 'roof']) {
      editor.rotate();
      expect(scene.preview).toMatchObject({ kind, level: 1, remove: true });
    }
    editor.point(new Raycaster(), true);
    expect(scene.preview).toBeUndefined();
    editor.commit();
    expect(warnings.at(-1)).toContain('指向');
    expect(h.tiles![0].upper?.roof).toBe('roof');
    expect(h.cargo.wood).toBe(0);
  });

  it('right click and keyboard removal only affect the current storey', () => {
    const { install, editor, h, scene, warnings, levels } = setup();
    install(1, 3, 2, 6, 7);
    const tile = h.tiles![0],
      stock = { ...h.cargo };
    scene.hit = { kind: 'stairs', level: 0, at: { ...tile.at, turn: tile.stairs! }, remove: true };
    editor.point(new Raycaster(), true);
    editor.commit();
    expect(warnings.at(-1)).toContain('本层没有');
    expect(h.cargo).toEqual(stock);
    expect(tile.stairs).toBe(2);
    warnings.length = 0;
    install(3, 2, 5);
    scene.hit = { kind: 'roof', level: 1, at: { ...tile.at, turn: tile.upper!.ridge }, remove: true };
    editor.point(new Raycaster(), true);
    editor.commit();
    expect(tile.upper?.roof).toBeNull();
    expect(tile.roof).toBe('terrace');
    for (let i = 0; i < 2; i++) {
      editor.toggle();
      editor.commit();
    }
    expect(tile.upper).toBeUndefined();
    expect(h.cargo).toEqual(stock);
    editor.toggle();
    editor.toggleLevel();
    expect(levels[0].pressed).toBe(true);
    expect(scene.preview).toMatchObject({ kind: 'stairs', level: 0, remove: true });
    editor.commit();
    expect(tile.stairs).toBeUndefined();
    expect(warnings).toEqual([]);
  });
});
