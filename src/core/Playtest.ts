import type { StorageBackend } from '../recovery/storage/store';

// The fragment is consumed once on load. No automatic migration in either direction.
export const sampleKey=typeof location!=='undefined' && import.meta.env.PROD
  ? /^#try-(lake|first|second|shift|works|last|market)$/.exec(location.hash)?.[1] : undefined;
export function scratchStore():StorageBackend{
  const data=new Map<string,string>();
  return {getItem:key=>data.get(key)??null,setItem:(key,val)=>{data.set(key,val);},removeItem:key=>{data.delete(key);}};
}
export const sampleStore=sampleKey?scratchStore():undefined;
// Field records, companions, letters and trial checkpoints follow the same
// boundary as the recovery world. Graphics remain a device preference.
export function archive():StorageBackend{return sampleStore??localStorage;}
