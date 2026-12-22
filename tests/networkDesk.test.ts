import { describe, expect, it, vi } from 'vitest';
import { distributionPorts, saveRoute, tickDistribution } from '../src/recovery/sim/distribution';
import { createRecoveryWorld } from '../src/recovery/sim/engine';
import { deployTwinLines } from '../src/recovery/sim/factory';
import { newHomestead, place, stations, useStation } from '../src/recovery/sim/homestead';
import { createIrrigatedTrial, validateSnapshot } from '../src/recovery/storage/store';
import { NetworkDesk } from '../src/recovery/view/NetworkDesk';
import { renderNetworkMap } from '../src/recovery/view/NetworkMap';

vi.mock('../src/recovery/view/NetworkMap', () => ({ renderNetworkMap: vi.fn() }));

// The test host only emulates the field desk's mounting points and delegated
// browser events. Routing, stock transfers and the save callback run normally.
function fixture(twin = false) {
  const s = twin ? createIrrigatedTrial() : createRecoveryWorld();
  const h = newHomestead();
  s.homestead = h;
  if (twin) deployTwinLines(s.factory!);
  const feet = { ...distributionPorts(s)[0].at };
  const elements = new Map<string, HTMLElement>();
  function node(key: string) {
    if (!elements.has(key))
      elements.set(key, {
        innerHTML: '',
        setAttribute() {},
        focus() {},
        scrollIntoView() {},
      } as unknown as HTMLElement);
    return elements.get(key)!;
  }
  let root: EventTarget;
  const paper = {
    innerHTML: '',
    querySelector: () => {
      root = Object.assign(new EventTarget(), { parentElement: paper, querySelector: node });
      return root;
    },
  };
  const pin = vi.fn(),
    build = vi.fn();
  const save = vi.fn(() => render());
  const desk = new NetworkDesk(save, pin, build);
  function render() {
    desk.render(paper as unknown as HTMLElement, s, feet);
  }
  function chart() {
    return vi.mocked(renderNetworkMap).mock.calls.at(-1)![1];
  }
  function html() {
    const desk = node('.nw-desk').innerHTML;
    return (
      paper.innerHTML +
      desk +
      node('.nw-routes').innerHTML +
      node('.nw-tools').innerHTML +
      node('.nw-survey').innerHTML +
      (desk.includes('nw-preview') ? node('.nw-preview').innerHTML : '') +
      (desk.includes('nw-move') ? node('.nw-move').innerHTML : '')
    );
  }
  function button(action: string, item?: string, id?: number) {
    return html()
      .match(/<button\b[^>]*>/g)
      ?.find(
        (tag) =>
          tag.includes(`data-net="${action}"`) &&
          (!item || tag.includes(`data-item="${item}"`)) &&
          (id === undefined || tag.includes(`data-id="${id}"`)),
      );
  }
  function click(net: string, item?: string, id?: number) {
    const tag = button(net, item, id);
    expect(tag, net).toBeDefined();
    expect(tag).not.toContain('disabled');
    Object.assign(root, { closest: () => ({ dataset: { net, item, id } }) });
    root.dispatchEvent(new Event('click'));
  }
  function change(netField: string, value: string | number, index = 0) {
    Object.assign(root, {
      dataset: { netField, index },
      value,
      valueAsNumber: Number(value),
      tagName: typeof value === 'number' ? 'INPUT' : 'SELECT',
    });
    root.dispatchEvent(new Event(typeof value === 'number' ? 'input' : 'change'));
  }
  render();
  return { s, h, feet, desk, save, build, pin, render, chart, html, button, click, change };
}

