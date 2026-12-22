import { afterEach, describe, expect, it, vi } from 'vitest';
import { Box3, Group, Mesh } from 'three';
import { boundedGlb, SurfaceModels } from '../src/core/ModelAsset';
import { ExcavatorDetail } from '../src/recovery/world/ExcavatorDetail';

describe('R5 · 04 model streaming',()=>{
  afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();vi.useRealTimers();});
  it('lets the surface wait for ascent without issuing three district requests',async()=>{
    const loader={loadAsync:vi.fn().mockResolvedValue({scene:new Group()})};
    const gate=new SurfaceModels(loader);
    const waiting=['station','ferry','bridge'].map(url=>gate.loadAsync(url));
    await Promise.resolve();
    expect(loader.loadAsync).not.toHaveBeenCalled();
    gate.open();gate.open();
    await Promise.all(waiting);
    expect(loader.loadAsync).toHaveBeenCalledTimes(3);
  });
  it('cancels a stalled HTTP transfer and allows a fresh attempt',async()=>{
    vi.useFakeTimers();
    const loader={loadAsync:vi.fn(),parseAsync:vi.fn().mockResolvedValue({scene:new Group()})};
    const url='https://example.test/Excavator.glb';
    const fetcher=vi.fn().mockImplementationOnce((_u,{signal})=>new Promise((_r,reject)=>{
      signal.addEventListener('abort',()=>reject(signal.reason));
    })).mockResolvedValue(new Response('binary'));
    vi.stubGlobal('fetch',fetcher);
    const pending=expect(boundedGlb(loader,url)).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(15000);
    await pending;
    expect(fetcher.mock.calls[0][1].signal.aborted).toBe(true);
    await boundedGlb(loader,url);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(loader.parseAsync).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('keeps the offline Blob path local',async()=>{
    const loader={loadAsync:vi.fn().mockResolvedValue({}),parseAsync:vi.fn()};
    const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
    await boundedGlb(loader,async()=>'blob:embedded');
    expect(loader.loadAsync).toHaveBeenCalledOnce();
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('shows a single matching low-detail silhouette, backs off after failure, replaces it once',async()=>{
    vi.spyOn(console,'warn').mockImplementation(()=>{});
    const model=new Group();model.name='detailed';
    const root=new Group();
    const fetcher=vi.fn().mockRejectedValueOnce(Error('offline')).mockResolvedValue(model);
    const detail=new ExcavatorDetail(root,fetcher);
    const first=detail.load(), proxy=root.children[0] as Mesh;
    expect(proxy.isMesh).toBe(true);
    const bounds=new Box3().setFromObject(root);
    expect(bounds.min.y).toBeCloseTo(-34.8,1);
    expect(bounds.max.y).toBeGreaterThan(-6);
    expect(bounds.min.z).toBeLessThan(-35);
    expect(proxy.geometry.getAttribute('position').count).toBeLessThan(6000);
    expect(await first).toBe(false);
    for(let n=0;n<60;n++)void detail.load();
    expect(fetcher).toHaveBeenCalledOnce();
    const disposed=vi.fn();proxy.geometry.addEventListener('dispose',disposed);
    expect(await Promise.all([detail.load(true),detail.load(true)])).toEqual([true,true]);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(root.children.map(c=>c.name)).toEqual(['detailed']);
    expect(disposed).toHaveBeenCalledOnce();
    detail.dispose();
    expect(root.children).toHaveLength(0);
  });
  it('does not reattach a late model after a scene reset',async()=>{
    const root=new Group(),detail=new ExcavatorDetail(root,async()=>new Group());
    const loading=detail.load();
    detail.dispose();
    expect(await loading).toBe(false);
    expect(root.children).toHaveLength(0);
  });
});
