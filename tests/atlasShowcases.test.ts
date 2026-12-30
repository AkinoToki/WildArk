import { describe, expect, it, vi } from 'vitest';
import { atlas, type AtlasShowcases } from '../src/recovery/view/FieldAtlas';
import { FieldDesk } from '../src/recovery/view/FieldDesk';
import { newHomestead } from '../src/recovery/sim/homestead';
import { REGIONS } from '../src/world/WorldRegistry';

const sites = [
  ...REGIONS,
  {id:'skyPlus', code:'SKY+', nameZh:'浮空残骸'},
  {id:'deepMine04', code:'DEPTH 04', nameZh:'深井初见台'},
] as const;

function setup() {
  const visited = new Set(['frostlake','highlands','quarry04']);
  const blocked = vi.fn<() => string | undefined>();
  const films = {
    entries: () => sites.map(site => ({...site,unlocked:visited.has(site.id)})),
    blocked,
    play: vi.fn(() => true),
  } satisfies AtlasShowcases;
  const desk = Object.assign(Object.create(FieldDesk.prototype), {
    panel:{open:true}, mode:'atlas', player:{physics:{frame:{region:'frostlake'}}},
    controller:{inTrial:false}, showcases:films, close:vi.fn(), flash:vi.fn(),
    pin:'sector-whitecove',
  });
  const click = (replay:string) => desk.action({replay});
  const render = () => atlas(newHomestead(), {x:0,y:0,z:0}, desk.pin, '', 'frostlake', films);
  return { visited, blocked, films, desk, click, render };
}

describe('first-visit films on the survey map', () => {
  it('preserves seven waypoints and locks the two special views separately', () => {
    const { render, visited } = setup();
    const markup = render();
    expect(markup.match(/data-pin="sector-/g)).toHaveLength(7);
    expect(markup.match(/data-replay="/g)).toHaveLength(9);
    expect(markup).toContain('3 / 9');
    expect(markup).toContain('data-replay="highlands">');
    expect(markup).toContain('data-replay="quarry04">');
    for (const id of ['skyPlus','deepMine04']) {
      expect(markup).toContain(`data-replay="${id}" disabled`);
      visited.add(id);
      expect(render()).toContain(`data-replay="${id}">`);
    }
  });

  it('rechecks the unlock and safety gate on activation and refuses stale commands', () => {
    const { render, click, blocked, films, visited, desk } = setup();
    blocked.mockReturnValue('请先安全落地');
    expect(render()).toContain('请先安全落地');
    expect(render()).toContain('data-replay="frostlake" disabled');
    click('frostlake');
    blocked.mockReturnValue(undefined);
    visited.delete('frostlake');
    click('frostlake');
    click('unknown');
    click('deepMine04');
    desk.controller.inTrial = true;
    click('highlands');
    desk.controller.inTrial = false;
    desk.mode = 'pack';
    click('highlands');
    desk.mode = 'atlas';
    desk.panel.open = false;
    click('highlands');
    expect(films.play).not.toHaveBeenCalled();
    expect(desk.close).not.toHaveBeenCalled();
  });

  it('only closes on accepted playback and leaves route selection and unlocks untouched', () => {
    const { click, desk, films, visited } = setup();
    films.play.mockReturnValueOnce(false);
    click('quarry04');
    expect(desk.close).not.toHaveBeenCalled();
    click('highlands');
    expect(films.play).toHaveBeenLastCalledWith('highlands');
    expect(desk.close).toHaveBeenCalledOnce();
    expect(desk.pin).toBe('sector-whitecove');
    expect(visited.size).toBe(3);
  });
});
