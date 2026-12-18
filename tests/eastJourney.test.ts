import { afterEach, describe, expect, it, vi } from 'vitest';
import { Letters, letters, readPages, eastGuide, eastStart } from '../src/east/Letters';

afterEach(()=>vi.unstubAllGlobals());

describe('给明年的信',()=>{
  const lobby={...letters[0],y:0};
  it('requires a nearby, grounded reader on the right floor and counts each page once',()=>{
    const book=new Letters();
    expect(book.read(lobby,false)).toBeUndefined();
    expect(book.read({...lobby,y:4.5},true)).toBeUndefined();
    expect(book.read(eastStart,true)).toBeUndefined();
    expect(book.read({...letters[3],y:0},true)).toBeUndefined();
    expect(book.found.size).toBe(0);
    expect(book.read(lobby,true)).toBe(letters[0]);
    expect(book.read(lobby,true)).toBe(letters[0]);
    expect(book.found.size).toBe(1);
    expect(eastGuide(book,lobby)).toMatchObject({code:'E-02',point:{x:76,z:18}});
  });
  it('accepts out-of-order pages and an early bloom without skipping the missing stop',()=>{
    const book=new Letters();
    book.bloomed=true;
    for(const site of [letters[3],letters[2],lobby]) book.read(site,true);
    expect(book.complete).toBe(false);
    expect(book.next).toBe(1);
    book.read(letters[1],true);
    expect(book.complete).toBe(true);
    book.reset();
    expect(book.complete).toBe(false);
    expect(book.bloomed).toBe(false);
    expect(book.next).toBe(0);
    expect(book.archive.size).toBe(4);
  });
  it('saves valid page IDs only, separately from the current playthrough',()=>{
    let value='[0,0,-1,4,"2",0.5,3]';
    vi.stubGlobal('localStorage',{getItem:()=>value,setItem:(_:string,v:string)=>{value=v;}});
    const book=new Letters();
    expect([...book.archive]).toEqual([0,3]);
    book.read(letters[1],true);
    expect(new Letters().found.size).toBe(0);
    expect([...readPages()]).toEqual([0,3,1]);
    value='invalid';
    expect(readPages().size).toBe(0);
  });
  it('keeps a local copy when a file URL cannot access storage',()=>{
    const deny=()=>{throw new Error('storage disabled');};
    vi.stubGlobal('localStorage',{getItem:deny,setItem:deny});
    const book=new Letters();
    book.read(lobby,true);
    book.reset();
    expect(book.archive.has(0)).toBe(true);
    expect(book.found.size).toBe(0);
  });
});
