import { PerspectiveCamera, Raycaster, Scene, Vector2, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { newClimate } from '../src/recovery/sim/climate';
import { verifyConservation } from '../src/recovery/sim/engine';
import { factoryLines, machineAt, verifyFactoryConservation } from '../src/recovery/sim/factory';
import { WORLD_CONFIG } from '../src/recovery/sim/types';
import { createIrrigatedTrial, RecoveryStore, validateSnapshot, type StorageBackend } from '../src/recovery/storage/store';
import { frameFactoryCamera } from '../src/recovery/view/FactoryEditor';
import { FACTORY_TERMINAL } from '../src/recovery/world/FactoryYard';
import { GARDEN_POINTS } from '../src/recovery/world/GardenYard';
import { RecoveryController } from '../src/recovery/world/RecoveryController';

describe('Workshop · 3D plot, dispatch controls and reversible trial', () => {
  let physics: PhysicsWorld;
  let control: RecoveryController;
  let slots: Map<string, string>;
  let backend: StorageBackend;
  let opened: [string?, string?][];

  beforeEach(async () => {
    slots = new Map();
    backend = {
      getItem: (id) => slots.get(id) ?? null,
      setItem: (id, value) => { slots.set(id, value); },
      removeItem: (id) => { slots.delete(id); },
    };
    physics = new PhysicsWorld(new Scene(), {
      onReactionLog() {}, onFloatingNumber() {}, onSound() {}, onSpRefill() {},
    });
    await physics.init();
    opened = [];
    control = new RecoveryController(physics, {
      onOpenBench: (tab, station) => opened.push([tab, station]),
    }, backend);
    control.mount();
  });

  afterEach(() => physics.world.free());

  it('flushes an idle sky between checkpoints on page hide and never replays the same tick', () => {
    control.state.climate = newClimate();
    control.update(0.1, 0.1, true);
    control.saveNow();
    control.update(0.2, 0.2, true);
    control.flushSave();
    const loaded = new RecoveryStore(backend).load().snapshot!;
    expect(loaded.climate?.solar).toBe(3);
    expect(loaded.climate).toEqual(control.state.climate);
    const committed = new Map(slots);
    control.flushSave();
    expect(slots).toEqual(committed);
  });

  for(const mode of ['home','storm'] as const) it('isolates '+mode+' from both save slots and resumes fractional time',()=>{
    control.update(.065,.065,true);
    control.saveNow();
    const before=new Map(slots), original=structuredClone(control.state);
    expect(control.toggleTrial(mode)).toBe(true);
    expect(control.inHomeTrial).toBe(true);
    expect(control.inDeliveryTrial).toBe(false);
    expect(control.state.homestead!.studios).toHaveLength(2);
    for(let i=0;i<120;i++)control.update(.1,.1,true);
    control.saveNow();control.flushSave();
    expect(slots).toEqual(before);
    expect(new RecoveryStore(backend).load().snapshot!.homestead).toEqual(original.homestead);
    expect(control.toggleTrial()).toBe(true);
    expect(control.order).toBeUndefined();
    expect(control.state).toEqual(original);
    expect(control.update(.035,.035,true)).toHaveLength(1);
  });

  it('restores the parked yard and fractional tick, without writing a single trial change', () => {
    control.update(0.065, 0.065, true);
    control.saveNow();
    const original = structuredClone(control.state);
    const before = new Map(slots);
    const transitions: boolean[] = [];
    control.onStateChange = () => transitions.push(control.inTrial);
    expect(control.toggleTrial()).toBe(true);
    expect(control.state.rewards.firstIrrigation).toBe(true);
    expect(control.uiDeployStarterLine(true)).toBe(24);
    for (const action of ['plant', 'water', 'tapMaple'] as const) {
      expect(control.uiEcology(action).ok).toBe(true);
    }
    for (let i = 0; i < 43; i++) control.update(0.1, 0.1, true);
    control.flushSave();
    expect(control.importSaveJson(JSON.stringify(original)).ok).toBe(false);
    expect(control.toggleTrial()).toBe(true);
    expect(transitions).toEqual([true, false]);
    expect(slots).toEqual(before);
    expect(control.state).toEqual(original);
    expect(control.update(0.035, 0.035, true)).toHaveLength(1);
  });

  it('keeps a live eight-route rescue exercise isolated, even during a reserved turn', () => {
    control.saveNow();
    const original = control.state, before = new Map(slots);
    expect(control.toggleTrial('rescue')).toBe(true);
    expect(control.inRescueTrial).toBe(true);
    expect(control.inLineTrial).toBe(true);
    for (let i = 0; i < 55; i++) control.update(.1, .1, true);
    const net = control.state.homestead!.distribution!;
    expect(net.routes).toHaveLength(8);
    expect(net.routes[6].flight).toBeDefined();
    expect(net.nextRegular).toBe(5);
    control.flushSave();
    expect(control.toggleTrial()).toBe(true);
    expect(control.inRescueTrial).toBe(false);
    expect(control.state).toBe(original);
    expect(slots).toEqual(before);
  });

  it('keeps six coordinated routes and their industrial output in the temporary yard', () => {
    control.saveNow();
    const original = control.state, before = new Map(slots);
    expect(control.toggleTrial('lines')).toBe(true);
    expect(control.inLineTrial).toBe(true);
    expect(control.state.homestead!.distribution!.routes.filter((r) => r.flight)).toHaveLength(4);
    for (let i = 0; i < 65; i++) control.update(.1, .1, true);
    expect(control.state.homestead!.distribution!.routes[4].flight).toBeDefined();
    control.flushSave();
    expect(control.toggleTrial()).toBe(true);
    expect(control.state).toBe(original);
    expect(control.inLineTrial).toBe(false);
    expect(slots).toEqual(before);
  });

  it('runs the two-leg delivery preview on independent stock and restores the real world untouched', () => {
    control.saveNow();
    const original = control.state;
    const before = new Map(slots);
    expect(control.toggleTrial(true)).toBe(true);
    expect(control.inDeliveryTrial).toBe(true);
    const net = control.state.homestead!.distribution!;
    expect(net.routes[0].flight).toBeUndefined();
    control.update(0.1, 0.1, true);
    expect(net.routes[0]).toMatchObject({ from: 'depot', flight: { amount: 3 } });
    const firstLeg = net.routes[0].flight!.duration;
    for (let i = 0; i < firstLeg; i++) control.update(0.1, 0.1, true);
    expect(net.routes[0]).toMatchObject({ from: 'post:shore', flight: { amount: 3 }, delivered: 3 });
    for (let i = 0; i < 240; i++) control.update(0.1, 0.1, true);
    expect(net.stores).toEqual({
      depot: { wood: 1 }, 'post:shore': { wood: 3 }, 'post:street': { wood: 6 }, 'post:cloud': { seed: 2 },
    });
    expect(validateSnapshot(control.state).valid).toBe(true);
    control.flushSave();
    expect(control.toggleTrial()).toBe(true);
    expect(control.inDeliveryTrial).toBe(false);
    expect(control.state).toBe(original);
    expect(slots).toEqual(before);
  });

  it('routes F to the approached station, including the terminal just outside the plot', () => {
    control.toggleTrial();
    expect(control.findInteractable(FACTORY_TERMINAL, false)).toBeNull();
    control.performInteract(control.findInteractable(FACTORY_TERMINAL, true));
    for (const point of Object.values(GARDEN_POINTS)) {
      const candidate = control.findInteractable(point, true);
      expect(candidate?.kind).toBe('garden');
      expect(control.performInteract(candidate)).toBe(true);
    }
    expect(opened).toEqual([
      ['factory', undefined], ['garden', 'field'], ['garden', 'maple'], ['garden', 'hive'], ['garden', 'kitchen'],
    ]);
  });

  it('saves line-specific paused WIP and collected goods, including automatic progress after a save', () => {
    expect(control.importSaveJson(JSON.stringify(createIrrigatedTrial())).ok).toBe(true);
    expect(control.uiDeployStarterLine(true)).toBe(24);
    const f = control.state.factory!;
    const advance = (ticks: number) => {
      for (let i = 0; i < ticks; i++) control.update(0.1, 0.1, true);
    };
    advance(320);
    const [north, south] = factoryLines(f);
    expect(north.buffers.fe).toBeGreaterThan(0);
    expect(south.buffers.fe).toBeGreaterThan(0);
    expect(control.uiToggleLine(north.id)).toBe(true);
    advance(121);
    const [held, running] = factoryLines(f);
    expect(held.buffers).toEqual(north.buffers);
    expect(running.buffers.fe).toBeGreaterThan(south.buffers.fe);
    expect(control.uiCollectFactoryOutputs(north.id)).toEqual({
      fe: north.buffers.fe, roadBrick: north.buffers.roadBrick,
    });
    expect(factoryLines(f)[1].buffers).toEqual(running.buffers);
    expect(control.uiLineBrickPress(south.id)).toMatchObject({ ok: true, added: false });
    expect(machineAt(f, 7, 4)?.kind).toBe('brickPress');
    expect(machineAt(f, 7, 10)).toBeUndefined();
    expect(control.uiLineBrickPress(south.id)).toMatchObject({ ok: true, added: true });
    advance(23);
    control.flushSave();
    const loaded = new RecoveryStore(backend).load().snapshot;
    expect(loaded.factory).toEqual(f);
    expect(factoryLines(loaded.factory!)[0].paused).toBe(true);
    expect(verifyConservation(loaded).ok).toBe(true);
    expect(verifyFactoryConservation(loaded.factory!).ok).toBe(true);
    expect(control.uiToggleLine(north.id)).toBe(false);
  });

  it('rejects invalid pastes without changing state and reuses all 24 loans on a fresh plot', () => {
    control.toggleTrial();
    control.uiDeployStarterLine(true);
    const layout = control.uiExportBlueprint();
    control.toggleTrial();
    expect(control.uiPasteBlueprint(layout, 1, 0).ok).toBe(false);
    control.toggleTrial();
    const before = structuredClone(control.state);
    for (const raw of ['{', 'null', '{}', ' '.repeat(32768) + layout, layout.replace('"rot": 90', '"rot": 37')]) {
      expect(control.uiPasteBlueprint(raw, 1, 0)).toMatchObject({ ok: false, placed: 0 });
    }
    expect(control.uiPasteBlueprint(layout, NaN, 0).ok).toBe(false);
    expect(control.uiPasteBlueprint(layout, 1, 3).ok).toBe(false);
    expect(control.state).toEqual(before);
    expect(control.uiPasteBlueprint(layout, 1, 0)).toMatchObject({ ok: true, placed: 24 });
    expect(control.uiExportBlueprint()).toEqual(layout);
    expect(control.uiPasteBlueprint(layout, 1, 0).ok).toBe(false);
    expect(control.state.bag).toEqual(before.bag);
  });

  it('fits and ray-picks all 144 cells on offset desktop and portrait canvases, including raised meshes', () => {
    control.toggleTrial();
    control.uiDeployStarterLine(true);
    const yard = control.factoryYard;
    yard.setEditorActive(true);
    const camera = new PerspectiveCamera(31, 1, 0.1, 320);
    const caster = new Raycaster();
    const origin = WORLD_CONFIG.yard.factoryOrigin;
    for (const [width, height, panel, bottom] of [[1440, 800, 325, 68], [390, 844, 0, 405]]) {
      const canvas = { left: 14, top: 8, width, height };
      const plot = { left: 14, top: 78, width: width - panel, height: height - 70 - bottom };
      frameFactoryCamera(camera, canvas, plot);
      const pick = (gx: number, gz: number, y = 0.025) => {
        const ndc = new Vector3(origin.x + gx + 0.5, y, origin.z + gz + 0.5).project(camera);
        const x = canvas.left + (ndc.x + 1) * width / 2;
        const z = canvas.top + (1 - ndc.y) * height / 2;
        expect(x >= plot.left && x < plot.left + plot.width).toBe(true);
        expect(z >= plot.top && z < plot.top + plot.height).toBe(true);
        caster.setFromCamera(new Vector2(ndc.x, ndc.y), camera);
        return yard.pickEditorCell(caster, y > 0.1);
      };
      for (let gx = 0; gx < 12; gx++) {
        for (let gz = 0; gz < 12; gz++) expect(pick(gx, gz)).toEqual({ gx, gz });
      }
      expect(pick(1, 2, 1.38)).toEqual({ gx: 1, gz: 2 });
      expect(pick(7, 8, 1.45)).toEqual({ gx: 7, gz: 8 });
    }
    yard.setEditorActive(false);
  });
});
