import { SpeedFringe } from '../src/visuals/SpeedFringe';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import { SoundSynth } from '../src/core/SoundSynth';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerCamera } from '../src/player/PlayerCamera';
import { PlayerController } from '../src/player/PlayerController';
import { HighlightBloom } from '../src/visuals/HighlightBloom';
import { ImpactFeedback } from '../src/visuals/ImpactFeedback';

function fixture() {
  const scene = new THREE.Scene();
  const physics = new PhysicsWorld(scene, {
    onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onSound: vi.fn(), onSpRefill: vi.fn(),
  });
  const camera = new THREE.PerspectiveCamera(72,16/9,.1,320);
  const player = new PlayerController(scene,camera,physics,new EnergyCircuit(),new SoundSynth());
  player.position.set(0,0,0);
  player.pitch = 0;
  camera.position.set(.35,2.55,7.8);
  return { player, camera, feedback: new ImpactFeedback(scene) };
}

describe('Steady Cam', () => {
  it.each(['grounded','climbing'] as const)('filters small %s corrections', state => {
    function jitter(steady: boolean) {
      const { player, camera } = fixture();
      const follow = new PlayerCamera(player,{ constrainCamera() {} });
      player.locomotion = state;
      player.steadyCam = steady;
      follow.update(false,1/60);
      let angle = 0;
      for (let i=0; i<30; i++) {
        const q = camera.quaternion.clone();
        const offset = (i % 2 ? 1 : -1) * .075;
        if (state === 'grounded') player.position.y = offset;
        else player.position.x = offset;
        follow.update(false,1/60);
        angle += q.angleTo(camera.quaternion);
      }
      return angle;
    }
    expect(jitter(true)).toBeLessThan(.25 * jitter(false));
  });

  it('resolves obstacles from the real feet last and bypasses damping when aiming', () => {
    const { player, camera } = fixture();
    const clamp = new THREE.Vector3(.2,1.6,2);
    const follow = new PlayerCamera(player, { constrainCamera(feet,view) {
      expect(feet).toBe(player.position);
      view.copy(clamp);
    } });
    player.steadyCam = true;
    follow.update(false,1/60);
    player.position.y += .18;
    follow.update(false,1/60);
    expect(camera.position.equals(clamp)).toBe(true);
    follow.update(true,1/60);
    const aim = camera.quaternion.clone();
    player.steadyCam = false;
    follow.update(true,1/60);
    expect(camera.quaternion.equals(aim)).toBe(true);
  });
});

