import { WeatherCycle, weatherNames } from './core/Weather';
import { WeatherPanel } from './ui/WeatherPanel';
import { RainField } from './visuals/RainField';
import { setGroundWeather } from './visuals/WeatherGround';
import { WeatherBursts } from './visuals/WeatherBursts';
import { ValleyFalls } from './visuals/ValleyFalls';
import { CastPreview } from './visuals/CastPreview';
import { ValleyPlants } from './visuals/ValleyPlants';
import { GrassFire } from './visuals/GrassFire';
import * as THREE from 'three';
import { ContactShade } from './visuals/ContactShade';
import { createRuinBelt } from './visuals/RuinBelt';
import './ui/styles.css';
import { EnergyCircuit } from './arts/EnergyCircuit';
import { InputManager } from './core/InputManager';
import { SoundSynth } from './core/SoundSynth';
import { PhysicsWorld } from './physics/PhysicsWorld';
import { PlayerController } from './player/PlayerController';
import { LakeHud } from './ui/LakeHud';
import { ContextHint } from './ui/ContextHint';
import { DiscoveryCodex } from './ui/DiscoveryCodex';
import { FlightHud } from './ui/FlightHud';
import { HighlandHud } from './ui/HighlandHud';
import { HighlandBeacons } from './visuals/HighlandBeacons';
import { HighlandTrials } from './sandbox/HighlandTrials';
import { LakeTrial } from './sandbox/LakeTrial';
import { LakeMachinery } from './visuals/LakeMachinery';
import { LakeReveal } from './visuals/LakeReveal';
import { LakeBeacon } from './visuals/LakeBeacon';
import { FerryBridge } from './sandbox/FerryBridge';
import { SandboxArena } from './sandbox/SandboxArena';
import { PrtsHud } from './ui/PrtsHud';
import { AtmosphereController, type TimeOfDayMode } from './visuals/AtmosphereController';
import { FoliageField } from './visuals/FoliageField';
import { InteractiveWater } from './visuals/InteractiveWater';
import { reflectInLake } from './visuals/LakeReflection';
import { createProceduralMaterials } from './visuals/ProceduralMaterials';
import { HighlightBloom } from './visuals/HighlightBloom';
import { OperatorRig } from './visuals/OperatorRig';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import rabbitUrl from './assets/characters/wildark-rabbit/Web/WildArk-Rabbit-Web.glb?url';
import astraUrl from './assets/characters/wildark-astra/Web/WildArk-Astra-Web.glb?url';
import { modelUrl } from './core/ModelAsset';
import { AstraSupplies } from './combat/AstraSupplies';
import { FieldEnemies } from './combat/FieldEnemies';
import { AstraEncounter } from './combat/AstraEncounter';
import { atAstraAnchor, retryAstra, startAtAstra } from './combat/AstraRetry';
import { AstraRig } from './visuals/AstraRig';
import { AstraHud } from './ui/AstraHud';
import { RabbitRig } from './visuals/RabbitRig';
import { CastFlash } from './visuals/CastFlash';
import { ImpactFeedback } from './visuals/ImpactFeedback';
import type { ImpactEvent } from './core/ImpactEvent';
import { ArtsVfx } from './visuals/ArtsVfx';

const TIME_LABELS: Record<TimeOfDayMode, string> = {
  day: '白昼',
  dusk: '火烧云黄昏（4.6s 平滑过渡中）',
  night: '通透星夜（窗灯与草尖萤火点亮）',
};

