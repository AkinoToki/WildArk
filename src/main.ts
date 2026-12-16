import * as THREE from 'three';
import './ui/styles.css';
import { EnergyCircuit } from './arts/EnergyCircuit';
import { InputManager } from './core/InputManager';
import { SoundSynth } from './core/SoundSynth';
import { PhysicsWorld } from './physics/PhysicsWorld';
import { PlayerController } from './player/PlayerController';
import { SandboxArena } from './sandbox/SandboxArena';
import { PrtsHud } from './ui/PrtsHud';
import { AtmosphereController, type TimeOfDayMode } from './visuals/AtmosphereController';
import { FoliageField } from './visuals/FoliageField';
import { InteractiveWater } from './visuals/InteractiveWater';
import { createProceduralMaterials } from './visuals/ProceduralMaterials';

const TIME_LABELS: Record<TimeOfDayMode, string> = {
  day: '晴昼（泰拉高原日光）',
  dusk: '火烧云黄昏（4.6s 平滑过渡中）',
  night: '通透星夜（窗灯与草尖萤火点亮）',
};

async function bootstrap(): Promise<void> {
  const app = document.getElementById('app')!;

  // 1. Instant-boot Three.js Renderer (auto-upgrades to full PMREM IBL after 10-frame GPU benchmark)
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  app.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 320);

  // 2. Procedural PBR Materials + GI Atmosphere Controller
  const mats = createProceduralMaterials(2);
  const atmosphere = new AtmosphereController(scene, renderer, mats.nightWindowWarm);

  // 3. Core Gameplay & Physics Systems
  const energy = new EnergyCircuit();
  const sound = new SoundSynth();
  const hud = new PrtsHud(app);
  const input = new InputManager(renderer.domElement);

  let water!: InteractiveWater;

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
    onWaterRipple: (x, z, strength) => water?.addRipple(x, z, strength),
  });
  await physics.init();

  // 4. Interactive GLSL Water & Wind-Swept Meadow Foliage
  water = new InteractiveWater(physics.waterBounds);
  scene.add(water.group);

  const foliage = new FoliageField(physics.waterBounds);
  scene.add(foliage.group);

  const arena = new SandboxArena(scene, physics, mats);
  arena.rebuild();

  const player = new PlayerController(scene, camera, physics, energy, sound);
  player.onCastEffect = (msg, phase, comboId) => hud.pushLog(msg, phase, comboId);

  // Wire UI interactions
  hud.onStartClick = () => {
    input.requestLock();
    sound.playUiSwitch();
    hud.pushLog('欢迎来到 WildArk 泰拉物理沙盒！按 1-4 切相，按 T 切换晴昼/黄昏/星夜');
  };

  hud.onSelectPhaseFromWheel = (phase) => {
    player.setPhase(phase);
    hud.setWheelOpen(false, phase);
  };

  hud.onTimeModeChange = (mode) => {
    atmosphere.setMode(mode);
    sound.playUiSwitch();
    hud.pushLog(`气候演算切换：${TIME_LABELS[mode]}`);
  };

  hud.onToggleGiIbl = () => {
    const next = !atmosphere.usePmremIbl;
    atmosphere.setPmremIblEnabled(next);
    sound.playUiSwitch();
    hud.pushLog(next ? '已开启 PMREM 高画质全局环境反射（GI+）' : '已切换为轻量 4 光源解析式 GI');
    return next;
  };

  hud.onToggleMute = () => {
    sound.enabled = !sound.enabled;
    return sound.enabled;
  };

  input.onPointerLockChange = (locked) => {
    hud.setRelockPrompt(!locked);
  };

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // 5. Main Simulation & Rendering Loop
  let lastTime = performance.now();
  let titleOrbitAngle = 0.28;
  let lastSpRefillToast = -10;
  let playerWaterRippleTimer = 0;

  function frame(now: number): void {
    const rawDt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    const snap = input.sample(rawDt);

    // Allow Time-of-Day & Mute hotkeys even during title showcase
    if (snap.cycleTimePressed) {
      const next = atmosphere.cycleMode();
      hud.setTimeModeVisual(next);
      sound.playUiSwitch();
      hud.pushLog(`气候演算切换：${TIME_LABELS[next]}`);
    }
    if (snap.toggleMutePressed) {
      sound.enabled = !sound.enabled;
      hud.setMuteVisual(!sound.enabled);
    }

    atmosphere.update(rawDt);
    water.update(
      rawDt,
      atmosphere.liveHorizonColor,
      atmosphere.liveZenithColor,
      atmosphere.liveSunColor,
      atmosphere.liveSunDir
    );
    foliage.update(rawDt, player.position, atmosphere.liveSunColor, atmosphere.hemiLight.color);

    if (hud.isTitleVisible()) {
      titleOrbitAngle += rawDt * 0.11;
      camera.position.set(
        Math.sin(titleOrbitAngle) * 38,
        14.5,
        Math.cos(titleOrbitAngle) * 38 + 4
      );
      camera.lookAt(4, 5.5, -14);
      renderer.render(scene, camera);
      requestAnimationFrame(frame);
      return;
    }

    if (snap.toggleHintsPressed) {
      hud.toggleHints();
    }

    if (snap.resetPressed) {
      arena.rebuild();
      player.resetPosition();
      hud.pushLog('PRTS 实验场已重置！所有物件、炮台与 SP 恢复初始状态');
      sound.playUiSwitch();
    }

    const wheelOpen = snap.tabHeld;
    hud.setWheelOpen(wheelOpen, player.activePhase);

    const worldScale = wheelOpen ? 0.2 : player.getTimeScale();
    const scaledDt = rawDt * worldScale;

    player.update(rawDt, snap, wheelOpen);

    if (physics.isInWater(player.position)) {
      playerWaterRippleTimer += rawDt;
      const moveSpeed = Math.hypot(player.velocity.x, player.velocity.z);
      if (playerWaterRippleTimer >= (moveSpeed > 2 ? 0.22 : 0.75)) {
        playerWaterRippleTimer = 0;
        water.addRipple(player.position.x, player.position.z, moveSpeed > 2 ? 1.15 : 0.55);
      }
    }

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
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

bootstrap().catch((err) => {
  console.error('WildArk failed to start:', err);
});