describe('Network desk', () => {
  it('keeps a remote warehouse read-only, then deposits and collects at that warehouse alone', () => {
    const { s, h, feet, desk, save, pin, build, render, chart, click, change, button, html } = fixture();
    expect(html()).not.toMatch(/data-(?:mode|kit|do|trade|travel|part|pin)=/);
    expect(html()).toContain('返回世界后继续运输');
    const at = { x: 65, y: 0, z: 28, turn: 0 };
    expect(place(h, 'warehouse', at, { ...at, x: 61 })).toBe('');
    change('quantity', 2);
    click('cargo', 'seed');
    click('deposit');
    expect(h.cargo.seed).toBe(4);
    change('port', 'store:1');
    expect(button('deposit')).toBeUndefined();
    expect(html()).toContain('远程查看');
    click('pin');
    expect(pin).toHaveBeenCalledWith(expect.objectContaining({ id: 'store:1', stock: {} }));
    click('build');
    expect(build).toHaveBeenCalledOnce();
    Object.assign(feet, at);
    desk.reset('store:1');
    render();
    expect(chart().selectedPort).toBe('store:1');
    click('cargo', 'seed');
    expect(button('withdraw')).toContain('disabled');
    click('deposit');
    expect(h.distribution?.stores).toEqual({ depot: { seed: 2 }, 'store:1': { seed: 1 } });
    click('withdraw');
    expect(h.distribution?.stores).toEqual({ depot: { seed: 2 } });
    expect(save).toHaveBeenCalledTimes(3);
    expect(validateSnapshot(s).valid).toBe(true);
  });

  it('turns map picks and typed limits into one route, without leaking unsaved edits', () => {
    const { s, h, chart, save, click, change, button, html } = fixture();
    change('quantity', 6);
    click('deposit');
    click('source');
    chart().onPort(distributionPorts(s).find((p) => p.id === 'post:street')!);
    expect(chart().editing).toBe(true);
    click('via');
    expect(chart().editing).toBe(true);
    click('to');
    expect(chart().editing).toBe(false);
    click('via');
    expect(chart().editing).toBe(true);
    const via = [
      { x: 60, z: 10 },
      { x: 72, z: -12 },
      { x: 90, z: 34 },
    ];
    chart().onVia(via);
    expect(button('coordinate')).toContain('disabled');
    change('x', -49);
    expect(button('save')).toContain('disabled');
    change('x', 60);
    change('reserve', 2);
    change('batch', 4);
    change('target', 3);
    expect(html()).toContain('本趟可发 木料 ×3');
    click('save');
    const r = h.distribution!.routes[0];
    expect(r).toMatchObject({
      from: 'depot',
      to: 'post:street',
      item: 'wood',
      via,
      batch: 4,
      reserve: 2,
      target: 3,
      repeat: true,
    });
    change('x', 33);
    click('omit', undefined, 1);
    change('batch', 2);
    expect(r.via[0].x).toBe(60);
    expect(r.via).toHaveLength(3);
    expect(r.batch).toBe(4);
    click('reset');
    expect(chart().plan.via).toEqual(r.via);
    click('swap');
    click('once');
    click('save');
    expect(h.distribution!.routes).toHaveLength(1);
    expect(h.distribution!.routes[0]).toMatchObject({
      id: 1,
      from: 'post:street',
      to: 'depot',
      via: [...via].reverse(),
      repeat: false,
    });
    expect(save).toHaveBeenCalledTimes(3);
  });

  it('locks airborne orders until delivery and requires a confirmed removal', () => {
    const { s, h, click, change, html, button, render } = fixture();
    change('quantity', 4);
    click('deposit');
    click('source');
    click('save');
    tickDistribution(s);
    render();
    const r = h.distribution!.routes[0];
    expect(r.flight?.amount).toBe(4);
    expect(button('save')).toBeUndefined();
    expect(button('remove')).toContain('disabled');
    expect(html()).toContain('在途');
    click('toggle', undefined, r.id);
    expect(html()).toContain('送达后暂停');
    const ticks = r.flight!.duration;
    for (let i = 0; i < ticks; ++i) tickDistribution(s);
    render();
    expect(h.distribution!.stores['post:shore']).toEqual({ wood: 4 });
    expect(html()).toContain('已暂停');
    click('toggle', undefined, r.id);
    expect(html()).toContain('等待木料');
    click('remove', undefined, r.id);
    click('cancel');
    expect(h.distribution!.routes).toHaveLength(1);
    click('remove', undefined, r.id);
    click('confirm', undefined, r.id);
    expect(h.distribution!.routes).toEqual([]);
    expect(h.distribution!.stores['post:shore']).toEqual({ wood: 4 });
    expect(validateSnapshot(s).valid).toBe(true);
  });

  it('addresses specific line endpoints, paired ingots, ore-only mills and replenishing posts', () => {
    const { h, change, click, button, html, chart } = fixture(true);
    click('plan');
    change('from', 'out:9:2');
    expect(chart().plan.item).toBe('metal');
    expect(button('item', 'wood')).toContain('disabled');
    change('batch', 3);
    expect(button('save')).toContain('disabled');
    change('batch', 4);
    change('reserve', 1);
    expect(button('save')).toContain('disabled');
    change('reserve', 2);
    change('to', 'mill:3:8');
    expect(button('save')).toContain('disabled');
    change('to', 'depot');
    click('save');
    click('new');
    change('from', 'post:cloud');
    change('to', 'mill:3:8');
    expect(html()).toContain('修复后循环线路可自动补给');
    expect(button('item', 'metal')).toContain('disabled');
    expect(chart().plan.item).toBe('ore');
    click('save');
    expect(h.distribution!.routes).toMatchObject([
      { from: 'out:9:2', to: 'depot', item: 'metal' },
      { from: 'post:cloud', to: 'mill:3:8', item: 'ore' },
    ]);
  });
});

