import { describe,expect,it,vi,afterEach } from 'vitest';
import * as T from 'three';
import { pixelGrid, StackPass } from '../src/visuals/StackPass';
import { defaultGraphics,loadGraphics,saveGraphics } from '../src/core/GraphicsSettings';

describe('stacked display',()=>{
  afterEach(()=>vi.unstubAllGlobals());
  it('loads old graphics data, persists styles, and keeps an invalid preference local',()=>{
    let value='{"fps":30}';
    vi.stubGlobal('localStorage',{getItem:()=>value,setItem:(_:string,s:string)=>value=s});
    const d=defaultGraphics(false,false);
    expect(loadGraphics(d)).toMatchObject({pixels:'off',fps:30});
    for(const pixels of ['table','fine','bold','off'] as const){
      saveGraphics({...d,pixels});
      expect(loadGraphics(d).pixels).toBe(pixels);
    }
    value='{"pixels":"nope","gi":true}';
    expect(loadGraphics(d)).toMatchObject({pixels:'off',gi:true});
  });
  it('uses integral magnification with bounded overhang and capped targets',()=>{
    expect(pixelGrid(1280,720,false)).toEqual({width:640,height:360,pitch:2});
    expect(pixelGrid(1280,720,true).pitch).toBe(3);
    for(const [w,h] of [[1,1],[907,631],[2560,1440],[853,1490],[5000,380]]){
      const {width,height,pitch}=pixelGrid(w,h,false);
      expect(width).toBeLessThanOrEqual(960);
      expect(height).toBeLessThanOrEqual(960);
      for (const gap of [width*pitch-w,height*pitch-h]){
        expect(gap).toBeGreaterThanOrEqual(0);expect(gap).toBeLessThan(pitch);
      }
    }
  });
  it('restores the previous render target if drawing the world is interrupted',()=>{
    const pass=new StackPass(false),parent=new T.WebGLRenderTarget(1,1);
    const restore=vi.fn();
    const renderer={getDrawingBufferSize:()=>new T.Vector2(1280,720),getRenderTarget:()=>parent,
      setRenderTarget:restore,render(){throw Error('lost');}};
    expect(()=>pass.render(renderer as unknown as T.WebGLRenderer,new T.Scene(),new T.PerspectiveCamera(),new T.Group(),false)).toThrow('lost');
    expect(restore).toHaveBeenLastCalledWith(parent);
    pass.dispose();parent.dispose();
  });
});
