import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { astraScale, type AstraClip } from '../combat/AstraBrain';
import { lightOperator, type OperatorLights } from './OperatorLighting';

export type { AstraClip };
const clips: AstraClip[] = ['Idle', 'Walk', 'Run', 'Strafe_L', 'Strafe_R', 'Boss_Flare'];

// One byte per vertex, shared by instances of the same GLB. Bone names
// select just the crystal wings, independently of the exporter's joint order.
function markCrystals(skin:THREE.SkinnedMesh) {
  const geometry=skin.geometry;
  if(geometry.hasAttribute('aCrystal'))return;
  const joint=skin.skeleton.bones.map(bone=>bone.name.startsWith('WA_Crystal_'));
  const {skinIndex,skinWeight}=geometry.attributes;
  const mask=new Uint8Array(skinIndex.count);
  for(let i=0;i<mask.length;i++){
    let weight=0;
    for(let j=0;j<4;j++){
      if(joint[skinIndex.getComponent(i,j)])weight+=skinWeight.getComponent(i,j);
    }
    mask[i]=Math.round(255*Math.min(1,weight));
  }
  geometry.setAttribute('aCrystal',new THREE.BufferAttribute(mask,1,true));
}

/** Owns the imported pose only. The encounter moves and turns the feet origin. */
export class AstraRig {
  readonly root = new THREE.Group();
  private readonly atlas: THREE.MeshBasicMaterial;
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<AstraClip, THREE.AnimationAction>();
  private active: AstraClip = 'Idle';
  private blendLeft = 0;
  private hit = 0;

  constructor({ scene, animations }: Pick<GLTF, 'scene' | 'animations'>,
    lighting?: OperatorLights) {
    const skin = scene.getObjectByName('WA_Astra');
    if (!(skin instanceof THREE.SkinnedMesh) || !(skin.material instanceof THREE.MeshBasicMaterial)) {
      throw new Error('Expected the unlit skinned Web Astra');
    }
    this.mixer = new THREE.AnimationMixer(scene);
    for (const name of clips) {
      const clip = THREE.AnimationClip.findByName(animations, name);
      if (!clip) throw new Error(`Missing Astra animation: ${name}`);
      const action = this.mixer.clipAction(clip);
      if (name === 'Boss_Flare') {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      this.actions.set(name, action);
    }

    this.atlas = skin.material;
    this.atlas.toneMapped = false;
    if (lighting) {
      markCrystals(skin);
      lightOperator(this.atlas, lighting.sun, lighting.flash, () => this.hit, lighting.lights, true);
    }
    skin.castShadow = true;
    skin.frustumCulled = false; // The bind bounds exclude the open arms and pendants.
    this.root.name = 'Astra';
    this.root.scale.setScalar(astraScale); // Native soles-to-tuft height 1 m, facing +Z.
    this.root.add(scene);
    this.reset();
  }

  reset(): void {
    this.mixer.stopAllAction();
    this.hit = this.blendLeft = 0;
    this.active = 'Idle';
    this.actions.get('Idle')!.setEffectiveWeight(1).play();
    this.mixer.update(0);
  }

  update(dt: number, clip: AstraClip, hitFlash: number, sun?: THREE.Color, clipTime?: number, backing = false): void {
    this.hit = hitFlash;
    if (sun) this.atlas.color.setRGB(.24+.76*sun.r, .35+.72*sun.g, .40+.87*sun.b);
    if (dt <= 0) return;
    if (clip !== this.active) {
      const next = this.actions.get(clip)!;
      if (!next.isScheduled()) next.reset().setEffectiveWeight(0).play();
      else if (clip === 'Boss_Flare') next.reset();
      this.active = clip;
      this.blendLeft = .16;
    }
    // Blend from the current weights even if a turn interrupts another fade.
    // Absolute authored time keeps the crystals and the release on one clock,
    // including the partial first animation step at a fractional render rate.
    this.actions.get('Walk')!.timeScale = backing ? -1 : 1;
    const flare = this.actions.get('Boss_Flare')!;
    flare.paused = clip === 'Boss_Flare' && clipTime !== undefined;
    if (flare.paused) flare.time = clipTime!;
    if (this.blendLeft > 0) {
      const t = Math.min(1, dt / this.blendLeft);
      for (const [name, action] of this.actions) {
        if (!action.isScheduled()) continue;
        if (name !== clip && t === 1) action.stop();
        else action.setEffectiveWeight(THREE.MathUtils.lerp(action.weight, name === clip ? 1 : 0, t));
      }
      this.blendLeft = Math.max(0, this.blendLeft - dt);
    }
    this.mixer.update(dt);
  }
}
