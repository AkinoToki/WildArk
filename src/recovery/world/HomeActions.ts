import { grainInReach } from '../sim/neighborhood';
import {section} from '../sim/supplyPlan';
import {blockedFeed} from '../sim/pipeGuard';
import {tempText,running} from '../sim/hydraulics';
import {fixture,mixNeeds,heaterStatus} from '../sim/domestic';
import {plugged} from '../sim/houseWiring';
import {energized} from '../sim/homePower';
import { footprint, gapSquared, crossesFurniture, furnitureYaw } from '../sim/furniturePose';
import { blocked, walls, applianceAction, applianceOn, reachableFurniture } from '../sim/appliances';
import { lockedBy, dishes, recipes, portions, recipeInfo, type Dish } from '../sim/kitchen';
import { ECOLOGY_CONFIG } from '../sim/ecology';
import type { Point } from '../sim/floorPlan';
import { furniture, type Furnishing, type StudioHouse } from '../sim/studio';
import { lockerCapacity, lockerUsed, goods, supplies, type HomesteadState } from '../sim/homestead';
import type { RecoverySnapshot } from '../sim/types';

type Action = 'guests' | 'breakfast' | 'heatWater'|'wash' | 'simmer' | 'serve' | 'meal' | 'sleep' | 'seat' | 'locker' | 'toggle' | 'cook' | 'eat';
type Option = { dish?: Dish; target: Furnishing; action: Action; title: string; hint: string };
const { kitchen } = ECOLOGY_CONFIG;

// A chair must face the tabletop. Do not pull the player through a wall to a free seat.
export function diningTable(home: StudioHouse, chair: Furnishing) {
  if (chair.kind !== 'chair' && chair.kind !== 'bench') return;
  const yaw = furnitureYaw(chair);
  const p = { x: chair.x + 0.9 * Math.sin(yaw), z: chair.z + 0.9 * Math.cos(yaw) };
  return home.items.find(
    (f) =>
      f.kind === 'table' &&
      f.level === chair.level &&
      gapSquared(footprint(f), p.x, p.z) < 0.12 &&
      !blocked(walls(home.design, chair.level), chair, f) &&
      !home.items.some(
        (o) =>
          o !== chair &&
          o !== f &&
          o.kind !== 'rug' &&
          o.level === chair.level &&
          crossesFurniture(footprint(o), chair, f),
      ),
  );
}
export function homeOptions(home: StudioHouse, p: Point, level: number, state: RecoverySnapshot) {
  const options: Option[] = [];
  const visible = reachableFurniture(home, p, level);
  const paired = visible.map((c) => diningTable(home, c));
  for (const target of visible) {
    const kind = target.kind,
      name = furniture[kind].name;
    const add = (action: Action, title: string, hint: string) =>
      options.push({ target, action, title, hint });
    const ration = state.ecology?.stock.ration ?? 0;
    const hint = state.ecology?.buffTicks
      ? '行进增益剩余 ' + Math.ceil(state.ecology.buffTicks / 10) + ' 秒'
      : ration
        ? '消耗 1 份行粮 · 行进增益 90 秒'
        : '先在暖炉或林田厨房烹饪行粮';
    const plate = () => {
      const h=state.homestead;
      if(h&&grainInReach(h)&&!h.neighbors?.fed)
        add('breakfast','吃一碗麦粥','随身或柜内谷物 ×1 · 生命 +1，四相 +10，疾跑 +15% 持续 60 秒');
      for (const dish of dishes) {
        const n = portions(state.ecology, dish);
        if (n)
          options.push({
            target,
            action: 'serve',
            dish,
            title: '享用' + recipes[dish].name + ' ×' + n,
            hint: recipeInfo(state.ecology, dish).effect,
          });
      }
    };
    const wash=fixture(kind);
    if(kind==='heater') add('heatWater',home.rain?.bath?.boiler?.on?'关闭热水器':'启动热水器',heaterStatus(home)+' · 热水 '+(home.rain?.bath?.boiler?.hot??0)+' mL');
    else if(wash){
      const {hot,cold,missing,ok,pressure,need,mixed}=mixNeeds(home,target);
      const local=section(home,target);
      const active=running(home,target);
      if(active)add('wash','停止'+wash[0]+' · '+name,active.rate+' mL/s · 剩 '+active.left+' mL · '+pressure+' kPa · '+tempText(mixed));
      else add('wash',wash[0]+' · '+name,blockedFeed(home)||(local?.closed||local?.delay===3?'支路已隔离 · 第 23 页检修':missing?missing+'断管 · 第 12 页接管':!ok?home.rain?.delivery?.flow?.variable?'变频泵 · 按需增压':'水压不足 '+pressure+'/'+need+' kPa · 第 17 页增压':kind==='wc'?'回用灰水 200 mL':tempText(mixed)+' · '+pressure+' kPa · 冷 '+cold+' / 热 '+hot+' mL'));
    }
    else if (kind === 'table') {
      if (!paired.includes(target)) {
        add('meal', '桌边用餐 ×' + ration, hint);
        plate();
      }
    } else if (kind === 'cabinet' || kind === 'hutch') {
      add('locker', '打开' + name, '各住宅共用个人储物柜');
    } else if (kind === 'bed' || kind === 'chair' || kind === 'sofa' || kind === 'bench') {
      if (kind === 'bed') {
        add('seat', '床边休息', '恢复生命和技力 · → 选择睡眠');
        add('sleep', '上床睡眠', '安睡 10 秒转晴昼 · 疾跑 +10% 至少 90 秒 · F 提前醒来');
      } else {
        add('seat', '坐下 · ' + name, '移动或按 F 起身');
        if (diningTable(home, target)) {
          add('meal', '入座用餐 ×' + ration, hint);
          plate();
        }
      }
    } else {
      const stove = kind === 'stove',
        on = applianceOn(target);
      const outage=on&&(stove||kind==='lamp')&&(!energized(home,stove?1:0)||!plugged(home,level,target));
      add('toggle', applianceAction(target), outage?'供电中断 · Shift F 查看配电': stove ? (on ? '→ 查看炉边食谱' : '点亮后可烹饪') : 'I　布置家具');
      if (stove && on && !outage) {
        const stock = state.ecology?.stock;
        const recipe = stock
          ? `林田库　谷物 ${stock.grain}${state.homestead?.locker?.grain?' + 柜'+state.homestead.locker.grain:''}/${kitchen.grain}　枫汁 ${stock.sapMl}/${kitchen.sapMl} mL　蜂蜜 ${stock.honey}/${kitchen.honey}`
          : '先完成苗床首次通水';
        add('cook', '暖炉 · 烹饪行粮', recipe);
        add('eat', '食用行粮 ×' + (stock?.ration ?? 0), '与林田厨房共用库存');
        for (const dish of dishes)
          if(!lockedBy(state.ecology,dish)) options.push({
            target,
            dish,
            action: 'simmer',
            title: '烹饪 · ' + recipes[dish].name,
            hint: recipeInfo(state.ecology, dish).effect,
          });
      }
    }
  }
  if(state.homestead?.stops[1].restored){
    const table=visible.find(f=>f.kind==='table'||f.kind==='cabinet'||f.kind==='hutch');
    if(table)options.push({target:table,action:'guests',title:'查看邻里委托',hint:'在住宅备货 · O 家事簿也可打开'});
  }
  return options;
}