describe('motion projection', () => {
  it('responds to rolls, descending glides, riding and reflex without widening at rest or during an updraft', () => {
    const { player, feedback } = fixture();
    function feel(state: PlayerController['locomotion'], y = 0, reflex = 0) {
      feedback.reset();
      player.locomotion = state;
      player.velocity.set(14,y,0);
      player.tacticalReflexTimer = reflex;
      feedback.update(.01,.04,player);
      return feedback.speedFeel;
    }
    expect(feel('grounded')).toBe(0);
    expect(feel('gliding',3)).toBe(0);
    expect(feel('gliding',-2.6)).toBeGreaterThan(0);
    expect(feel('rolling')).toBeGreaterThan(0);
    expect(feel('dodging')).toBeGreaterThan(0);
    expect(feel('riding')).toBeGreaterThan(0);
    expect(feel('grounded',0,.6)).toBeGreaterThan(0);
  });

  it('follows wall time across frame caps and slow motion and eases out after release', () => {
    function sample(hz: number, scale: number) {
      const { player, feedback } = fixture();
      for (let i=0; i<hz/5; i++) feedback.update(scale/hz,1/hz,player,.8);
      const peak = feedback.speedFeel;
      expect(peak).toBeGreaterThan(.7);
      for (let i=0; i<hz/5; i++) feedback.update(scale/hz,1/hz,player);
      expect(feedback.speedFeel).toBeLessThan(peak);
      return feedback.speedFeel;
    }
    expect(sample(120,.25)).toBeCloseTo(sample(30,1),6);
  });

  it.each([60,72])('bounds combined pull and travel, restores %i° and keeps exact aim', fov => {
    const { player, feedback, camera } = fixture();
    camera.fov = fov;
    camera.updateProjectionMatrix();
    const projection = camera.projectionMatrix.clone();
    player.locomotion = 'riding';
    player.velocity.set(24,0,0);
    player.tacticalReflexTimer = 1;
    for (let i=0; i<30; i++) feedback.update(1/120,1/30,player,2);
    expect(feedback.speedFeel).toBeCloseTo(1,4);
    for (const level of [1,.5,0]) {
      feedback.motion = level;
      feedback.applyCamera(camera,false);
      expect(camera.fov).toBeCloseTo(fov + level*11,4);
      feedback.restoreCamera(camera);
      expect(camera.projectionMatrix.equals(projection)).toBe(true);
    }
    feedback.motion = 1;
    feedback.applyCamera(camera,true);
    expect(feedback.speedFeel).toBe(0);
    expect(camera.projectionMatrix.equals(projection)).toBe(true);
    feedback.restoreCamera(camera);
    player.locomotion = 'defeated';
    feedback.update(.01,.04,player,1);
    feedback.applyCamera(camera,false);
    expect(feedback.speedFeel).toBe(0);
    feedback.restoreCamera(camera);
  });

  it('drives only the final GI+ pass and clears the previous frame when omitted', () => {
    const bloom = new HighlightBloom();
    const inputs: (number | undefined)[] = [];
    const renderer = {
      getDrawingBufferSize: (size: THREE.Vector2) => size.set(400,240),
      setRenderTarget() {},
      render(node: THREE.Object3D) {
        if (node instanceof THREE.Mesh) inputs.push(node.material.uniforms.speedFeel?.value);
      },
    } as unknown as THREE.WebGLRenderer;
    try {
      for (const speed of [2,undefined]) {
        bloom.render(renderer,new THREE.Scene(),new THREE.PerspectiveCamera(),new THREE.DirectionalLight(),speed);
      }
      expect(inputs).toEqual([undefined,undefined,undefined,1, undefined,undefined,undefined,0]);
    } finally { bloom.dispose(); }
  });
});


it('copies only fast direct frames and releases a resized framebuffer', () => {
  const copies: THREE.FramebufferTexture[] = [];
  const renderer = {
    autoClear: true, domElement: { width: 1280, height: 720 },
    copyFramebufferToTexture: (t: THREE.FramebufferTexture) => copies.push(t),
    render: () => expect(renderer.autoClear).toBe(false),
  };
  const fringe = new SpeedFringe();
  const show = (n: number) => fringe.render(renderer as unknown as THREE.WebGLRenderer,n);
  show(0);
  expect(copies).toHaveLength(0);
  show(.7);
  show(.5);
  expect(copies[0]).toBe(copies[1]);
  let freed = 0;
  copies[0].addEventListener('dispose', () => freed++);
  renderer.domElement.width = 1440;
  show(1);
  expect(freed).toBe(1);
  expect(copies[2].image.width).toBe(1440);
  expect(renderer.autoClear).toBe(true);
  copies[2].addEventListener('dispose', () => freed++);
  fringe.dispose();
  expect(freed).toBe(2);
});

describe('stacked diorama orbit',()=>{
  it('raises the free camera without changing pitch, aimed framing or the mine boom',()=>{
    function pose(pixelOrbit:boolean,aim:boolean,height=0){
      const {player,camera}=fixture();
      player.pixelOrbit=pixelOrbit;
      player.position.y=height;
      const sweep=vi.fn();
      const follow=new PlayerCamera(player,{constrainCamera:sweep});
      follow.update(aim,1);
      expect(sweep).toHaveBeenCalledOnce();
      expect(player.pitch).toBe(0);
      return camera.position;
    }
    expect(pose(true,false).y).toBeGreaterThan(pose(false,false).y+3);
    expect(pose(true,true)).toEqual(pose(false,true));
    expect(pose(true,false,-10)).toEqual(pose(false,false,-10));
  });
});
