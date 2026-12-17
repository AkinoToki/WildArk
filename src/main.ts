import type { AstraArts } from './player/AstraArts';
import type { AstraArtsHud } from './ui/AstraArtsHud';
import { addRouteVerge } from './visuals/RouteVerge';
import { FieldRecords, formatBest } from './core/FieldRecords';
import { defaultGraphics, loadGraphics, FramePacer, RenderScale } from './core/GraphicsSettings';
import { GraphicsPanel } from './ui/GraphicsPanel';
import { SpeedFringe } from './visuals/SpeedFringe';
import type { FieldEffects } from './visuals/FieldEffects';
import { prepareVfxMasks, updateVfxMasks } from './visuals/VfxMasks';
import { prepareSurfaces, updateSurfaces } from './visuals/SurfaceFinish';
import { frameVista, titleShots } from './visuals/VistaCamera';
import { WeatherCycle, weatherNames } from './core/Weather';
import { WeatherPanel } from './ui/WeatherPanel';
import { RainField } from './visuals/RainField';
import { setGroundWeather } from './visuals/WeatherGround';
import { WeatherBursts } from './visuals/WeatherBursts';
import { ValleyFalls } from './visuals/ValleyFalls';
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
import { OperatorSwitch } from './player/OperatorSwitch';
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
import { phaseCandidate } from './ui/PhaseGesture';
import { AtmosphereController, type TimeOfDayMode } from './visuals/AtmosphereController';
import { FoliageField } from './visuals/FoliageField';
import { InteractiveWater } from './visuals/InteractiveWater';
import { reflectInLake } from './visuals/LakeReflection';
import { createProceduralMaterials } from './visuals/ProceduralMaterials';
import { HighlightBloom } from './visuals/HighlightBloom';
import { astraModels } from './visuals/AstraModels';
import type { OperatorRig } from './visuals/OperatorRig';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import rabbitUrl from './assets/characters/wildark-rabbit/Web/WildArk-Rabbit-Web.glb?url';
import astraUrl from './assets/characters/wildark-astra/Web/WildArk-Astra-Web.glb?url';
import { modelUrl } from './core/ModelAsset';
import { AstraSupplies } from './combat/AstraSupplies';
import { FieldEnemies } from './combat/FieldEnemies';
import { AstraEncounter } from './combat/AstraEncounter';
import { atAstraAnchor, retryAstra, startAtAstra } from './combat/AstraRetry';
import { AstraHud } from './ui/AstraHud';
import { RabbitRig } from './visuals/RabbitRig';
import { ImpactFeedback } from './visuals/ImpactFeedback';
import type { ImpactEvent } from './core/ImpactEvent';

const TIME_LABELS: Record<TimeOfDayMode, string> = {
  day: '白昼',
  dusk: '火烧云黄昏（4.6s 平滑过渡中）',
  night: '通透星夜（窗灯与草尖萤火点亮）',
};

