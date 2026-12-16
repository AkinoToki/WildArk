import * as THREE from 'three';
import './ui/styles.css';
import { EnergyCircuit } from './arts/EnergyCircuit';
import { InputManager } from './core/InputManager';
import { SoundSynth } from './core/SoundSynth';
import { PhysicsWorld } from './physics/PhysicsWorld';
import { PlayerController } from './player/PlayerController';
import { SandboxArena } from './sandbox/SandboxArena';
import { PrtsHud } from './ui/PrtsHud';

async function bootstrap(): Promise<void> {
  const app = document.getElementById('app')!;

  // 1. Bright stylized Three.js Renderer (Amonitto daylight graphic tone)
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  app.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#dbeafe');
  scene.fog = new THREE.Fog('#dbeafe', 68, 155);

  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 240);

  // Crisp daylight + sky hemisphere lighting
  const hemi = new THREE.HemisphereLight(0xf8fafc, 0x94a3b8, 1.05);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfffbeb, 1.45);
  sun.position.set(36, 58, 28);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -58;
  sun.shadow.camera.right = 58;
  sun.shadow.camera.top = 58;
  sun.shadow.camera.bottom = -58;
  scene.add(sun);

  // 2. Core Systems
  const energy = new EnergyCircuit();
  const sound = new SoundSynth();
  const hud = new PrtsHud(app);
  const input = new InputManager(renderer.domElement);

  const physics = new PhysicsWorld(scene, {
    onReactionLog: (msg, phase, comboId) => hud.pushLog(msg, phase, comboId),
    onFloatingNumber: (pos, text, color) => hud.spawnFloatingNumber(pos, text, color),
    onSound: (kind) => {
      if (kind === 'explosion') sound.playExplosion();
      else if (kind === 'shatter') sound.playShatter();
      else if (kind === 'bounce') sound.playBounce();
      else if (kind === 'reflex') sound.playTacticalReflex();
    },
    onSpRefill: (phase, amount) => energy.refill(phase, amount),
  });
  await physics.init();

  const arena = new SandboxArena(scene, physics);
  arena.rebuild();

  const player = new PlayerController(scene, camera, physics, energy, sound);
  player.onCastEffect = (msg, phase, comboId) => hud.pushLog(msg, phase, comboId);

  // Wire UI interactions
  hud.onStartClick = () => {
    input.requestLock();
    sound.playUiSwitch();
    hud.pushLog('欢迎来到 WildArk PRTS 物理沙盒！按 1-4 切换四相，RMB+LMB 施放源石技艺');
  };

  hud.onSelectPhaseFromWheel = (phase) => {
    player.setPhase(phase);
    hud.setWheelOpen(false, phase);
  };

  input.onPointerLockChange = (locked) => {
    hud.setRelockPrompt(!locked);
  };

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // 3. Main Simulation Loop
  let lastTime = performance.now();
  let titleOrbitAngle = 0;
  let lastSpRefillToast = -10;

  function frame(now: number): void {
    requestAnimationFrame(frame);
    const rawDt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    const snap = input.sample(rawDt);

    if (hud.isTitleVisible()) {
      // Gentle scenic diorama orbit while on title screen
      titleOrbitAngle += rawDt * 0.16;
      camera.position.set(
        Math.sin(titleOrbitAngle) * 34,
        16,
        Math.cos(titleOrbitAngle) * 34 - 4
      );
      camera.lookAt(0, 3, -8);
      renderer.render(scene, camera);
      return;
    }

    if (snap.toggleHintsPressed) {
      hud.toggleHints();
    }

    if (snap.resetPressed) {
      arena.rebuild();
      player.resetPosition();
      hud.pushLog('PRTS 实验场已重置！所有物件与 SP 恢复初始状态');
      sound.playUiSwitch();
    }

    const wheelOpen = snap.tabHeld;
    hud.setWheelOpen(wheelOpen, player.activePhase);

    // Time dilation for Tactical Reflex (0.25x) or Tab Radial Wheel (0.2x)
    const worldScale = wheelOpen ? 0.2 : player.getTimeScale();
    const scaledDt = rawDt * worldScale;

    player.update(rawDt, snap, wheelOpen);
    physics.step(scaledDt);
    arena.update(
      scaledDt,
      player.position,
      () => {
        energy.resonanceCoreUnlocked = true;
        energy.resetAll();
        sound.playShatter();
        hud.pushLog('获得【PRTS 谐振核心】！所有 T2 高阶源石技艺消耗减半（12 → 6 SP）', 'cryo', 'sky_resonance_core');
      },
      () => {
        energy.refillAll(35 * rawDt);
        if (now / 1000 - lastSpRefillToast > 2.5) {
          lastSpRefillToast = now / 1000;
          sound.playUiSwitch();
          hud.pushLog('活性源石晶簇共鸣：四相技力（SP）快速充能中');
        }
      }
    );

    hud.update(rawDt, player.getHudState(), arena.landmarks, camera);
    renderer.render(scene, camera);
  }

  requestAnimationFrame(frame);
}

bootstrap().catch((err) => {
  console.error('WildArk failed to start:', err);
});