async function bootstrap(): Promise<void> {
  const app = document.getElementById('app')!;

  // Start with direct rendering. No offscreen targets or PMREM before GI+.
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setSize(window.innerWidth, window.innerHeight);
  // Cap the initial fill cost on high-DPI screens. Only adapt after sustained load.
  const pixelBudget = () => Math.min(window.devicePixelRatio, 1.5,
    Math.sqrt(2_400_000 / (window.innerWidth * window.innerHeight)));
  renderer.setPixelRatio(pixelBudget());
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  app.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 320);

  let bloom: HighlightBloom | undefined;
  let samples = 0, frameTime = 0;
  function draw(dt: number, view = camera): void {
    rainField.update(dt,view,weather.state,highEffects);
    falls.update(dt,view,weather.state);
    if (bloom) {
      water.reflection.capture(renderer, scene, view);
      bloom.render(renderer, scene, view, atmosphere.sunLight);
    } else renderer.render(scene, view);

    if (dt > 0.15 || dt <= 0) return; // Ignore tab switches and compilation.
    frameTime += dt;
    if (++samples >= 90) {
      const avg = frameTime / samples;
      const scale = renderer.getPixelRatio();
      const max = pixelBudget();
      const next = avg > 0.021 ? Math.max(Math.min(max, .75), scale * .85)
        : avg < .0175 ? Math.min(max, scale + .05) : scale;
      if (Math.abs(next - scale) > .01) renderer.setPixelRatio(next);
      frameTime = samples = 0;
    }
  }

  // 2. Procedural PBR Materials + GI Atmosphere Controller
  const mats = createProceduralMaterials(2);
  const atmosphere = new AtmosphereController(scene, renderer, mats.nightWindowWarm);

  // 3. Core Gameplay & Physics Systems
  const energy = new EnergyCircuit();
  const sound = new SoundSynth();
  const hud = new PrtsHud(app);
  hud.onCloudDetail = fine => atmosphere.setCloudDetail(fine);
  const weather = new WeatherCycle();
  const weatherPanel = new WeatherPanel(app,weather,() => sound.playUiSwitch());
  const weatherBursts = new WeatherBursts(scene);
  let highEffects = true;
  const input = new InputManager(renderer.domElement);
  const characterLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const rabbit = modelUrl(rabbitUrl).then(url => characterLoader.loadAsync(url)).catch(error => {
    console.warn('Unable to load the Web rabbit. Using the field operator.', error);
    return null;
  });

  let water!: InteractiveWater;
  const feedback = new ImpactFeedback(scene);
  reflectInLake(feedback.light);

  function impact(e: ImpactEvent): void {
    const { kind, position, strength, radius } = e;
    const wet = physics.isInWater(position);
    if (wet) water.addRipple(position.x, position.z, kind === 'land' ? 1.2 + .54 * strength : 1.5 * strength);
    if (kind === 'explosion' || kind === 'land' || kind === 'release' || kind === 'reflect' ||
        (kind === 'cast' && e.phase === 'kinetic')) {
      foliage.wind.shock(position, radius * 1.28, strength);
    }
    // Don't raise dry dust from a water landing.
    if (kind === 'land' && wet) return;
    feedback.emit(e, player.position);
    sound.playImpact(e, position.distanceTo(player.position));
  }

  const physics = new PhysicsWorld(scene, {
    onImpact: impact,
    onWeatherEffect: (phase,point,radius) => weatherBursts.trigger(phase,point,radius,physics.isInWater(point)),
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
  },weather.state);
  await physics.init();
  const rainField = new RainField(scene,physics);
  const falls = new ValleyFalls(scene, atmosphere.liveSunColor);
  atmosphere.addTreeline(falls.shelf.geometry);

  // 4. Interactive GLSL Water & Wind-Swept Meadow Foliage
  water = new InteractiveWater(physics.waterBounds, atmosphere.skyline);
  scene.add(water.group);

  const foliage = new FoliageField(physics.waterBounds, mats, physics.meadow);
  const plants = new ValleyPlants(physics.waterBounds, foliage.reactionTexture, foliage.wind.texture);
  const grassFire = new GrassFire(physics.meadow);
  const belt = createRuinBelt(mats.nightWindowWarm);
  reflectInLake(belt);
  foliage.shadeStructures(belt);
  foliage.shadeStructures(falls.root);
  for (const light of [atmosphere.hemiLight, atmosphere.sunLight, atmosphere.rimLight, atmosphere.bounceLight]) {
    reflectInLake(light);
  }
  scene.add(foliage.group, plants.group, grassFire.mesh, belt);

  const arena = new SandboxArena(scene, physics, mats);
  const enemies = new FieldEnemies(physics);
  const operatorLighting = { sun: atmosphere.sunLight, flash: feedback.light };
  const astra = new AstraEncounter(physics, async progress => {
    const asset = await characterLoader.loadAsync(await modelUrl(astraUrl), progress);
    return new AstraRig(asset, operatorLighting);
  });
  const supplies = new AstraSupplies(physics);
  const astraHud = new AstraHud(app, scene);
  const lakeHud = new LakeHud(app);
  const flightHud = new FlightHud(app);
  const codex = new DiscoveryCodex(app,hud.discoveredCombos);
  const contextHint = new ContextHint(app,physics);
  const highlandHud = new HighlandHud(app);
  const highlands = new HighlandTrials();
  const highlandBeacons = new HighlandBeacons(scene);
  const machines = new LakeMachinery(scene);
  const trial = new LakeTrial();
  const reveal = new LakeReveal();
  const beacon = new LakeBeacon(scene);
  const bridge = new FerryBridge(scene);
  foliage.shadeStructures(beacon.group);
  foliage.shadeStructures(bridge.group);
  function updateLakeVisuals() {
    machines.update(foliage.windTime, trial.levels);
    beacon.update(foliage.windTime, trial.levels, trial.restored);
  }

  const flashes = new CastFlash(scene);
  function resetArena(): void {
    energy.resetCore();
    hud.clearTransient();
    flashes.reset();
    feedback.reset();
    weatherBursts.reset();
    foliage.wind.reset();
    sound.reset();
    arena.rebuild();
    enemies.reset();
    astra.reset();
    supplies.reset();
    trial.reset(machines.mount(physics));
    highlands.reset(arena.riftWall,arena.rotor,enemies.riftGuards);
    highlandBeacons.update(0,highlands);
    bridge.reset();
    physics.world.updateSceneQueries();
    water.reset();
    for (const { state, mesh } of physics.bodies) {
      foliage.shadeStructures(mesh);
      if (mesh.position.x < -10 && (state.traits.has('ClimbableWall') || state.traits.has('Buoyant'))) {
        reflectInLake(mesh);
      }
    }
  }
  resetArena();

  const player = new PlayerController(scene, camera, physics, energy, sound);
  const preview = new CastPreview(scene, physics);
  player.damage.onHit = (point, direction) => {
    impact({ kind: 'hurt', phase: 'thermal', position: point, direction, strength: .84, radius: 1.1 });
  };
  // Let the title and time controls render while the embedded atlas decodes.
  let rig: RabbitRig | OperatorRig;
  rabbit.then(asset => {
    try {
      rig = asset ? new RabbitRig(player, asset, operatorLighting)
                  : new OperatorRig(player);
    } catch (error) {
      console.warn('Unexpected rabbit rig. Using the field operator.',error);
      rig = new OperatorRig(player);
    }
    hud.enableDeploy(rig instanceof RabbitRig);
  });
  const artsVfx = new ArtsVfx(physics);
  const contact = new ContactShade(physics);
  contact.update();
  player.group.visible = false;
  const socketPos = new THREE.Vector3();
  const ray = new THREE.Vector3();
  player.onCastHit = (point, phase, charged) => {
    flashes.emit(player.castSocket.getWorldPosition(socketPos), point, phase, charged);
    // A thermal T2 has its own blast, including when a volatile object chains.
    if (phase !== 'thermal' || !charged) {
      impact({ kind: 'cast', phase, position: point, direction: ray.subVectors(point, socketPos).normalize(),
        strength: charged ? 1 : .45, radius: charged ? 3.3 : 1.65 });
    }
  };
  player.onCastEffect = (msg, phase, comboId) => hud.pushLog(msg, phase, comboId);

  // Explicit FX tiers are independent of GI+, so the high tier also works
  // without float targets. Keep the same light count at either tier.
  hud.setupFeedback((high, motion) => {
    highEffects = high;
    feedback.art.setQuality(high);
    feedback.motion = motion;
    physics.particleLimit = high ? 640 : 192;
    foliage.wind.setQuality(high);
  });

  // Wire UI interactions
  let destination: 'field' | 'lake' | 'astra' = 'field';
  function startAtLake() {
    player.position.set(-22.6, 0, 16.7);
    player.yaw = .12;
    player.pitch = .16;
    player.group.rotation.y = player.yaw;
    camera.position.set(-21.3, 3.9, 24.4);
    camera.lookAt(-22.6, 1.75, 16.7);
    player.setPhase('cryo');
  }

  hud.onStartClick = (start) => {
    // Keep title-screen lighting changes out of the field reaction log.
    hud.clearTransient();
    destination = start;
    player.flight.configure(destination,trial.online);
    player.group.visible = true;
    camera.fov = 60;
    camera.updateProjectionMatrix();
    if (start === 'lake') startAtLake();
    else if (start === 'astra') startAtAstra(astra, player);
    else camera.position.set(.35, 4.55, 29.78);
    input.requestLock();
    sound.playUiSwitch();
    if (start === 'field') hud.pushLog('C 蹲行　V 翻滚　向前贴墙攀爬　H 查看操作');
    if (start === 'astra') hud.pushLog('星矢贴身时按 Space 闪避，或用凝霜打断蓄力');
    if (rig instanceof OperatorRig) hud.pushLog('兔耳干员载入失败，已启用备用模型');
    else if (start === 'field') hud.pushLog('在 Z-05 靠近蓝色晶体，按 F 挑战 Astra');
  };

  hud.onSelectPhaseFromWheel = (phase) => {
    player.setPhase(phase);
    hud.setWheelOpen(false, phase);
  };

  hud.onTimeModeChange = (mode) => {
    atmosphere.setMode(mode);
    sound.playUiSwitch();
    hud.pushLog(`时段 · ${TIME_LABELS[mode]}`);
  };

  hud.onToggleGiIbl = () => {
    const next = !atmosphere.usePmremIbl;
    if (next && !renderer.extensions.has('EXT_color_buffer_float')) {
      hud.pushLog('此设备不支持 HDR 渲染，已保留轻量光照');
      return false;
    }
    atmosphere.setPmremIblEnabled(next);
    bloom?.dispose();
    if (!next) water.reflection.dispose();
    bloom = next ? new HighlightBloom() : undefined;
    sound.playUiSwitch();
    hud.pushLog(next ? 'GI+ 湖面倒影、环境反射、体积光与柔光已开启' : '已切换为轻量 4 光源解析式 GI');
    return next;
  };

  hud.onToggleMute = () => {
    sound.enabled = !sound.enabled;
    return sound.enabled;
  };

  hud.onPreviewDefeat = () => input.queueDefeatPreview();
  let restoreLook = false;
  input.onCodexPressed = () => {
    if (!hud.isTitleVisible()) codex.toggle();
  };
  codex.onToggle = open => {
    input.clearHeldInputs();
    if (open) {
      restoreLook = input.isPointerLocked();
      input.exitLock();
    } else if (restoreLook) input.requestLock();
    hud.setRelockPrompt(!open && !input.isPointerLocked());
  };
  input.onPointerLockChange = locked => hud.setRelockPrompt(!locked && !codex.open);

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pixelBudget());
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // 5. Main Simulation & Rendering Loop
  let lastTime = performance.now();
  let titleTime = 0;
  let lastSpRefillToast = -10;
  let playerWaterRippleTimer = 0;

  function frame(now: number): void {
    const elapsed = Math.max(0, (now - lastTime) / 1000);
    const rawDt = Math.min(elapsed, 0.05);
    lastTime = now;

    // Reading should never cost the operator a hit or run down a timed relay.
    if (codex.open) {
      requestAnimationFrame(frame);
      return;
    }
    let snap = input.sample(rawDt);

    // Allow Time-of-Day & Mute hotkeys even during title showcase
    if (snap.cycleTimePressed) {
      const next = atmosphere.cycleMode();
      hud.setTimeModeVisual(next);
      sound.playUiSwitch();
      hud.pushLog(`时段 · ${TIME_LABELS[next]}`);
    }
    if (snap.cycleWeatherPressed) {
      weather.cycle();
      sound.playUiSwitch();
      if (!hud.isTitleVisible()) hud.pushLog('天气 · '+weatherNames[weather.mode]);
    }
    if (snap.toggleMutePressed) {
      sound.enabled = !sound.enabled;
      hud.setMuteVisual(!sound.enabled);
    }

    // Keep the 4.6 s sky blend independent of the simulation timestep clamp.
    weather.update(elapsed);
    weatherPanel.update();
    const fighting = astra.unit && astra.engaged && player.hp > 0 && astra.inRange(player.position);
    const skyWeight = !fighting ? 0 : astra.phase === 1 ? .38 : astra.phase === 2 ? .85 : 1;
    atmosphere.update(elapsed, weather.state, skyWeight);
    setGroundWeather(weather.state, atmosphere.liveHorizonColor);
    water.setWeather(weather.state);
    arena.updateDecor(rawDt, hud.isTitleVisible());
    water.update(
      rawDt,
      atmosphere.liveHorizonColor,
      atmosphere.liveZenithColor,
      atmosphere.liveSunColor,
      atmosphere.liveSunDir
    );
    foliage.update(rawDt, player.position, atmosphere.liveSunColor, atmosphere.hemiLight.color, atmosphere.liveSunDir);

    plants.update(foliage.windTime, player.position, atmosphere.liveSunColor, atmosphere.hemiLight.color, atmosphere.liveSunDir);
    if (hud.isTitleVisible()) {
      updateLakeVisuals();
      if (hud.vista.active) {
        // Hold a fixed composition for watching the sunlight move.
        const shot = hud.vista.shot;
        camera.position.fromArray(shot.position);
        camera.lookAt(shot.target[0], shot.target[1], shot.target[2]);
        camera.fov = shot.fov + (camera.aspect < 1.2 ? 9 : 0);
      } else {
        // Skim the eastern bank. Parallax separates the pier from the skyline.
        titleTime += Math.min(elapsed, .1);
        const arc = Math.sin(titleTime * .073);
        camera.position.set(-6.64 + .92 * arc, 1.25 + .12 * Math.sin(titleTime * .12), 5.65 - arc * .83);
        camera.lookAt(-22.2 + .28 * arc, 8.02, -12);
        camera.fov = camera.aspect < 1.2 ? 60 : window.innerHeight < 670 ? 53 : 51;
      }
      camera.updateProjectionMatrix();
      draw(elapsed);
      requestAnimationFrame(frame);
      return;
    }

    if (snap.toggleHintsPressed) {
      hud.toggleHints();
    }

    if (snap.resetPressed) {
      resetArena();
      player.resetPosition();
      player.flight.configure(destination,trial.online);
      if (destination === 'lake') startAtLake();
      if (destination === 'astra') startAtAstra(astra, player);
      playerWaterRippleTimer = 0;
      hud.pushLog('PRTS 实验场已重置！所有物件、炮台与 SP 恢复初始状态');
      sound.playUiSwitch();
    } else if (retryAstra(astra, supplies, player, destination === 'astra', snap)) {
      input.clearHeldInputs();
      snap = input.sample(0);
      hud.clearTransient();
      flashes.reset();
      feedback.reset();
      sound.reset();
      playerWaterRippleTimer = 0;
      hud.pushLog('Astra 再战　生命与技力已恢复，探索进度已保留');
      sound.playUiSwitch();
    }

    if (snap.previewDefeatPressed && !snap.resetPressed && rig instanceof RabbitRig) {
      player.toggleDefeatPreview();
    }
    const wheelOpen = snap.tabHeld && player.locomotion !== 'defeated';
    hud.setWheelOpen(wheelOpen, player.activePhase);

    const worldScale = wheelOpen ? 0.2 : player.getTimeScale();
    const scaledDt = rawDt * worldScale;

    const poseDt = feedback.beginFrame(rawDt, worldScale < 1 || player.locomotion === 'defeated');
    flashes.update(scaledDt, rawDt);
    player.update(rawDt, snap, wheelOpen, poseDt);
    rig.update(poseDt, feedback.operatorLight(atmosphere.liveSunColor, player.position));

    if (player.position.y <= physics.waterBounds.surfaceY && physics.isInWater(player.position)) {
      playerWaterRippleTimer += rawDt;
      const moveSpeed = Math.hypot(player.velocity.x, player.velocity.z);
      if (playerWaterRippleTimer >= (moveSpeed > 2 ? 0.22 : 0.75)) {
        playerWaterRippleTimer = 0;
        water.addRipple(player.position.x, player.position.z, moveSpeed > 2 ? 1.15 : 0.55);
      }
    }

    astra.beforeStep(scaledDt, player);
    if (astra.unit && astra.engaged) supplies.update(scaledDt, player.position);
    enemies.beforeStep(scaledDt, player, !!astra.unit, astra.pending);
    physics.step(scaledDt, player.damage);
    enemies.afterStep(scaledDt, player);
    astra.afterStep(scaledDt, player, atmosphere.liveSunColor, highEffects);
    const interact = snap.interactPressed && !wheelOpen && !snap.resetPressed;
    if (interact && !astra.unit && !astra.pending && atAstraAnchor(player)) void astra.summon();
    astraHud.update(astra, player, foliage.windTime, destination === 'astra');
    const previousCount = highlands.count;
    const wasOnline = trial.online;
    trial.update(scaledDt, player, physics.bodies, interact);
    highlands.update(scaledDt,player,trial.online,interact);
    highlandBeacons.update(scaledDt,highlands);
    bridge.update(physics, trial.restored, player.position);
    updateLakeVisuals();
    if (highlands.count > previousCount) {
      player.hp = player.maxHp;
      energy.resetAll();
      arena.updateBeacons(highlands.rift,highlands.lake,highlands.tower);
      if (!wasOnline && trial.online) {
        reveal.start();
        player.flight.configure(destination,true);
        hud.pushLog('信标已点亮　南岸栈桥升起，生命与技力已恢复', 'cryo', 'lake_beacon');
        if (destination === 'lake') hud.pushLog('御杖飞行已解锁　按 R 起飞，按住 Space 爬升');
      } else {
        sound.playReady('bio');
        const rift = highlands.atConsole === 'rift';
        hud.pushLog((rift ? '裂谷' : '观测') + '信标已点亮　生命与技力已恢复', 'bio', rift ? 'rift_beacon' : 'tower_beacon');
      }
      if (highlands.count === 3) {
        sound.playShatter();
        hud.pushLog('泰拉晴空复苏　3 / 3　前往 SKY+ 拾取强化谐振核心', 'cryo', 'highland_restored');
      }
    }
    preview.update(player, camera, snap.aimHeld && !wheelOpen, rawDt);
    foliage.wind.update(scaledDt, player, physics);
    foliage.syncReactions();
    grassFire.update(scaledDt, foliage.windTime);
    water.syncContacts(physics.bodies);
    contact.update(player.position);
    artsVfx.update(scaledDt, player);
    weatherBursts.update(scaledDt,weather.state,highEffects);
    arena.update(
      scaledDt,
      player.position,
      () => {
        const reward = highlands.world.claimSkyReward();
        if (!reward) return;
        const amplified = reward === 'amplified';
        energy.collectCore(amplified);
        sound.playShatter();
        hud.pushLog(amplified ? '已获得强化谐振核心　四相 T2 仅消耗 3 SP' : '已获得谐振核心　四相 T2 消耗减半至 6 SP',
          'cryo', amplified ? 'sky_amplified' : 'sky_resonance_core');
      },
      () => {
        energy.refillAll(35 * rawDt);
        if (now / 1000 - lastSpRefillToast > 2.5) {
          lastSpRefillToast = now / 1000;
          sound.playUiSwitch();
          hud.pushLog('活性源石晶簇共鸣：四相技力（SP）快速充能中');
        }
      },
      astra.engaged || (destination === 'astra' && !astra.failed)
    );

    feedback.update(scaledDt, rawDt, player);
    feedback.applyCamera(camera, snap.aimHeld);
    const hudState = player.getHudState();
    hudState.aiming = snap.aimHeld && !wheelOpen && player.locomotion !== 'defeated' && player.locomotion !== 'rolling';
    hudState.castLabel = preview.label;
    if (preview.blocked) hudState.castCost = 0;
    hud.update(rawDt, hudState, arena.landmarks, camera);
    flightHud.update(player);
    highlandHud.update(highlands,player);
    const cutaway = reveal.update(rawDt, snap, feedback.motion, camera.aspect);
    lakeHud.update(trial, player.position, camera, !wheelOpen && player.locomotion !== 'defeated', !!cutaway);
    contextHint.update(player,!cutaway && !wheelOpen && !snap.aimHeld);
    draw(elapsed, cutaway);
    feedback.restoreCamera(camera);
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

bootstrap().catch((err) => {
  console.error('WildArk failed to start:', err);
});
