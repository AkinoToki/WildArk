import { describe, it, expect } from 'vitest';
import { FieldRecords } from '../src/core/FieldRecords';
import { AstraReport } from '../src/ui/AstraGauge';

function attempt(records = new FieldRecords(), report = new AstraReport(records), asAstra = false) {
  const boss = {state:{destroyed:false, hp:900, maxHp:900},removedSilently:false};
  function frame(dt: number, hp = 3, inside = true, phase:1|2|3 = 3) {
    const won = boss.state.destroyed && !boss.removedSilently && boss.state.hp <= 0;
    records.fight(dt,boss,inside,won,hp <= 0);
    records.observeAstra(boss,hp > 0);
    return report.update(boss,phase,hp,inside && (hp === 0 || boss.state.destroyed),asAstra,10);
  }
  expect(frame(0)).toBeUndefined();
  return {
    boss, records, report, frame,
    finish(dt: number, hp = 3) {
      boss.state.hp = 0;
      boss.state.destroyed = true;
      return frame(dt,hp);
    },
  };
}

describe('Astra after-action report', () => {
  it('keeps the old best for comparison without re-awarding a result on later ticks', () => {
    const trial = attempt();
    const {records,report} = trial;
    trial.frame(60);
    const first = trial.finish(1.25);
    expect(first).toMatchObject({won:true,value:'01:01.3',swap:'操控 Astra',note:expect.stringContaining('已解锁')});
    expect(trial.frame(1)).toBe(first);
    const faster = attempt(records,report,true).finish(60);
    expect(faster).toMatchObject({headline:'刷新纪录',value:'01:00.0',swap:'切回 PRISM'});
    expect(faster?.note).toContain('01:01.3');
    expect(faster?.note).toContain('快了 1.3 秒');
    expect(attempt(records,report).finish(60)?.note).toContain('追平');
    expect(attempt(records,report).finish(62.4)?.note).toContain('还差 2.4 秒');
    expect(attempt(records,report).finish(59.999)?.note).toContain('快了 1 毫秒');
    expect(records.snapshot.bestMs).toBe(59999);
  });

  it('unlocks after leaving the perimeter without attributing a previous score to this win', () => {
    const trial = attempt();
    trial.frame(1,3,false);
    trial.frame(8);
    expect(trial.finish(1)).toMatchObject({won:true,value:'未计时',swap:'操控 Astra',note:expect.stringContaining('已解锁')});
    expect(trial.records.snapshot.bestMs).toBeNull();
    expect(trial.records.astraUnlocked).toBe(true);
    const valid = attempt(trial.records,trial.report);
    expect(valid.finish(60)).toMatchObject({value:'01:00.0',swap:'操控 Astra'});
    const left = attempt(trial.records,trial.report);
    left.frame(3,2,false);
    expect(left.finish(1)?.value).toBe('未计时');
    expect(trial.records.snapshot.bestMs).toBe(60000);
  });

  it.each([[1,'星矢',885,'99%'],[2,'黑洞',450,'50%'],[3,'斩波',1,'1%']] as const)(
    'keeps phase %i counter advice and the original HP even when a stray shot finishes Astra later',
    (phase, hint, remaining, percent) => {
      const t = attempt();
      t.boss.state.hp = remaining;
      const loss = t.frame(1,0,true,phase);
      expect(loss).toMatchObject({won:false,headline:'挑战中断'});
      expect(loss?.note).toContain(hint);
      expect(loss?.value).toContain(percent);
      expect(t.finish(1,0)).toBe(loss);
      expect(t.records.astraUnlocked).toBe(false);
      expect(t.report.update(t.boss,phase,0,true,false,120)).toBe(loss);
      expect(t.report.update(undefined,1,4,false,false,122)).toBeUndefined();
    });

  it('does not call a player death after a victory a draw', () => {
    const t = attempt();
    expect(t.finish(4)?.won).toBe(true);
    expect(t.frame(1,0)).toBeUndefined();
  });

  it('does not grant any reward for a simultaneous KO, silent retirement or healthy preview', () => {
    const t = attempt();
    expect(t.finish(2,0)).toMatchObject({won:false,headline:'同归于尽'});
    const retired = attempt(t.records,t.report);
    retired.boss.removedSilently = true;
    expect(retired.finish(2)).toBeUndefined();
    const preview = attempt(t.records,t.report);
    expect(t.report.update(preview.boss,1,4,false,false,11)).toBeUndefined();
    expect(t.records.snapshot.bestMs).toBeNull();
    expect(t.records.astraUnlocked).toBe(false);
  });

  it.each(['switch','leave','timeout'])('dismisses a victory on %s and never reopens it on re-entry', reason => {
    const {report,boss,finish} = attempt();
    const win = finish(1);
    expect(report.update(boss,3,3,true,false,17.9)).toBe(win);
    expect(report.update(boss,3,3,reason !== 'leave',reason === 'switch',reason === 'timeout' ? 18 : 17.95)).toBeUndefined();
    expect(report.update(boss,3,3,true,false,17.99)).toBeUndefined();
  });
});
