import * as THREE from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { modelUrl } from '../core/ModelAsset';
import { SurfacePaint, weatherSurface } from '../visuals/Weathering';
import bridgeUrl from '../assets/environment/viaduct/Viaduct.glb?url';

export const fasciaMount = '断环高架 · 西侧悬梁';

// The structural deck, girders and collision geometry belong to the street
// batch. Their outline stays in the distance and during a failed delivery.
// This entire fragment uses the banked deck's local metre frame.
export async function installViaduct(root:THREE.Group, loader:Pick<GLTFLoader,'loadAsync'>) {
  const mount=root.getObjectByName(fasciaMount);
  if(!mount) return;
  try {
    const {scene}=await loader.loadAsync(await modelUrl(bridgeUrl));
    scene.traverse(part=>{
      if(!(part instanceof THREE.Mesh)) return;
      const material=part.material as THREE.MeshStandardMaterial;
      if(material.name==='Viaduct concrete') weatherSurface(material,SurfacePaint.Concrete);
      part.receiveShadow=part.castShadow=true;
    });
    mount.clear().add(scene);
  } catch(error) {
    console.warn('Using the exposed road girders',error);
  }
}
