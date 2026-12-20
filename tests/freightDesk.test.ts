import { describe, expect, it } from 'vitest';
import { freightPorts, freightQuote, freightTrips, tickFreight } from '../src/recovery/sim/freight';
import { newHomestead, place } from '../src/recovery/sim/homestead';
import type { Vec3Like } from '../src/recovery/sim/types';
import { FreightDesk } from '../src/recovery/view/FreightDesk';

// The game mounts a fresh child inside .field-paper on every edit. Exercise the
// delegated actions through that child, keeping the real freight simulation.
function fixture(onPlan?: () => void) {
  const h = newHomestead();
  const ports = freightPorts(h);
  const feet = { ...ports[0].at };
  const changes: string[] = [];
  const pins: { at: Vec3Like; name: string }[] = [];
  let root: EventTarget;
  const paper = {
    innerHTML: '', scrollTop: 0,
    querySelector() {
      root = new EventTarget();
      return root;
    },
  };
  function render() {
    desk.render(paper as unknown as HTMLElement, h, feet);
  }
  const desk = new FreightDesk((message) => {
    changes.push(message);
    render();
  }, (at, name) => pins.push({ at, name }), onPlan);
  function button(action: string, value?: string) {
    return paper.innerHTML.match(/<button\b[^>]*>/g)?.find(tag =>
      tag.includes(`data-freight="${action}"`) && (!value || tag.includes(`data-value="${value}"`)));
  }
  function click(action: string, value?: string) {
    const tag = button(action, value);
    expect(tag).toBeDefined();
    expect(tag).not.toContain('disabled');
    Object.assign(root, { closest: () => ({ dataset: { freight: action, value } }) });
    root.dispatchEvent(new Event('click'));
  }
  function fly(ticks: number) {
    for (let i = 0; i < ticks; i++) tickFreight(h);
    render();
  }
  render();
  return { h, feet, ports, paper, changes, pins, render, button, click, fly };
}

describe('Freight desk', () => {
  it('branches into the player planner without accepting a trade or paying for it', () => {
    let visited = 0;
    const { h, click, changes } = fixture(() => visited++);
    const initial = structuredClone(h);
    click('plan');
    expect(visited).toBe(1);
    expect(h).toEqual(initial);
    expect(changes).toEqual([]);
  });

  it('previews costs, bonuses and an unavailable second trade at the same station without dispatching', () => {
    const { h, paper, click, button, changes, render } = fixture();
    expect(paper.innerHTML).toContain('界面内暂停计时');
    expect(paper.innerHTML).toContain('种子 <b>×1');
    expect(paper.innerHTML).toContain('木料 <b>×3');
    expect(paper.innerHTML).toContain('22 s');
    expect(paper.innerHTML).not.toMatch(/data-(?:do|mode|pin|trade|travel|kit|part)=/);
    h.stops[2].restored = true;
    render();
    click('post', 'ore');
    expect(paper.innerHTML).toContain('矿料 <b>×6');
    expect(paper.innerHTML).toContain('含复苏加成');
    click('select', 'metal');
    click('post', 'metal');
    expect(button('select', 'metal')).toContain('aria-pressed="true"');
    expect(button('send')).toContain('disabled');
    expect(paper.innerHTML).toContain('行囊还缺谷物');
    expect(changes).toEqual([]);
    expect(h.freight).toBeUndefined();
  });

  it('pins the nearest port from underground and updates same-station choices when moving', () => {
    const { feet, ports, pins, render, button, click } = fixture();
    click('repeat');
    feet.y -= 6;
    render();
    expect(button('send')).toBeUndefined();
    click('home');
    expect(pins).toEqual([{ at: ports[0].at, name: ports[0].name }]);
    Object.assign(feet, ports[1].at);
    render();
    expect(button('select', 'timber')).toContain('disabled');
    expect(button('select', 'brick')).toContain('aria-pressed="true"');
    expect(button('repeat')).toContain('aria-pressed="false"');
  });

  it('requires fresh consent for automatic spending after changing contracts or reopening', () => {
    const { h, render, button, click } = fixture();
    click('repeat');
    click('post', 'ore');
    expect(button('repeat')).toContain('aria-pressed="false"');
    click('repeat');
    render();
    click('send');
    expect(freightTrips(h)[0]).toMatchObject({ contract: { id: 'ore' }, repeat: false });
  });

  it('shows two flights independently and collects a returned load during a repeat', () => {
    const { h, paper, changes, click, button, fly } = fixture();
    const duration = freightQuote(h, 'depot', 'timber')!.duration;
    click('repeat');
    click('send');
    expect(button('repeat')).toContain('aria-pressed="false"');
    click('post', 'ore');
    click('send');
    expect(changes).toHaveLength(2);
    expect(button('send')).toContain('disabled');
    expect(paper.innerHTML).toContain('两架货机都在途');
    fly(duration);
    expect(paper.innerHTML).toContain('去程中');
    expect(paper.innerHTML).toContain('返航中');
    expect(button('collect', '2')).toBeUndefined();
    paper.scrollTop = 140;
    click('collect', '1');
    expect(paper.scrollTop).toBe(140);
    expect(h.cargo.wood).toBe(11);
    expect(freightTrips(h)[0]).toMatchObject({ repeat: true, deliveries: 0 });
    expect(button('collect', '1')).toBeUndefined();
    click('stop', '1');
    expect(freightTrips(h)[0]).toMatchObject({ repeat: false, complete: false });
    fly(duration);
    expect(freightTrips(h).every(t => t.complete && t.deliveries === 1)).toBe(true);
    click('collect', '2');
    click('collect', '1');
    expect(h.cargo).toMatchObject({ wood: 14, ore: 4, seed: 4 });
    expect(changes).toHaveLength(6);
    expect(paper.innerHTML).toContain('暂无航班');
  });

  it('navigates back to the player-built departure cabin for pickup', () => {
    const { h, feet, ports, pins, render, button, click, fly } = fixture();
    const at = { x: 65, y: 0, z: 28, turn: 0 };
    expect(place(h, 'shelter', at, { ...at, x: 61 })).toBe('');
    const cabin = freightPorts(h).find(p => p.id.startsWith('camp:'))!;
    Object.assign(feet, at);
    render();
    click('send');
    expect(freightTrips(h)[0].origin).toEqual(cabin);
    Object.assign(feet, ports[0].at);
    fly(freightTrips(h)[0].duration);
    expect(button('collect', '1')).toBeUndefined();
    click('pin', '1');
    expect(pins).toEqual([{ at: cabin.at, name: cabin.name }]);
    Object.assign(feet, at);
    render();
    click('collect', '1');
    expect(freightTrips(h)).toEqual([]);
  });
});