async function bootstrap(): Promise<void> {
  const app = document.getElementById('app')!;

  // Start with direct rendering. No offscreen targets or PMREM before GI+.
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  const defaults = defaultGraphics(navigator.hardwareConcurrency <= 4, matchMedia('(prefers-reduced-motion: reduce)').matches);
  const settings = loadGraphics(defaults);
  const supportsGi = renderer.extensions.has('EXT_color_buffer_float');
  if (!supportsGi) settings.gi = false;
  const scale = new RenderScale();
  const pacer = new FramePacer();
  let resolution = settings.resolution;
  function resize() {
    resolution = settings.resolution;
    renderer.setPixelRatio(scale.resize(resolution, innerWidth, innerHeight, devicePixelRatio, renderer.capabilities.maxTextureSize));
    renderer.setSize(innerWidth, innerHeight);
  }
  resize();
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  app.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 320);

  let bloom: HighlightBloom | undefined;
  let fringe: SpeedFringe | undefined;
  let painted = false;
  let redraw = false;
  function draw(dt: number, view = camera, speed = 0): void {
    const next = scale.sample(dt,settings.fps);
    if (next !== undefined) renderer.setPixelRatio(next);
    rainField.update(dt,view,weather.state,highEffects);
    falls.update(dt,view,weather.state);
    if (bloom) {
      water.reflection.capture(renderer, scene, view);
      bloom.render(renderer, scene, view, atmosphere.sunLight, speed);
    } else {
      renderer.render(scene, view);
      if (speed >= .01) (fringe ??= new SpeedFringe()).render(renderer, speed);
    }
    redraw = false;
    if (!painted) {
      painted = true;
      hud.desk.firstPaint();
      // Restoring an explicit GI+ preference must not stall the first paint.
      if (settings.gi) requestAnimationFrame(() => applyGraphics());
    }
    if (graphics.open) graphics.measure(renderer.domElement);
  }

  // 2. Procedural PBR Materials + GI Atmosphere Controller
  const mats = createProceduralMaterials(2);
  const atmosphere = new AtmosphereController(scene, renderer, mats.nightWindowWarm);

  // 3. Core Gameplay & Physics Systems
  const energy = new EnergyCircuit();
  const sound = new SoundSynth();
  const records = new FieldRecords();
  const hud = new PrtsHud(app,records,energy);
  const weather = new WeatherCycle();
  const weatherPanel = new WeatherPanel(app,weather,() => sound.playUiSwitch());
  const weatherBursts = new WeatherBursts(scene);
  let highEffects = settings.high;
  const input = new InputManager(renderer.domElement);
  const characterLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const rabbit = modelUrl(rabbitUrl).then(url => characterLoader.loadAsync(url, e => hud.desk.transfer(e))).catch(error => {
    console.warn('Unable to load the Web rabbit. Using the field operator.', error);
    return null;
  });

  let water!: InteractiveWater;
  let effects: FieldEffects | undefined;
  const feedback = new ImpactFeedback(scene);
  reflectInLake(feedback.light);
  reflectInLake(feedback.lights.field);
  reflectInLake(feedback.lights.well);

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
    effects?.art.emit(e);
    effects?.marks.emit(e);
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
  water = new InteractiveWater(physics.waterBounds, atmosphere.skyline, atmosphere.optics);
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
  foliage.shadeStructures(addRouteVerge(scene,mats));
  const enemies = new FieldEnemies(physics);
  const operatorLighting = { sun: atmosphere.sunLight, flash: feedback.light, lights: feedback.lights };
  const astraHud = new AstraHud(app, scene);
  const loadAstra = astraModels(async progress => characterLoader.loadAsync(await modelUrl(astraUrl),progress));
  const astra = new AstraEncounter(physics, async progress => {
    const [asset,{ AstraRig }] = await Promise.all([
      loadAstra(progress),
      import('./visuals/AstraRig'), astraHud.prepare(),
    ]);
    return new AstraRig(asset, operatorLighting);
  }, (point,radius) => effects?.marks.star(point,radius));
  const supplies = new AstraSupplies(physics);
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

  let astral: AstraArts | undefined;
  let astralHud: AstraArtsHud | undefined;
  function resetArena(): void {
    astral?.reset();
    energy.resetCore();
    hud.clearTransient();
    effects?.reset();
    feedback.reset();
    weatherBursts.reset();
    foliage.wind.reset();
    sound.reset();
    arena.rebuild();
    enemies.reset();
    astra.reset();
    records.resetFight();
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
  const operators = new OperatorSwitch(async () => {
    const [asset,{AstraOperator},{AstraArts},{AstraArtsHud}] = await Promise.all([
      loadAstra(),import('./visuals/AstraOperator'),import('./player/AstraArts'),import('./ui/AstraArtsHud'),
    ]);
    const operator = new AstraOperator(player,asset,operatorLighting);
    astral = new AstraArts(scene,player,(point,radius) => effects?.marks.star(point,radius));
    astralHud = new AstraArtsHud(app);
    return operator;
  });
  player.damage.onHit = (point, direction) => {
    impact({ kind: 'hurt', phase: 'thermal', position: point, direction, strength: .84, radius: 1.1 });
  };
  // Let the title and time controls render while the embedded atlas decodes.
  let rig: RabbitRig | OperatorRig;
  hud.desk.terrainReady();
  rabbit.then(async asset => {
    if (asset) {
      try {
        rig = new RabbitRig(player, asset, operatorLighting);
      } catch (error) {
        console.warn('Unexpected rabbit rig. Using the field operator.',error);
      }
    }
    if (!rig) {
      hud.desk.fallback();
      const { OperatorRig } = await import('./visuals/OperatorRig');
      rig = new OperatorRig(player);
    }
    hud.enableDeploy(rig instanceof RabbitRig);
  });
  const contact = new ContactShade(physics);
  contact.update();
  player.group.visible = false;
  const socketPos = new THREE.Vector3();
  const ray = new THREE.Vector3();
  player.onCastHit = (point, phase, charged) => {
    effects?.flashes.emit(player.castSocket.getWorldPosition(socketPos), point, phase, charged);
    // A thermal T2 has its own blast, including when a volatile object chains.
    if (phase !== 'thermal' || !charged) {
      impact({ kind: 'cast', phase, position: point, direction: ray.subVectors(point, socketPos).normalize(),
        strength: charged ? 1 : .45, radius: charged ? 3.3 : 1.65 });
    }
  };
  player.onCastEffect = (msg, phase, comboId) => hud.pushLog(msg, phase, comboId);

  // Explicit FX tiers are independent of GI+, so the high tier also works
  // without float targets. Keep the same light count at either tier.
  function applyGraphics() {
    if (settings.resolution !== resolution) resize();
    if (!hud.isTitleVisible() && camera.fov !== settings.fov) {
      camera.fov = settings.fov;
      camera.updateProjectionMatrix();
    }
    highEffects = settings.high;
    effects?.setQuality(highEffects);
    feedback.motion = settings.motion;
    player.steadyCam = settings.steady;
    physics.particleLimit = highEffects ? 640 : 192;
    foliage.wind.setQuality(highEffects);
    atmosphere.setCloudDetail(settings.clouds);
    if (painted && atmosphere.usePmremIbl !== settings.gi) {
      atmosphere.setPmremIblEnabled(settings.gi);
      bloom?.dispose();
      if (!settings.gi) water.reflection.dispose();
      bloom = settings.gi ? new HighlightBloom() : undefined;
    }
    if (settings.gi || !settings.motion) {
      fringe?.dispose();
      fringe = undefined;
    }
    redraw = true;
  }
  const graphics = new GraphicsPanel(app, settings, defaults, () => hud.isTitleVisible(), () => {
    applyGraphics();
    sound.playUiSwitch();
  }, supportsGi);
  applyGraphics();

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
    void prepareVfxMasks();
    void import('./visuals/FieldEffects').then(({ FieldEffects }) => {
      effects ??= new FieldEffects(physics);
      effects.setQuality(highEffects);
    }).catch(error => console.warn('Field effects unavailable', error));
    // Keep title-screen lighting changes out of the field reaction log.
    hud.clearTransient();
    destination = start;
    player.flight.configure(destination,trial.online);
    player.group.visible = true;
    camera.fov = settings.fov;
    camera.updateProjectionMatrix();
    if (start === 'lake') startAtLake();
    else if (start === 'astra') startAtAstra(astra, player);
    else camera.position.set(.35, 4.55, 29.78);
    player.group.position.copy(player.position);
    player.group.rotation.y = player.yaw;
    input.requestLock();
    sound.playUiSwitch();
    if (records.astraUnlocked) hud.pushLog('B　切换干员 · Astra 已解锁');
    if (start === 'field') hud.pushLog('C 蹲行　V 翻滚　向前贴墙攀爬　H 查看操作');
    if (start === 'astra') hud.pushLog('星矢贴身时按 Space 闪避，或用凝霜打断蓄力');
    if (!(rig instanceof RabbitRig)) hud.pushLog('兔耳干员载入失败，已启用备用模型');
    else if (start === 'field') hud.pushLog('在 Z-05 靠近蓝色晶体，按 F 挑战 Astra');
  };

  hud.onSelectPhaseFromWheel = (phase) => {
    input.cancelWheel();
    player.setPhase(phase);
    hud.setWheelOpen(false, phase);
  };

  hud.onTimeModeChange = (mode) => {
    atmosphere.setMode(mode);
    sound.playUiSwitch();
    hud.pushLog(`时段 · ${TIME_LABELS[mode]}`);
  };

  hud.onToggleMute = () => {
    sound.enabled = !sound.enabled;
    return sound.enabled;
  };

  hud.onPreviewDefeat = () => { graphics.close(); input.queueDefeatPreview(); };
  let restoreLook = false;
  input.onCodexPressed = () => {
    if (!hud.isTitleVisible() && !graphics.open) codex.toggle();
  };
  codex.onToggle = graphics.onToggle = open => {
    if (graphics.open) graphics.measure(renderer.domElement);
    lastTime = performance.now();
    pacer.reset();
    input.clearHeldInputs();
    if (open) {
      hud.setWheelOpen(false, player.activePhase);
      restoreLook = input.isPointerLocked();
      input.exitLock();
    } else if (restoreLook) input.requestLock();
    hud.setRelockPrompt(!open && !input.isPointerLocked());
  };
  input.onPointerLockChange = locked => hud.setRelockPrompt(!locked && !codex.open && !graphics.open);

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    resize();
    redraw = true;
  });
  document.addEventListener('visibilitychange', () => {
    pacer.reset();
    lastTime = performance.now();
    input.clearHeldInputs();
  });

  // 5. Main Simulation & Rendering Loop
  let lastTime = performance.now();
  let titleTime = 0;
  let lastSpRefillToast = -10;
  let playerWaterRippleTimer = 0;

  function frame(now: number): void {
    if (document.hidden || !pacer.accept(now,settings.fps)) {
      requestAnimationFrame(frame);
      return;
    }
    const elapsed = Math.max(0, (now - lastTime) / 1000);
    const rawDt = Math.min(elapsed, 0.05);
    lastTime = now;

    // Reading should never cost the operator a hit or run down a timed relay.
    if (codex.open || (graphics.open && !hud.isTitleVisible())) {
      if (redraw) draw(0);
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
    if (hud.vista.active || !hud.isTitleVisible()) void prepareSurfaces();
    updateSurfaces(rawDt);
    updateVfxMasks(rawDt);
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
      if (!hud.vista.active) titleTime += Math.min(elapsed, .1);
      const preview = hud.desk.preview;
      astraHud.showAnchor(!hud.vista.active && preview === 'astra', titleTime);
      frameVista(camera, player.group, hud.vista.active ? hud.vista.shot : titleShots[preview], titleTime);
      if (!rig) player.group.visible = false;
      else if (player.group.visible) rig.update(rawDt,atmosphere.liveSunColor);
      draw(elapsed);
      requestAnimationFrame(frame);
      return;
    }

    if (snap.toggleHintsPressed) {
      hud.toggleHints();
    }

    if (snap.resetPressed) {
      operators.cancel();
      resetArena();
      player.resetPosition();
      player.flight.configure(destination,trial.online);
      if (destination === 'lake') startAtLake();
      if (destination === 'astra') startAtAstra(astra, player);
      playerWaterRippleTimer = 0;
      hud.pushLog('PRTS 实验场已重置！所有物件、炮台与 SP 恢复初始状态');
      sound.playUiSwitch();
    } else if (retryAstra(astra, supplies, player, destination === 'astra', snap)) {
      operators.cancel();
      astral?.reset();
      records.resetFight();
      input.clearHeldInputs();
      snap = input.sample(0);
      hud.clearTransient();
      effects?.reset();
      feedback.reset();
      sound.reset();
      playerWaterRippleTimer = 0;
      hud.pushLog('Astra 再战　生命与技力已恢复，探索进度已保留');
      sound.playUiSwitch();
    }

    if (snap.previewDefeatPressed && !snap.resetPressed && !operators.asAstra && rig instanceof RabbitRig) {
      player.toggleDefeatPreview();
    }
    const canSwitch = !snap.resetPressed && player.locomotion !== 'defeated' && player.hp > 0;
    if (!canSwitch) input.cancelWheel();
    const wheelOpen = snap.tabHeld && canSwitch;
    if (snap.operatorPressed && canSwitch && !wheelOpen) {
      if (!records.astraUnlocked) hud.pushLog('击败 Z-05 的 Astra 后可切换干员');
      else {
        void operators.toggle();
        if (operators.pending) hud.pushLog('正在准备 Astra…');
      }
    }
    const change = operators.commit(player);
    player.asAstra = operators.asAstra;
    if (change === 'failed') hud.pushLog('Astra 载入失败　按 B 重试');
    else if (change) {
      hud.setOperator(operators.asAstra);
      sound.playUiSwitch();
      hud.pushLog(operators.asAstra ? 'Astra　空中按住 Shift 悬浮 · X 星矢 · Z 引力井' : 'PRISM 已接替　B 切回 Astra');
    }
    const candidate = canSwitch ? phaseCandidate(snap.tabMotion) : undefined;
    if (candidate && !wheelOpen) player.setPhase(candidate);

    const worldScale = wheelOpen ? 0.2 : player.getTimeScale();
    const scaledDt = rawDt * worldScale;

    const poseDt = feedback.beginFrame(rawDt, worldScale < 1 || player.locomotion === 'defeated');
    effects?.flashes.update(scaledDt, rawDt);
    player.update(rawDt, snap, wheelOpen, poseDt);
    astral?.prepare(scaledDt,snap);
    operators.update(poseDt, feedback.operatorLight(atmosphere.liveSunColor, player.position), rig);

    if (player.position.y <= physics.waterBounds.surfaceY && physics.isInWater(player.position)) {
      playerWaterRippleTimer += rawDt;
      const moveSpeed = Math.hypot(player.velocity.x, player.velocity.z);
      if (playerWaterRippleTimer >= (moveSpeed > 2 ? 0.22 : 0.75)) {
        playerWaterRippleTimer = 0;
        water.addRipple(player.position.x, player.position.z, moveSpeed > 2 ? 1.15 : 0.55);
      }
    }

    const activeUnit = astra.unit;
    astra.beforeStep(scaledDt, player);
    if (astra.unit && astra.engaged) supplies.update(scaledDt, player.position);
    enemies.beforeStep(scaledDt, player, !!astra.unit, astra.pending);
    astral?.beforeStep(scaledDt);
    physics.step(scaledDt, player.damage);
    enemies.afterStep(scaledDt, player);
    astra.afterStep(scaledDt, player, atmosphere.liveSunColor, highEffects);
    // Resolve enemy counterplay first if both fields catch the same object.
    astral?.afterStep(scaledDt,highEffects);
    astra.updateWanderer(scaledDt, player, atmosphere.liveSunColor, operators.asAstra);
    const unit = astra.unit;
    const wasUnlocked = records.astraUnlocked;
    const alive = player.hp > 0 && player.locomotion !== 'defeated';
    if (unit) {
      const finish = records.fight(activeUnit === unit ? elapsed : 0, unit, astra.inRange(player.position),
        unit.state.destroyed && !unit.removedSilently && unit.state.hp <= 0,
        !alive);
      if (finish) hud.pushLog(`Astra　${formatBest(finish.ms)}　${finish.improved ? '刷新最快纪录' : '挑战完成'}`);
    }
    records.observeAstra(unit,alive);
    if (!wasUnlocked && records.astraUnlocked) hud.pushLog('干员解锁 · Astra　按 B 切换操控');
    const interact = snap.interactPressed && !wheelOpen && !snap.resetPressed;
    if (interact && !astra.unit && !astra.pending && atAstraAnchor(player)) void astra.summon();
    astraHud.update(astra, player, foliage.windTime, destination === 'astra', records.astraUnlocked, operators.asAstra);
    const previousCount = highlands.count;
    const wasOnline = trial.online;
    trial.update(scaledDt, player, physics.bodies, interact);
    highlands.update(scaledDt,player,trial.online,interact);
    highlandBeacons.update(scaledDt,highlands);
    bridge.update(physics, trial.restored, player.position);
    updateLakeVisuals();
    if (highlands.count > previousCount) {
      records.beacons(highlands.lake,highlands.rift,highlands.tower);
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
    effects?.preview.update(player, camera, snap.aimHeld && !wheelOpen && !astral?.placing, rawDt);
    foliage.wind.update(scaledDt, player, physics);
    foliage.syncReactions();
    grassFire.update(scaledDt, foliage.windTime);
    water.syncContacts(physics.bodies);
    contact.update(player.position);
    effects?.arts.update(scaledDt, player);
    effects?.marks.update(scaledDt);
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

    const well = astra.wellLight(player.position);
    const pull = well?.major && !well.collapse
      ? 1 - THREE.MathUtils.smoothstep(player.position.distanceTo(well.center), 2, well.pullRange) : 0;
    // Share the existing light. Only an enemy well may pull the camera.
    const friendly = astral?.well.lightSource;
    const glow = friendly && (!well || (!well.collapse && (friendly.collapse ||
      player.position.distanceToSquared(friendly.center) < player.position.distanceToSquared(well.center))))
      ? friendly : well;
    feedback.lights.update(scaledDt,player.position,physics,glow);
    effects?.art.update(scaledDt, rawDt);
    feedback.update(scaledDt,rawDt,player,pull);
    feedback.applyCamera(camera, snap.aimHeld);
    const hudState = player.getHudState();
    hudState.aiming = snap.aimHeld && !wheelOpen && player.locomotion !== 'defeated' && player.locomotion !== 'rolling';
    hudState.castLabel = astral?.placing ? (astral.placementValid ? '松开 Z 投放' : '无落点') : effects?.preview.label ?? '';
    if (astral?.placing || effects?.preview.blocked) hudState.castCost = 0;
    hud.setWheelOpen(wheelOpen && player.hp > 0, candidate ?? player.activePhase);
    hud.update(rawDt, hudState, arena.landmarks, camera);
    flightHud.update(player);
    if (astral) astralHud?.update(player,astral,wheelOpen);
    highlandHud.update(highlands,player);
    const cutaway = reveal.update(rawDt, snap, feedback.motion, camera.aspect);
    lakeHud.update(trial, player.position, camera, !wheelOpen && player.locomotion !== 'defeated', !!cutaway);
    contextHint.update(player,!cutaway && !wheelOpen && !snap.aimHeld,astral?.placing && astral.placementValid);
    draw(elapsed, cutaway, cutaway ? 0 : feedback.speedFeel);
    feedback.restoreCamera(camera);
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

bootstrap().catch((err) => {
  console.error('WildArk failed to start:', err);
});