it('opens an editable bypass for the blocking co-product and only starts it on player confirmation', () => {
  const { s, h, render, chart, click, html, save } = fixture(true);
  useStation(h, 2, stations[2]);
  useStation(h, 2, stations[2]);
  h.stops[2].cooldown = 0;
  saveRoute(s, { from: 'post:cloud', to: 'depot', item: 'ore', via: [], reserve: 0, batch: 8, target: 8, repeat: true });
  const net = h.distribution!;
  net.stores['post:cloud'] = { wood: 120 };
  render();
  expect(html()).toContain('木料 120/120 · 缺 2 格');
  click('relieve', 'wood', 1);
  expect(chart().plan).toMatchObject({ from: 'post:cloud', item: 'wood', target: 120 });
  expect(net.routes.length).toBe(1);
  expect(save).not.toHaveBeenCalled();
  expect(html()).toContain('连续可送 120 件');
  click('save');
  expect(save).toHaveBeenCalledOnce();
  expect(net.routes.length).toBe(2);
  expect(net.routes[1].item).toBe('wood');
});

describe('R6 automatic orders and logistics filters', () => {
  it('edits a multi-source draft by map and list, previews the real trip and keeps unsaved edits isolated', () => {
    const { s, h, chart, html, button, click, change, render } = fixture();
    change('quantity', 6);
    click('deposit');
    click('auto');
    change('to', 'post:street');
    click('clear-supply');
    expect(button('save')).toContain('disabled');
    const lookup = (id: string) => chart().ports.find((port) => port.id === id)!;
    chart().onPort(lookup('post:shore'));
    click('supplier', undefined, chart().ports.indexOf(lookup('depot')));
    expect(chart().plan.from).toBe('depot');
    expect(chart().plan.auto!.sources).toEqual(['post:shore', 'depot']);
    expect(html()).toContain('预计下趟');
    change('low', 5);
    change('target', 4);
    expect(button('save')).toContain('disabled');
    change('low', 2);
    change('reserve', 2);
    click('surplus');
    click('urgent');
    click('save');
    const r = h.distribution!.routes[0];
    expect(r.auto).toEqual({ sources: ['post:shore', 'depot'], strategy: 'stock', low: 2, urgent: true });
    chart().onPort(lookup('depot'));
    expect(r.auto!.sources).toHaveLength(2);
    click('reset');
    click('lens', undefined, 3);
    expect(chart().survey).toMatchObject({ lens: 'need', stock: 6, need: 4, inbound: 0, matching: 1 });
    tickDistribution(s);
    render();
    expect(chart().survey).toMatchObject({ lens: 'need', stock: 2, need: 0, inbound: 4, matching: 0 });
    expect(chart().survey!.readings.get('post:street')).toMatchObject({ stock: 0, inbound: 4, free: 116 });
    expect(button('save')).toBeUndefined();
    click('lens', undefined, 1);
    expect(chart().survey!.readings.get('post:street')!.match).toBe(false);
    expect(chart().plan.from).toBe('depot');
    expect(validateSnapshot(s).valid).toBe(true);
  });

  it('prunes incompatible auto sources, handles mill input and keeps manual routes independent', () => {
    const { click, change, chart, button, h } = fixture(true);
    click('auto');
    click('item', 'metal');
    click('suggest');
    expect(chart().plan.auto!.sources.some((id) => id.startsWith('out:'))).toBe(true);
    expect(chart().plan.reserve % 2).toBe(0);
    change('to', 'mill:3:8');
    expect(chart().plan.item).toBe('ore');
    expect(chart().plan.auto!.sources.some((id) => id.startsWith('out:'))).toBe(false);
    expect(button('item', 'wood')).toContain('disabled');
    click('suggest');
    click('save');
    click('plan');
    expect(chart().plan.auto).toBeUndefined();
    expect(h.distribution!.routes).toHaveLength(1);
    expect(h.distribution!.routes[0].item).toBe('ore');
  });

  it('diagnoses a blocked alternate post, filters by the relevant cargo and offers a bypass from that exact post', () => {
    const { s, h, render, chart, click, button, html } = fixture(true);
    useStation(h, 2, stations[2]);
    useStation(h, 2, stations[2]);
    h.stops[2].cooldown = 0;
    saveRoute(s, { from: 'post:shore', to: 'depot', item: 'ore', via: [], reserve: 0, batch: 8, target: 8, repeat: true,
      auto: { sources: ['post:shore','post:cloud'], strategy: 'near', urgent: false, low: 2 } });
    h.distribution!.stores['post:cloud'] = { wood: 120 };
    render();
    click('edit', undefined, 1);
    click('lens', undefined, 4);
    expect(chart().survey!.readings.get('post:cloud')!.issue).toContain('木料缺 2 格');
    expect(button('relieve', 'wood', 1)).toBeDefined();
    expect(html()).toContain('分流木料');
    click('relieve', 'wood', 1);
    expect(chart().plan).toMatchObject({ from: 'post:cloud', item: 'wood' });
    expect(h.distribution!.routes).toHaveLength(1);
  });

  it('counts overlapping targets once, and excludes a paused order but still reserves its incoming cargo', () => {
    const { s, chart, click, change, render } = fixture();
    change('quantity', 5);
    click('deposit');
    const plan = { from: 'depot', to: 'post:street', item: 'wood' as const, via: [], reserve: 0, batch: 3, target: 4, repeat: true };
    saveRoute(s, plan);
    saveRoute(s, { ...plan, from: 'post:cloud', target: 9 });
    render();
    expect(chart().survey!.need).toBe(9);
    tickDistribution(s);
    click('toggle', undefined, 1);
    expect(chart().survey!.need).toBe(6);
    click('lens', undefined, 2);
    expect(chart().survey!.readings.get('post:street')).toMatchObject({ free: 117, inbound: 3, match: true });
    click('toggle', undefined, 2);
    expect(chart().survey!.need).toBe(0);
    expect(chart().survey!.inbound).toBe(3);
  });
});