// Cursor state never enters a save. Changing rooms, editing furniture or
// taking a step resets the default to the nearest available switch.
export class HomeActions {
  private selected?: Option;
  private cabinet?: Furnishing;
  get storing() { return !!this.cabinet; }
  private index = 0;
  private amount = 0;
  select(options: Option[], step = 0) {
    if (!options.length) return;
    const start = Math.max(
      0,
      options.findIndex(
        (o) =>
          o.action === this.selected?.action &&
          o.dish === this.selected.dish &&
          o.target === this.selected.target,
      ),
    );
    const i = (start + step + options.length) % options.length;
    const option = (this.selected = options[i]);
    const cycle = options.length > 1 ? `　·　← → 切换 ${i + 1}/${options.length}` : '';
    return { ...option, hint: option.hint + cycle };
  }

  open(item: Furnishing) {
    this.cabinet = item;
    this.index = 0;
    this.amount = 0;
  }

  locker(h: HomesteadState, options: Option[], step = 0, quantity = 0) {
    if (!this.cabinet || !options.some((o) => o.target === this.cabinet)) {
      this.cabinet = undefined;
      return;
    }
    this.index = (this.index + step + supplies.length) % supplies.length;
    this.amount = (this.amount + quantity + 3) % 3;
    const limit = ([1, 5, 24] as const)[this.amount];
    const key = supplies[this.index];
    return {
      key,
      limit,
      title: `${furniture[this.cabinet.kind].name} ${lockerUsed(h)}/${lockerCapacity}　← ${goods[key]} →　随身 ${h.cargo[key]} · 柜中 ${h.locker?.[key] ?? 0}`,
      hint: `↑↓ 数量 · ${limit === 24 ? '全部' : limit + ' 件'}　F 存入　Shift + F 取出　移动关柜`,
    };
  }
}
