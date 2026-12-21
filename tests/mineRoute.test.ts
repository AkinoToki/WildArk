import { describe,expect,it } from 'vitest';
import { createRecoveryWorld } from '../src/recovery/sim/engine';
import { MineCircuit,basinCapacity } from '../src/recovery/sim/mineCircuit';
import { mineArea,mineHint,mineMeter } from '../src/recovery/world/MineGuide';
import { MineNavigator,choices,mineRoute,turnDegrees } from '../src/recovery/world/MineRoute';

const p=(x:number,y:number,z:number)=>({x,y,z});
const start=p(94.42,-12,-11.43),south=p(103,-22,12.7),heart=p(103,-22,-9);
const world=()=>createRecoveryWorld({seed:404});
const sensor=()=>({destroyed:false,isJammed:false,jamTimer:0,temperature:0});
const circuit=()=>new MineCircuit([sensor(),sensor()],sensor(),sensor());

describe('04 walking survey',()=>{
  it('takes the west fork on the balcony and the nearer ramp under it',()=>{
    const lower=p(94.25,-17,-11.43);
    expect(mineArea(start)).toBe('Y');expect(mineArea(lower)).toBe('X');
    const top=mineRoute({},false,start)!;
    expect(top.target).toBe('A');expect(top.next.x).toBeLessThan(84);
    expect(top.distance).toBeCloseTo(30,0);
    expect(mineRoute({},false,lower,'E')!.next.z).toBeGreaterThan(6);
    expect(mineRoute({},false,lower,'C')!.next.z).toBeLessThan(-27);
  });
  it('does not guide across an incomplete span, even when a second station is confirmed',()=>{
    const s=world(),c=circuit();
    s.sample04=s.brake04=true;
    c.bridge=.98;
    expect(choices(s,c.open)).not.toContain('H');
    expect(mineRoute(s,c.open,south)).toBeUndefined();
    expect(mineHint(s,c,south)).toContain('展开中');
    expect(mineRoute({},false,heart)).toBeUndefined();
    expect(mineRoute(s,true,south)?.target).toBe('H');
    expect(mineRoute(s,true,south)?.next.z).toBeLessThan(0);
  });
  it('favours the main objective, allows the optional station, and changes to D after manual reset',()=>{
    const s=world(),c=circuit(),b=p(103,-12,-38),e=p(146,-27,10.8);
    s.sample04=s.brake04=true;c.restore(s);
    expect(mineRoute(s,c.open,b)!.next.y).toBe(-22);
    expect(mineRoute(s,c.open,e)!.target).toBe('H');
    expect(mineHint(s,c,e)).toContain('标牌');
    expect(mineRoute(s,c.open,e,'E')!.arrived).toBe(true);
    expect(choices(s,true)).not.toContain('D');
    s.power04=true;
    const ride=mineRoute(s,true,heart)!;
    expect(ride.target).toBe('D');
    expect(ride.path.some(v=>v.x===155 && v.z===-12)).toBe(true);
    expect(mineHint(s,c,e)).toContain('货梯');
  });
  it('keeps guidance transient and repaths immediately on changes at a fixed position',()=>{
    const s=world(),n=new MineNavigator(),r=JSON.stringify(s);
    const a=n.route(s,false,start);
    expect(n.route(s,false,start)).toBe(a);
    n.cycle(s,false,-1);expect(n.route(s,false,start)?.target).toBe('W');
    n.cycle(s,false,1);n.cycle(s,false,1);
    expect(n.tracking).toBe('A');expect(JSON.stringify(s)).toBe(r);
    s.sample04=true;
    expect(n.route(s,false,start)?.target).not.toBe('A');expect(n.tracking).toBe('auto');
    s.drain04=true;
    expect(n.route(s,false,start)).toBeUndefined();
    expect(n.route(s,true,start)?.target).toBe('H');
    n.cycle(s,true,-1);n.reset();expect(n.tracking).toBe('auto');
  });
  it('rotates relative to camera heading, including wrapped angles',()=>{
    const here=p(0,0,0),east=p(3,0,0),north=p(0,0,-1);
    expect(turnDegrees(here,0,east)).toBe(90);
    expect(turnDegrees(here,-Math.PI/2,east)).toBe(0);
    expect(turnDegrees(here,Math.PI*1.5,north)).toBe(-90);
  });
  it('never offers a locked bridge or lift through the destination picker',()=>{
    for(let m=0;m<8;++m){
      const s={sample04:!!(m&1),brake04:!!(m&2),drain04:!!(m&4)};
      const menu=choices(s,false);
      expect(menu).toContain('W');expect(menu).not.toContain('H');expect(menu).not.toContain('D');
      for(const key of menu){
        const route=mineRoute(s,false,start,key);
        if(!route)continue;
        expect(route.path.some(v=>v.x===103 && v.z===-9)).toBe(false);
      }
    }
  });
});

describe('04 live instruments',()=>{
  const empty={load:0,held:0};
  it('cannot report an empty basin until the low float actually commits the receipt',()=>{
    const s=world(),c=circuit();c.restore(s);c.inlet.isJammed=true;c.inlet.jamTimer=6;
    c.outlet.temperature=10;
    for(let i=0;i<239;++i)c.tick(s,1/60);
    expect(c.water).toBeLessThan(.18);expect(c.percent).toBe(1);
    expect(mineMeter(s,c,empty,'E')?.value).toBe('排水 1%');
    c.tick(s,1/60);
    expect(c.percent).toBe(0);expect(s.drain04).toBe(true);
    expect(mineMeter(s,c,empty,'E')).toBeUndefined();
  });
  it('reports a jammed outlet separately from ice, and highlights backflow',()=>{
    const s=world(),c=circuit(),point=p(146,-27,11);c.restore(s);
    expect(mineHint(s,c,point)).toContain('结冰');
    c.outlet.isJammed=true;c.outlet.jamTimer=5;c.outlet.temperature=20;
    expect(mineHint(s,c,point)).toContain('藤蔓');
    c.outlet.isJammed=false;c.water=basinCapacity/2;c.tick(s,.03);
    expect(mineHint(s,c,point)).toContain('回灌');
    expect(mineMeter(s,c,empty,'E')?.warning).toBe(true);
  });
  it('distinguishes a slowing wheel from a stopped one and shows genuine hold time',()=>{
    const s=world(),c=circuit();
    c.rpm[0]=.1;expect(mineMeter(s,c,empty,'C')?.label).not.toContain('停稳');
    c.rpm[0]=0;expect(mineMeter(s,c,empty,'C')?.label).toContain('西 停稳');
    c.hold=1.499;expect(mineMeter(s,c,empty,'C')?.value).toContain('1.4 /');
    expect(mineMeter(s,c,{load:6,held:.999},'A')?.value).toContain('0.9 /');
  });
});