it('starts from the inspected warehouse, keeps explicit choices and reopens the existing order instead of duplicating it', () => {
  const { chart, click, change, html, h } = fixture();
  change('quantity', 6);
  click('deposit');
  const station = (id: string) => chart().ports.find((port) => port.id === id)!;
  chart().onPort(station('post:street'));
  click('refill');
  expect(chart().plan.to).toBe('post:street');
  expect(chart().plan.auto!.sources).toEqual(['depot']);
  expect(html()).toContain('预计下趟');
  chart().onPort(station('post:shore'));
  change('to', 'post:cloud');
  expect(chart().plan.auto!.sources).toEqual(['depot', 'post:shore']);
  click('save');
  click('storage');
  chart().onPort(station('post:cloud'));
  expect(html()).toContain('查看补货单');
  click('refill');
  expect(chart().selectedRoute).toBe(1);
  expect(h.distribution!.routes).toHaveLength(1);
});

it('recommends a fresh supply pool when changing destination, until a player picks a source', () => {
  const { click, change, chart } = fixture();
  change('quantity', 6);
  click('deposit');
  click('auto');
  change('to', 'post:street');
  expect(chart().plan.auto!.sources).toEqual(['depot']);
  click('clear-supply');
  change('to', 'post:shore');
  expect(chart().plan.auto!.sources).toEqual([]);
});

describe('R7 coordinated orders on the desk', () => {
  it('opens independent replenishment orders for both lines with one edit and one save', () => {
    const { h, click, chart, change, save, html, button } = fixture(true);
    click('auto');
    change('to', 'mill:3:2');
    click('flow');
    const pair = chart().ports.findIndex((p) => p.id === 'mill:3:8');
    click('receiver', undefined, pair);
    expect(chart().receivers).toEqual(['mill:3:8']);
    expect(html()).toContain('启用 2 条协同线路');
    expect(button('save')).not.toContain('disabled');
    click('save');
    expect(save).toHaveBeenCalledOnce();
    const routes = h.distribution!.routes;
    expect(routes.map((r) => r.to)).toEqual(['mill:3:2', 'mill:3:8']);
    expect(routes.map((r) => r.auto?.strategy)).toEqual(['flow', 'flow']);
    click('toggle', undefined, 2);
    expect(routes.map((r) => r.enabled)).toEqual([true, false]);
    expect(chart().selectedRoute).toBe(1);
  });

  it('clears group drafts on strategy changes and keeps tracking local to one world', () => {
    const { s, desk, click, chart, change, html, h } = fixture(true);
    click('auto');
    change('to', 'mill:3:2');
    click('flow');
    click('receiver', undefined, chart().ports.findIndex((p) => p.id === 'mill:3:8'));
    click('near');
    expect(html()).not.toContain('增选收货站');
    click('save');
    expect(h.distribution!.routes).toHaveLength(1);
    click('watch', undefined, 1);
    expect(desk.followed(s)?.id).toBe(1);
    expect(desk.followed(structuredClone(s))).toBeUndefined();
    click('watch', undefined, 1);
    expect(desk.followed(s)).toBeUndefined();
  });
});
