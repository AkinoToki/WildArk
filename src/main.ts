import { distanceToMillBridge } from './world/MillBridge';
import { ValleyGrass } from './world/ValleyGrass';
import { VillageResidents,greeter } from './world/VillageResidents';
import { VillageBuilder } from './world/VillageBuilder';
import { PlateauGrove } from './world/PlateauGrove';
import { ValleyWorks } from './world/ValleyWorks';
import { FarmEstate } from './world/FarmEstate';
import { sampleWorldHeight } from './world/WorldTerrain';
import { PowerField } from './power/PowerField';
import { CORE_POS } from './power/PowerSites';
import { WorldFrame } from './world/WorldFrame';
import { FrameWorkBudget } from './core/FrameWorkBudget';
import { ChunkStreamer } from './world/ChunkStreamer';
import { Landmarks } from './world/Landmarks';
import { toWorld, toLocal, type RegionId } from './world/WorldRegistry';
import { RegionShowcase } from './cinematic/RegionShowcase';
import { visitAt, isVisitSafe } from './cinematic/VisitTracker';
import { projectLandmark } from './ui/Compass';
import { NightShift } from './story/NightShift';
import { PrtsTerminal } from './ui/PrtsTerminal';
import { OverworldMemory } from './sandbox/OverworldMemory';
import { Study } from './story/Study';
import { Reading } from './story/Reading';
import { emberGoal, raiseBeacon } from './recovery/sim/ember';
import { EmberTower } from './recovery/world/EmberTower';
import { connected, follow, relayGoal, latchShore, type Outing } from './recovery/sim/expedition';
import { RelayLights } from './recovery/world/RelayLights';
import { MinePanel } from './recovery/view/MinePanel';
import { hasGear } from './recovery/sim/gear';
import type { AstraArts } from './player/AstraArts';
import type { AstraArtsHud } from './ui/AstraArtsHud';
import { addRouteVerge } from './visuals/RouteVerge';
import { BowlingHud, inBowlingLane } from './ui/BowlingHud';
import { EAST_SEAM } from './east/Bounds';
import { startup } from './core/Startup';
import { progressGuard } from './ui/ProgressGuard';
import { windowGoal } from './recovery/sim/oldTown';
import { junction } from './ui/Junction';
import { mayCall, nextStep, type FieldPin } from './recovery/sim/journey';
import { FirstWalk } from './ui/FirstWalk';
import { WhaleTrail, stations as passageSites } from './east/WhaleTrail';
import { CourtView, courtHint } from './east/CourtView';
import { WhaleView } from './east/WhaleView';
import { Letters, eastStart, letters, nearReceiver } from './east/Letters';
import { EastLine } from './east/EastLine';
import { EastHud } from './ui/EastHud';
import { FieldCamps } from './recovery/world/FieldCamps';
import { RecoveryController } from './recovery/world/RecoveryController';
import { RecoveryHud } from './recovery/view/RecoveryHud';
import { BOWLING_RESET } from './sandbox/BowlingTrial';
import { sampleStore } from './core/Playtest';
import * as desk from './offline/TestDesk';
import { FieldRecords } from './core/FieldRecords';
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
import { FloorCover } from './visuals/FloorCover';
import { GrassFire } from './visuals/GrassFire';
import * as THREE from 'three';
import { StackPass } from './visuals/StackPass';
import { ContactShade } from './visuals/ContactShade';
import { MineAperture } from './visuals/MineAperture';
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
import { advanceTracking } from './ui/FieldRoute';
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
import { newClimate,phaseIndex,phases,selectPhase } from './recovery/sim/climate';
import { AtmosphereController, type TimeOfDayMode } from './visuals/AtmosphereController';
import { FoliageField } from './visuals/FoliageField';
import { InteractiveWater } from './visuals/InteractiveWater';
import { reflectInLake } from './visuals/LakeReflection';
import { createProceduralMaterials } from './visuals/ProceduralMaterials';
import { HighlightBloom } from './visuals/HighlightBloom';
import { astraModels } from './visuals/AstraModels';
import { OperatorRig } from './visuals/OperatorRig';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import rabbitUrl from './assets/characters/wildark-rabbit/Web/WildArk-Rabbit-Web.glb?url';
import guardUrl from './assets/characters/wildark-guard/Web/WildArk-Guard-Web.glb?url';
import slugUrl from './assets/characters/wildark-slug/Web/WildArk-Slug-Web.glb?url';
import type { FieldGuide } from './player/FieldGuide';
import adminUrl from './assets/characters/wildark-admin/Web/WildArk-Admin-Web.glb?url';
import astraUrl from './assets/characters/wildark-astra/Web/WildArk-Astra-Web.glb?url';
import { loadModel, boundedGlb, SurfaceModels } from './core/ModelAsset';
import { AstraSupplies } from './combat/AstraSupplies';
import { FieldEnemies } from './combat/FieldEnemies';
import { AstraEncounter, astraLanding } from './combat/AstraEncounter';
import { recoverField } from './sandbox/FieldRecovery';
import { atAstraAnchor, canRetryAstra, retryAstra, startAtAstra } from './combat/AstraRetry';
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

  // Pixel targets are allocated on first draw. GI+ remains opt-in.
  startup.stage('graphics');
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  startup.bind(renderer);
  const defaults = defaultGraphics(navigator.hardwareConcurrency <= 4, matchMedia('(prefers-reduced-motion: reduce)').matches);
  const settings = loadGraphics(defaults);
  const preferredPixels = settings.pixels;
  if (location.hash === '#stack') settings.pixels='table';
  if (location.hash === '#original') settings.pixels='off';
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
  scene.userData.openWorld = true;
  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 2400);

  let stack: StackPass | undefined;
  let bloom: HighlightBloom | undefined;
  let fringe: SpeedFringe | undefined;
  let painted = false;
  let redraw = false;
  const reviewing = import.meta.env.DEV && import.meta.env.MODE === 'review';
  let frameSurvey: (() => void) | undefined;
  let renderStep = true;
  function draw(dt: number, view = camera, speed = 0): void {
    if (reviewing && !renderStep) return;
    // Review uses a fixed clock. Paused menus and the on-demand editor
    // redraws don't measure the actual cost of continuous gameplay.
    if (!reviewing && !graphics.open && !fieldDesk.active && !recoveryHud.editor.active) {
      const next = scale.sample(dt,settings.fps);
      if (next !== undefined) renderer.setPixelRatio(next);
    }
    atmosphere.focusShadows(view.position.x,view.position.z,view.position.y);
    // The small shore objects are occluded from the low eastern streets.
    // Keep the aerial view, physics and any transported boulder intact.
    if (recovery) {
      recovery.bridge.focusMine(view.position,foliage.windTime);
      const { channel } = recovery;
      const near = view.position.x < 54 || view.position.y > 12;
      channel.view.bed.visible = near;
      if (channel.gate) {
        channel.gate.mesh.visible = near;
        const feet=channel.view.rock.feet.value;
        if (player.group.visible && !hud.isTitleVisible()) feet.copy(player.position);
        else feet.set(0,-100,0);
      }
      if (channel.weight) channel.weight.mesh.visible = near ||
        Math.abs(view.position.x - channel.weight.mesh.position.x) < 58;
      enemies.patrol.mesh.visible = near;
    }
    foliage.focusView(view.position);
    plants.focusView(view.position);
    east?.streetWater.update(dt,player.group.visible ? player.group.position : null,!hud.isTitleVisible());
    rainField.update(dt,view,weather.state,highEffects,camps?.cutawayFloor);
    const grassy = at('frostlake') || at('highlands');
    foliage.group.visible = plants.group.visible = grassy;
    if (!grassy) grassFire.mesh.visible = false;
    worldFrame.beforeDraw(arena.decorGroup.children);
    const covered = (at('quarry04') || at('outpost07')) && recovery?.bridge.getCaveObjects() && aperture.enclosed(view);
    if (covered) aperture.hide(view.position.x>70 && view.position.y< -3);
    try {
      if(settings.pixels!=='off'){
        if (bloom) water.reflection.capture(renderer,scene,view);
        (stack??=new StackPass(supportsGi)).render(renderer,scene,view,player.group,settings.pixels==='bold',
          resolution==='auto' ? scale.maxDpr : undefined);
      } else if (bloom) {
        water.reflection.capture(renderer, scene, view);
        bloom.render(renderer, scene, view, atmosphere.sunLight, speed);
      } else {
        renderer.render(scene, view);
        if (speed >= .01) (fringe ??= new SpeedFringe()).render(renderer, speed);
      }
    } finally {
      if (covered) aperture.restore();
      worldFrame.afterDraw();
    }
    redraw = false;
    if (!painted) {
      painted = true;
      hud.desk.firstPaint();
      // Restoring an explicit GI+ preference must not stall the first paint.
      if (settings.gi) requestAnimationFrame(() => applyGraphics());
    }
    if (graphics.open) graphics.measure(renderer.domElement,renderer.getPixelRatio());
  }

  // 2. Procedural PBR Materials + GI Atmosphere Controller
  const mats = createProceduralMaterials(2);
  const atmosphere = new AtmosphereController(scene, renderer, mats.nightWindowWarm);

  // 3. Core Gameplay & Physics Systems
  const energy = new EnergyCircuit();
  const sound = new SoundSynth();
  const records = new FieldRecords();
  const study=new Study();
  const hud = new PrtsHud(app,records,energy);
  const weather = new WeatherCycle();

  const weatherBursts = new WeatherBursts(scene);
  let highEffects = settings.high;
  const input = new InputManager(renderer.domElement, settings);
  renderer.domElement.addEventListener('webglcontextlost', () => input.clearHeldInputs());
  const characterLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const surfaceModels = new SurfaceModels(characterLoader);
  const rabbit = boundedGlb(characterLoader,rabbitUrl,e=>hud.desk.transfer(e)).catch(error => {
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

  let camps: FieldCamps | undefined;
  let recovery: RecoveryController | undefined;
  const physics = new PhysicsWorld(scene, {
    onImpact: impact,
    onFieldGrowth: (p,r) => camps?.grow(p,r),
    onWeatherEffect: (phase,point,radius) => weatherBursts.trigger(phase,point,radius,physics.isInWater(point)),
    onReactionLog: (msg, phase, comboId) => {
      if(!hud.isTitleVisible() && comboId) study.mark('reaction');
      hud.pushLog(msg, phase, comboId);
    },
    onFloatingNumber: (pos, text, color) => hud.spawnFloatingNumber(pos, text, color),
    onSound: (kind) => {
      if (kind === 'explosion') sound.playExplosion();
      else if (kind === 'shatter') sound.playShatter();
      else if (kind === 'bounce') sound.playBounce();
      else if (kind === 'reflex') sound.playTacticalReflex();
    },
    onSpRefill: (phase, amount) => energy.refill(phase, amount),
    onWaterRipple: (x, z, strength) => water?.addRipple(x, z, strength),
    onBrittleFracture: (body, stimulus, position) => recovery?.bridge.onBrittleFracture(body, stimulus, position),
  },weather.state);
  startup.stage('physics');
  await physics.init();
  startup.stage('world');
  // The fixed-clock screenshot runner drains the same generators in order.
  const assembly = reviewing ? undefined : new FrameWorkBudget(6,2);
  const chunks = new ChunkStreamer(scene,physics,assembly);
  chunks.bindRiver(atmosphere.skyUniforms);
  const skyline = new Landmarks(scene,atmosphere.liveSunDir);
  const showcase = new RegionShowcase(skyline,renderer,()=>{
    input.clearHeldInputs();
    scale.resetTiming();
    pacer.reset();
  });
  const worldFrame = new WorldFrame(physics,(global,origin)=>{
    chunks.update(global,origin);
    skyline.update(global,origin,distanceToMillBridge(global)<650);
  });
  const at = (id:RegionId) => worldFrame.region === id;
  const rainField = new RainField(scene,physics);
  const falls = new ValleyFalls(scene, atmosphere.liveSunColor);
  // The old perimeter shelves begin just beyond the R47 walls.
  falls.root.visible = false;

  // 4. Interactive GLSL Water & Wind-Swept Meadow Foliage
  water = new InteractiveWater(physics.waterBounds, atmosphere.skyline, atmosphere.optics);
  scene.add(water.group);

  const foliage = new FoliageField(physics.waterBounds, mats, physics.meadow,true);
  chunks.bindMeadow(foliage.reactionTexture, foliage.wind.texture, foliage.time);
  const plants = new ValleyPlants(physics.waterBounds, foliage.reactionTexture, foliage.wind.texture);
  const clearings = new FloorCover(foliage.group, plants.group);
  const grassFire = new GrassFire(physics.meadow);
  const belt = createRuinBelt(mats.nightWindowWarm);
  reflectInLake(belt);
  foliage.shadeStructures(belt);
  foliage.shadeStructures(falls.root);
  for (const light of [atmosphere.hemiLight, atmosphere.sunLight, atmosphere.rimLight, atmosphere.bounceLight]) {
    reflectInLake(light);
  }
  scene.add(foliage.group, plants.group, grassFire.mesh);
  worldFrame.bind('frostlake',water.group);
  const aperture = new MineAperture([
    chunks.root, skyline.root, atmosphere.windbreak, falls.root, belt, foliage.group, plants.group, grassFire.mesh, water.group,
  ]);

  const arena = new SandboxArena(scene, physics, mats);
  const verge=addRouteVerge(scene,mats);
  foliage.shadeStructures(verge);
  worldFrame.bind('frostlake',verge);
  const enemies = new FieldEnemies(physics);
  const loadGuard = async () => (await loadModel(characterLoader,guardUrl)).scene;
  const loadSlug = async () => (await loadModel(characterLoader,slugUrl)).scene;
  const operatorLighting = { sun: atmosphere.sunLight, flash: feedback.light, lights: feedback.lights };
  const astraHud = worldFrame.capture('singularity',()=>new AstraHud(app,scene,records));
  const loadAstra = astraModels(progress=>loadModel(characterLoader,astraUrl,progress));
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
  const contextHint = new ContextHint(app,physics);
  const bowlingHud = new BowlingHud(app,physics);
  const highlandHud = new HighlandHud(app);
  const highlands = new HighlandTrials();
  const journal=new Letters();
  const trail=new WhaleTrail();
  const whaleView=new WhaleView();
  const courtView=new CourtView();
  function stopViewing() {
    whaleView.close();
    courtView.close();
    eastHud.viewing(false);
  }
  const eastHud=new EastHud(app);
  let east: EastLine | undefined;
  let eastFailed=false, fromEast=false, fromRecovery=false, fromMine=false;
  // The city shell, physics and relays must be available even if the
  // connection drops after boot. Defer construction and the detail GLBs
  // until the first eastern preview or deployment, never the scene code.
  function enterEast() {
    if (east || eastFailed) return;
    try {
      east=worldFrame.capture('whitecove',()=>new EastLine(physics,mats,surfaceModels,atmosphere.skyUniforms));
      if(journal.bloomed)east.restoreGarden();
      clearings.include(east.root);
      aperture.add(east.root);
    } catch (error) {
      // Construction can already have added colliders. Do not run it twice
      // in the same world or clear this warning when leaving the title.
      eastFailed=true;
      console.error('East line unavailable',error);
      const warning=document.createElement('div');
      warning.className='wa-east-error';
      warning.setAttribute('role','alert');
      warning.textContent='东线旧城初始化失败，请刷新页面重试';
      app.append(warning);
    }
  }
  const highlandBeacons = worldFrame.capture('highlands',()=>new HighlandBeacons(scene));
  const machines = worldFrame.capture('frostlake',()=>new LakeMachinery(scene));
  const trial = new LakeTrial();
  const reveal = new LakeReveal();
  const beacon = new LakeBeacon(scene);
  const bridge = new FerryBridge(scene);
  worldFrame.bind('frostlake',beacon.group,bridge.group);
  foliage.shadeStructures(beacon.group);
  foliage.shadeStructures(bridge.group);
  function updateLakeVisuals() {
    machines.update(foliage.windTime, trial.levels);
    beacon.update(foliage.windTime, trial.levels, trial.restored);
  }

  let recoveryHud!: RecoveryHud;
  const sample=await desk.prepare();
  recovery = new RecoveryController(physics, {
    onLog: (msg, phase) => hud.pushLog(msg, phase),
    onSound: (kind) => {
      if (kind === 'shatter') sound.playShatter();
      else if (kind === 'ready') sound.playReady('cryo');
      else sound.playUiSwitch();
    },
    onOpenBench: (tab, focus) => recoveryHud.openBench(tab, focus),
  },sampleStore);
  const climate=()=>recovery!.state.climate??=newClimate();
  const saveSky=()=>{
    recovery!.state.header.revision++;
    recovery!.saveNow();
  };
  const saveWeather=()=>{
    climate().front=weather.snapshot();
    saveSky();
    sound.playUiSwitch();
  };
  const weatherPanel=new WeatherPanel(app,weather,saveWeather,climate,saveSky);
  let lastFront: ReturnType<WeatherCycle['snapshot']> | undefined;
  recoveryHud = new RecoveryHud(app, recovery);
  hud.desk.bindProgress(recovery);
  if(import.meta.env.PROD)desk.mount(sample);
  const minePanel=new MinePanel(app,recovery);
  const editorCamera = new THREE.PerspectiveCamera(31, camera.aspect, .1, 320);
  const recoveryRecord = app.querySelector('#wa-recovery-record');
  if (recoveryRecord && recovery.state.rewards.firstIrrigation) {
    recoveryRecord.textContent = recovery.gardenGuidance().done ? '粮仓已开' : '枫蜜行粮';
  }
  window.addEventListener('pagehide', () => recovery?.flushSave());

  let astral: AstraArts | undefined;
  let astralHud: AstraArtsHud | undefined;
  function resetArena(isReset = false): void {
    astral?.reset();
    energy.resetCore();
    hud.clearTransient();
    effects?.reset();
    feedback.reset();
    weatherBursts.reset();
    foliage.wind.reset();
    sound.reset();
    arena.rebuild();
    journal.reset();
    trail.reset();
    stopViewing();
    eastHud.reset();
    worldFrame.capture('whitecove',()=>east?.reset());
    recovery?.mount(isReset);
    enemies.reset(recovery?.channel);
    astra.reset();
    records.resetFight();
    worldFrame.capture('singularity',()=>supplies.reset());
    trial.reset(worldFrame.capture('frostlake',()=>machines.mount(physics)));
    highlands.reset(arena.riftWall,arena.rotor,enemies.riftGuards);
    highlandBeacons.update(0,highlands);
    bridge.reset();
    camps?.sync(true);
    physics.world.updateSceneQueries();
    water.reset();
    // Only the sealed 04 chamber can suppress these surface draws. Keep
    // simulated actors, loose materials, ore and the cave itself untouched.
    const surface:THREE.Object3D[]=[arena.decorGroup,verge,beacon.group,bridge.group];
    if(recovery)surface.push(recovery.yard.root,recovery.factoryYard.root,recovery.garden.root,recovery.channel.view.bed);
    for(const {body,mesh,state} of physics.bodies){
      if(mesh.parent===scene && body.isFixed() && body.translation().y>=0 &&
        !state.traits.has('MovableBody') && !state.traits.has('CombatUnit'))surface.push(mesh);
    }
    aperture.setFixedSurface(surface);
    for (const { state, mesh } of physics.bodies) {
      foliage.shadeStructures(mesh);
      if (mesh.position.x < -10 && (state.traits.has('ClimbableWall') || state.traits.has('Buoyant'))) {
        reflectInLake(mesh);
      }
    }
  }
  resetArena(false);

  const player = new PlayerController(scene, camera, physics, energy, sound);
  const power=new PowerField(app,physics,recovery,player,sound,feedback);
  const residents=new VillageResidents(scene);
  const villages=new VillageBuilder(physics,assembly);
  const farm=new FarmEstate(physics,assembly);
  const vergeGrass=new ValleyGrass(scene,assembly);
  const woods=new PlateauGrove(scene,atmosphere.liveSunDir);
  const valley=new ValleyWorks(physics);
  const estateCue=document.createElement('div');
  estateCue.className='wa-estate-cue';
  estateCue.hidden=true;
  app.querySelector('#wa-hud')!.append(estateCue);
  camps = new FieldCamps(app,recovery,player,msg=>hud.pushLog(msg),root=>foliage.shadeStructures(root));
  const fieldCamps = camps;
  recoveryHud.onLocate = page => fieldCamps.locateOrder(page);
  fieldCamps.onMorning=()=>{
    selectPhase(climate(),'day',false);
    saveSky();
    atmosphere.setMode('day');
    hud.setTimeModeVisual('day');
  };
  const fieldDesk = camps.desk;
  const emberTower=worldFrame.capture('highlands',()=>new EmberTower(scene,app));
  const lights04=worldFrame.capture('frostlake',()=>new RelayLights(scene,app));
  const skyTarget = arena.landmarks.find(mark=>mark.id==='sky')!.position;
  function routeState(journalOpen=false) {
    const guard = enemies.riftGuards.find((enemy,index) =>
      !highlands.world.destroyedByGameplay.has(`rift.guard.${index}`) && !enemy.body.state.destroyed);
    const recGuide = recovery!.routeGuidance(player.position);
    return {
      regionId:worldFrame.region,
      ember:recovery!.inTrial?undefined:emberGoal(recovery!.state,operators.asGuide),
      relay:recovery!.inTrial?undefined:relayGoal(recovery!.state,player.position,recGuide),
      window:!recovery!.inTrial && (journalOpen || fieldDesk.h.windowRoute)
        ? windowGoal(recovery!.state,player.position,recGuide,recovery!.raining) : undefined,
      activeStop:highlandHud.activeStop, trials:highlands, lake:trial, east:journal, trail,
      garden: recovery!.gardenGuidance(),
      recovery: { ...recGuide, waterMl: recovery!.state.seedbed.waterMl, targetMl: recovery!.state.seedbed.capacityMl },
      core:highlands.world.skyReward, sky:skyTarget, anchor:astraLanding,
      rotor:arena.rotor.mesh.position, wall:arena.riftWall.mesh.position,
      slope:BOWLING_RESET, bowling:bowlingHud.personalBest,
      guard:guard?.body.mesh.position, bossWon:!!astra.unit?.state.destroyed,
      bossActive:!!astra.unit && !astra.unit.state.destroyed, flight:player.flight.unlocked,
    };
  }
  const codex = new DiscoveryCodex(app,hud.discoveredCombos, () => ({state:routeState(true),feet:player.position}));
  let incoming=false;
  function rememberPin(pin?:FieldPin){
    const s=recovery!.state;
    if(recovery!.inTrial||destination==='astra'||s.fieldPin===pin)return;
    if(pin)s.fieldPin=pin;else delete s.fieldPin;
    s.header.revision++;
    recovery!.saveNow();
  }
  function pinOuting(job?:Outing) {
    if(follow(recovery!.state,job,recovery!.inTrial))recovery!.saveNow();
  }
  function selectOuting(job?:Outing) {
    if(recovery!.inTrial||job==='relay'&&connected(recovery!.state)||job==='ember'&&recovery!.state.expedition?.beacon)return;
    shift.unpin();
    fieldDesk.mark('');
    rememberPin();
    pinOuting(job);
    codex.tracking=job??'free';
  }
  function restoreOuting(){
    const track=recovery!.state.expedition?.track;
    if(!recovery!.inTrial&&track)codex.tracking=track;
  }
  fieldDesk.onOuting=selectOuting;
  fieldDesk.onWindowTrack=()=>{
    shift.unpin();pinOuting();rememberPin();codex.tracking='window';
    if(fieldDesk.h.windowRoute)study.mark(fieldDesk.h.windowRoute);
  };
  codex.onTrack=id=>{
    shift.unpin();
    fieldDesk.mark('');
    pinOuting(id==='relay'||id==='ember'?id:undefined);
    if (id==='window') fieldDesk.trackWindow();
    else rememberPin(id==='relay'||id==='ember'?undefined:id);
  };
  let guide: FieldGuide | undefined;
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
  rabbit.then(asset => {
    if (asset) {
      try {
        showcase.setActor(asset.scene,true);
        rig = new RabbitRig(player, asset, operatorLighting);
      } catch (error) {
        console.warn('Unexpected rabbit rig. Using the field operator.',error);
      }
    }
    if (!rig) {
      hud.desk.fallback();
      rig = new OperatorRig(player);
    }
    hud.enableDeploy(rig instanceof RabbitRig);
    startup.ready(rig instanceof RabbitRig);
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
    scale.resetTiming();
    if (settings.resolution !== resolution) resize();
    if (!hud.isTitleVisible() && camera.fov !== settings.fov) {
      camera.fov = settings.fov;
      camera.updateProjectionMatrix();
    }
    highEffects = settings.high;
    effects?.setQuality(highEffects);
    feedback.motion = settings.motion;
    player.steadyCam = settings.steady;
    player.pixelOrbit = settings.pixels==='table';
    if(settings.pixels==='off' && stack){stack.dispose();stack=undefined;}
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
  }, supportsGi, preferredPixels);
  applyGraphics();

  // Wire UI interactions
  let destination: 'field' | 'lake' | 'astra' = 'field';
  function startAtVillage(id:NonNullable<typeof hud.desk.villageLaunch>){
    const [x,z,yaw,pitch]={
      maplevale:[174.6,-283.3,.36,.015],outpost07:[-140,-274,0,.1],
      quarry04:[443,-118,Math.PI,.08],whitecove:[324,286,Math.PI,.1],
    }[id];
    const p=toLocal(id,{x,z,y:sampleWorldHeight(x,z)+.04});
    player.position.set(p.x,p.y,p.z);
    player.yaw=yaw;
    player.pitch=pitch;
    player.group.rotation.y=yaw;
    camera.position.set(p.x+Math.sin(yaw)*6,p.y+2.6,p.z+Math.cos(yaw)*6);
    camera.lookAt(p.x,p.y+1.4,p.z);
    codex.tracking='free';
  }
  function deploymentRegion(): RegionId {
    if (hud.desk.villageLaunch) return hud.desk.villageLaunch;
    if (fromMine) return 'quarry04';
    if (fromRecovery) return 'outpost07';
    if (fromEast) return 'whitecove';
    return destination==='astra' ? 'singularity' : 'frostlake';
  }

  function startAtLake() {
    player.position.set(-22.6, 0, 16.7);
    player.yaw = .12;
    player.pitch = .16;
    player.group.rotation.y = player.yaw;
    camera.position.set(-21.3, 3.9, 24.4);
    camera.lookAt(-22.6, 1.75, 16.7);
    player.setPhase('cryo');
  }

  const mineStatus=document.createElement('div');
  mineStatus.hidden=true;
  mineStatus.className='wa-mine-stream';
  mineStatus.setAttribute('role','status');
  app.append(mineStatus);
  let lastDetail='';
  function updateMineDetail(retry:boolean){
    const deep=recovery?.bridge.deep;
    const inside=at('quarry04') && !!deep && player.position.x>50 && player.position.y< -4;
    if(inside && deep && (deep.detail.state==='idle'||(retry && deep.detail.state==='failed')))void deep.load(retry);
    const state=inside && !minePanel.opened && !hud.isTitleVisible()?deep?.detail.state:'';
    if(state===lastDetail)return;
    lastDetail=state??'';
    mineStatus.hidden=state!=='loading' && state!=='failed';
    if(!mineStatus.hidden)mineStatus.textContent=state==='failed'
      ? '04　轻量机体　·　按 6 重试加载' : '04　采掘机细节载入中　·　可自由探索';
  }
  const mineButton=app.querySelector('#wa-mine-btn');
  const warmMine=()=>{void recovery?.bridge.deep?.load();};
  mineButton?.addEventListener('pointerenter',warmMine);
  mineButton?.addEventListener('focus',warmMine);
  function startAtMine() {
    player.position.set(94.42,-12,-11.43);
    player.yaw=-1.49;
    player.pitch=.375;
    player.setPhase('cryo');
    camera.position.set(87.1,-6.6,-11.96);
    camera.lookAt(114,-18.5,-13);
    codex.tracking='free';
    // The proxy and physics are ready synchronously. Streaming never owns input.
    void recovery?.bridge.deep?.load(true);
    hud.pushLog('转身回岔路　·　右行至实验室，左行至旧矿轨');
  }

  function startAtRecovery(wireStart=false) {
    if(wireStart) {
      // Begin south-west of the hub, in reach of E and clear of the intake.
      const [x,y,z]=CORE_POS;
      const p=toLocal('outpost07',{x:x-3.32,y,z:z+3.6});
      player.position.copy(p);
      player.yaw=-Math.PI/2;
      player.pitch=.12;
      player.group.position.copy(player.position);
      player.group.rotation.y=player.yaw;
      camera.position.set(p.x-7.6,p.y+3.3,p.z+.35);
      camera.lookAt(p.x,p.y+1.7,p.z);
      codex.tracking='free';
      return;
    }
    player.position.set(53.48, 0, 1.32);
    player.yaw = 0;
    player.pitch = .17;
    player.group.position.copy(player.position);
    player.group.rotation.y = player.yaw;
    player.setPhase('cryo');
    camera.position.set(53.48, 3.7, 7.3);
    camera.lookAt(53.48, 1.45, -1);
    codex.tracking = !recovery!.state.rewards.firstIrrigation ? 'recovery'
      : recovery!.gardenGuidance().done ? 'free' : 'garden';
  }

  function startAtEast() {
    player.position.copy(eastStart);
    player.yaw=-.85;
    player.pitch=-.095;
    player.group.rotation.y=player.yaw;
    player.group.position.copy(player.position);
    camera.position.set(54.5,1.86,37.4);
    camera.lookAt(76,1.75,14);
    codex.tracking='east';
  }

  const firstWalk = new FirstWalk();
  const overworld = new OverworldMemory({trial,highlands,journal,trail,arena,energy,physics,bridge});
  function restoreField() {
    if (destination !== 'astra' && !recovery!.inTrial) {
      worldFrame.capture('frostlake',()=>overworld.restore(recovery!.state.overworld));
      if (journal.bloomed) east?.restoreGarden();
      highlandBeacons.update(0,highlands);
      updateLakeVisuals();
    }
  }
  const campsStateChange = recovery.onStateChange;
  recovery.onStateChange = () => {
    incoming=false;
    power.reset();
    shift.reset();
    fieldCamps.escortingRivet=false;
    campsStateChange?.();
    if (recovery!.inTrial || destination === 'astra') return;
    // Import and leaving a temporary yard replace the active world.
    player.lockedTarget=null;
    resetArena(false);
    worldFrame.enter(worldFrame.region,player.position);
    restoreField();
    resumeJourney();
    player.flight.configure(destination,trial.online);
  };
  function resumeJourney(){
    const s=recovery!.state;
    shift.unpin();
    if(s.expedition?.track)codex.tracking=s.expedition.track;
    else if(s.fieldPin)codex.tracking=s.fieldPin;
    else if(fieldDesk.h.windowRoute)codex.tracking='window';
    else if(shift.lit){codex.tracking='free';shift.resume();}
    else if(s.lastRun||trial.online)codex.tracking='free';
    else if(trial.count)codex.tracking='lake';
    hud.pushLog(sample?sample[2]:nextStep(s));
    return codex.tracking;
  }
  hud.onStartClick = (start) => {
    study.mark('start');
    progressGuard.begin(start==='astra');
    player.seated=false;
    void prepareVfxMasks();
    void import('./visuals/FieldEffects').then(({ FieldEffects }) => {
      effects ??= new FieldEffects(physics);
      effects.setQuality(highEffects);
    }).catch(error => console.warn('Field effects unavailable', error));
    // Keep title-screen lighting changes out of the field reaction log.
    hud.clearTransient();
    fromEast=start==='east';
    fromRecovery=start==='recovery';
    fromMine=start==='mine';
    if (!fromMine) surfaceModels.open();
    void import('./player/FieldGuide').then(async ({FieldGuide,guideRecruited})=>{
      if (!guideRecruited() && !fromMine) await surfaceModels.ready;
      const asset=await boundedGlb(characterLoader,adminUrl);
      showcase.setActor(asset.scene,false);
      guide=worldFrame.capture(fromEast?'whitecove':'frostlake',()=>new FieldGuide(app,scene,asset,player,operatorLighting,start));
      if (guide.recruited) hud.pushLog('U　切换管理员');
    }).catch(error=>{ console.warn(error);hud.pushLog('管理员载入失败'); });
    destination = start==='east' || start==='mine' || start==='recovery' ? 'field' : start;
    restoreField();
    codex.tracking = start==='astra' ? 'free' : 'auto';
    player.flight.configure(destination,trial.online);
    player.group.visible = true;
    camera.fov = settings.fov;
    camera.updateProjectionMatrix();
    if (hud.desk.villageLaunch) startAtVillage(hud.desk.villageLaunch);
    else if (fromMine) startAtMine();
    else if (fromRecovery) startAtRecovery(hud.desk.wireLaunch);
    else if (fromEast) startAtEast();
    else if (start === 'lake') startAtLake();
    else if (start === 'astra') startAtAstra(astra, player);
    else camera.position.set(.35, 4.55, 29.78);
    if(sample&&hud.desk.launchMode==='continue'){
      const lake=sample[0]==='lake';
      if(lake)player.position.set(-25,1.6,-.24);
      else if(sample[0]==='market')player.position.set(113.5,0,20.8);
      else player.position.set(101.2,0,25.4);
      player.yaw=lake?.34:0;player.pitch=.22;
      camera.position.copy(player.position).add(new THREE.Vector3(1.4,4,5));
    }
    const region = sample && hud.desk.launchMode==='continue'
      ? sample[0]==='lake'?'frostlake':'whitecove' : deploymentRegion();
    worldFrame.enter(region,player.position);
    player.group.position.copy(player.position);
    player.group.rotation.y = player.yaw;
    input.enterWorld(fromRecovery && !hud.desk.wireLaunch);
    if (settings.pointer === 'free') hud.pushLog('自由鼠标 · 按住右键瞄准转向　G 调整视角');
    else if (fromRecovery && !hud.desk.wireLaunch && settings.pointer === 'context') hud.pushLog('点击场景锁定视角　G 设置鼠标模式');
    sound.playUiSwitch();
    enterEast();
    if (records.astraUnlocked) hud.pushLog('B　切换干员 · Astra 已解锁');
    if (fromEast) hud.pushLog(trail.unlocked?'P 观鲸　·　J 路线图':'给明年的信　·　找四只黄匣　J 候鲸航线');
    if (hud.desk.wireLaunch) hud.pushLog(recovery!.state.grid?.pumpRunning
      ? '07 供电线　·　西岸水泵正在运行'
      : '07 供电线　·　E 起线，向东跑到黄标处左键立塔');
    else if (fromRecovery&&!sample) hud.pushLog(recovery?.state.rewards.firstIrrigation
      ? '北侧洗矿 · 南侧林田　F 查看检修台　J 切换路线'
      : 'F 打开检修台体验住宅，或沿坡道下矿修复首泵。');
    if (hud.desk.launchMode!=='continue' && (fromRecovery||fromEast) && fieldDesk.h.windowRoute) {
      codex.tracking='window';
      hud.pushLog('已续接「给旧城留一盏灯」 · O 查看来信与备粮');
    } else if (fromEast) hud.pushLog(fieldDesk.h.stops[1].restored?'旧城暖窗已点亮 · O 查看回信':'街角有封来信 · 按 O 查看，或 J 追踪旧城暖窗');
    if(start!=='astra')restoreOuting();
    const resumeLake=hud.desk.launchMode==='continue'&&resumeJourney()==='lake'&&!trial.online;
    if(hud.desk.launchMode==='sandbox'||hud.desk.villageLaunch)codex.tracking='free';
    firstWalk.start(resumeLake?'lake':start,trial.online||hud.desk.launchMode==='sandbox',player.position.x,player.position.z);
    if (start === 'astra') hud.pushLog('星矢贴身时按 Space 闪避，或用凝霜打断蓄力');
    if (recovery?.loadWarning) hud.pushLog(recovery.loadWarning);
    if (!(rig instanceof RabbitRig)) hud.pushLog('兔耳干员载入失败，已启用备用模型');
  };

  hud.onSelectPhaseFromWheel = (phase) => {
    input.cancelWheel();
    player.setPhase(phase);
    hud.setWheelOpen(false, phase);
  };

  hud.onTimeModeChange = (mode) => {
    selectPhase(climate(),mode);
    saveSky();
    atmosphere.setMode(mode);
    sound.playUiSwitch();
    hud.pushLog(`时段 · ${TIME_LABELS[mode]}`);
  };

  hud.onToggleMute = () => {
    sound.enabled = !sound.enabled;
    return sound.enabled;
  };

  hud.onPreviewDefeat = () => { graphics.close(); recoveryHud.close(); input.queueDefeatPreview(); };
  let restoreLook = false;
  const showLockHint = (opening = false) => hud.setRelockPrompt(!opening && settings.pointer !== 'free' &&
    !input.isPointerLocked() && !codex.open && !graphics.open && !recoveryHud.open && !fieldDesk.active && !reader.current && !terminal.isOpen);
  fieldDesk.onToggle = open => {
    scale.resetTiming();
    if (open) { power.reset(); fieldCamps.leaveFurniture(); }
    input.clearHeldInputs();
    if (open) {
      stopViewing();
      hud.setWheelOpen(false,player.activePhase);
      restoreLook = terminal.handoff ? restoreLook : input.isPointerLocked();
      input.exitLock();
    } else if (restoreLook) input.requestLock();
    showLockHint(open);
  };
  input.onEscapePressed = () => {
    if(power.busy){ power.requestCancel(); return; }
    minePanel.close();
    stopViewing();
    recoveryHud.close();
  };
  input.onCodexPressed = () => {
    if (!hud.isTitleVisible() && !graphics.open && !fieldDesk.active) {
      recoveryHud.close();
      codex.toggle(true);
    }
  };
  codex.onToggle = graphics.onToggle = open => {
    if(open){power.reset();minePanel.close();}
    if (graphics.open) graphics.measure(renderer.domElement,renderer.getPixelRatio());
    lastTime = performance.now();
    pacer.reset();
    scale.resetTiming();
    input.clearHeldInputs();
    if (open) {
      stopViewing();
      recoveryHud.close();
      hud.setWheelOpen(false, player.activePhase);
      restoreLook = terminal.handoff ? restoreLook : input.isPointerLocked();
      input.exitLock();
    } else if (restoreLook) input.requestLock();
    showLockHint(open);
  };
  let beforeTrial = codex.tracking;
  let yardReturn:{region:RegionId;pos:THREE.Vector3; yaw:number; pitch:number}|undefined;
  recoveryHud.onTrialChange = active => {
    if (active) beforeTrial = codex.tracking;
    hud.clearTransient();
    codex.tracking = active ? recovery!.inLineTrial||recovery!.inHomeTrial ? 'free' : 'garden' : beforeTrial;
    if(active&&recovery!.inHomeTrial){
      yardReturn={region:worldFrame.region,pos:player.position.clone(),yaw:player.yaw,pitch:player.pitch};
      player.position.set(48.85,.2,4);
      worldFrame.enter('outpost07',player.position);
      player.velocity.set(0,0,0);player.yaw=Math.PI/2;player.pitch=.12;
      input.clearHeldInputs();input.exitLock();restoreLook=false;
    }else if(!active&&yardReturn){
      worldFrame.enter(yardReturn.region,yardReturn.pos);
      player.position.copy(yardReturn.pos);player.yaw=yardReturn.yaw;player.pitch=yardReturn.pitch;
      player.velocity.set(0,0,0);input.clearHeldInputs();yardReturn=undefined;
      hud.pushLog('已返回检修院 · 原进度已恢复');
    }
  };
  recoveryHud.onNetwork = port => {
    const relock = restoreLook;
    fieldDesk.open('network', port);
    restoreLook = relock;
  };
  recoveryHud.onToggle = open => {
    input.clearHeldInputs();
    if (open) {
      stopViewing();
      hud.setWheelOpen(false, player.activePhase);
      restoreLook = terminal.handoff ? restoreLook : input.isPointerLocked();
      input.exitLock();
    } else if (restoreLook) input.requestLock();
    showLockHint(open);
  };
  const reader=new Reading(open=>{
    if(!hud.isTitleVisible()) graphics.onToggle?.(open);
    else input.clearHeldInputs();
  });
  app.querySelector('#wa-study-open')?.addEventListener('click',()=>reader.study(study));
  const shift=new NightShift(app,recovery,player,reader,study,{
    guide:()=>!!guide?.recruited,
    astra:()=>records.astraUnlocked,
    controlled:()=>operators.asGuide?'guide':operators.asAstra?'astra':'solo',
    track:goal=>{if(goal==='post')selectOuting();else fieldDesk.trackWindow(goal);},
    say:message=>hud.pushLog(message),
    eligible:()=>at('whitecove') && destination!=='astra' && !recovery!.inTrial && player.hp>0 && !fieldCamps.residentialFocus &&
      (player.locomotion==='grounded'||player.locomotion==='crouching') && !astra.pending && !astra.engaged,
  });
  const terminal = new PrtsTerminal(app, {
    canOpen: () => !hud.isTitleVisible() && !codex.open && !graphics.open && !recoveryHud.open && !fieldDesk.active &&
      !minePanel.opened && !recovery!.ridingLift && !progressGuard.open && !recoveryHud.editor.active,
    read: () => ({
      asGuide: operators.asGuide, asAstra: operators.asAstra,
      guide: !!guide?.recruited, astra: records.astraUnlocked, trial: recovery!.inTrial||destination==='astra',
      story: shift.goal,
    }),
    onStory: () => shift.open(),
    onStudy: () => reader.study(study),
    onRoutes: () => codex.toggle(true),
    onArchive: () => codex.toggle(false),
    onHome: () => {
      if ((astra.unit && astra.engaged && astra.inRange(player.position)) || astra.pending || player.hp <= 0)
        { graphics.onToggle?.(false); hud.pushLog('战斗结束并安全落地后可打开家事簿'); }
      else fieldDesk.openNeighborhood();
    },
    onToggle: (open, handoff) => {
      if (open || !handoff) graphics.onToggle?.(open);
      else {
        input.clearHeldInputs();
        lastTime = performance.now();
        pacer.reset();
      }
    },
  });
  const canShowcase = () => isVisitSafe(player,{
    cableTaut:power.busy,
    combat:!!(astra.pending || (at('singularity') && astra.engaged) || enemies.inCombat ||
      physics.enemyProjectiles.length || shift.active || shift.escorting),
    busy:hud.isTitleVisible() || !!reader.current || terminal.isOpen || progressGuard.open ||
      graphics.open || codex.open || recoveryHud.open || recoveryHud.editor.active ||
      minePanel.opened || recovery!.ridingLift || recovery!.inTrial || destination==='astra' ||
      operators.pending || !!astral?.placing || reveal.active || whaleView.active || !!fieldCamps.currentHome,
  });
  fieldDesk.showcases = {
    entries:()=>showcase.entries(),
    blocked:()=>!showcase.ready ? '正在准备首访影像' :
      !canShowcase() ? '请在非战斗状态下安全落地后复看' : undefined,
    play:id=>canShowcase() && showcase.replay(id),
  };
  input.onPointerLockChange = locked => {
    // The browser can consume Escape before the game receives keydown.
    if(!locked && power.busy)power.requestCancel();
    showLockHint();
  };

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    resize();
    redraw = true;
  });
  document.addEventListener('visibilitychange', () => {
    pacer.reset();
    scale.resetTiming();
    lastTime = performance.now();
    input.clearHeldInputs();
  });

  function retryInput() {
    operators.cancel();
    astral?.reset();
    records.resetFight();
    input.clearHeldInputs();
    hud.clearTransient();
    effects?.reset();
    feedback.reset();
    sound.reset();
    playerWaterRippleTimer = 0;
    sound.playUiSwitch();
    return input.sample(0);
  }

  // 5. Main Simulation & Rendering Loop
  let lastTime = performance.now();
  let titleTime = 0;
  let lastSpRefillToast = -10;
  let playerWaterRippleTimer = 0;

  function frame(now: number): void {
    if (startup.blocked) { lastTime = now; queueFrame(); return; }
    if (document.hidden || !pacer.accept(now,settings.fps)) {
      queueFrame();
      return;
    }
    assembly?.beginFrame();
    const elapsed = Math.max(0, (now - lastTime) / 1000);
    const rawDt = Math.min(elapsed, 0.05);
    startup.sample(now, elapsed, rawDt, hud.isTitleVisible(), recovery?.stepDebtMs);
    lastTime = now;


    if(showcase.active) {
      showcase.frame(Math.min(elapsed,.25),camera.aspect,!reviewing||renderStep,settings.motion===0,()=>draw(0));
      queueFrame();
      return;
    }

    // Reading should never cost the operator a hit or run down a timed relay.
    if(study.recording) study.frame(elapsed,reader.current ?? (
      terminal.isOpen?'terminal':progressGuard.open?'reset':graphics.open?'settings':codex.open?'journal':fieldDesk.active?'desk':
      recoveryHud.open||recoveryHud.editor.active?'workshop':minePanel.opened?'mine':hud.isTitleVisible()?'title':'world'));
    if (terminal.isOpen || reader.current || progressGuard.open || codex.open || (graphics.open && !hud.isTitleVisible())) {
      if (redraw) draw(0);
      queueFrame();
      return;
    }
    // Editing freezes both simulations and leaves the player's view untouched.
    if (fieldDesk.active) {
      fieldDesk.frame();
      if (fieldDesk.consumeRenderRequest() || redraw) draw(elapsed, fieldDesk.building ? fieldDesk.camera : camera);
      queueFrame();
      return;
    }
    if (recoveryHud.editor.active) {
      recoveryHud.editor.frame(editorCamera);
      draw(elapsed, editorCamera);
      queueFrame();
      return;
    }
    let snap = input.sample(rawDt);
    terminal.apply(snap);
    study.sample(snap);

    if (recovery!.ridingLift) {
      const trip=recovery!.advanceLift(rawDt);
      if(trip && !trip.arrived){
        const deck=-20+trip.rise;
        player.position.set(160.47,deck,-12);player.velocity.set(0,0,0);
        player.group.position.copy(player.position);
        player.group.rotation.y=-Math.PI/2;
        player.chargeRatio=0;
        camera.position.set(156.89,deck+2.53,-11.6);camera.lookAt(162,deck+1.31,-12);
        minePanel.travel(recovery!.liftProgress);
        contact.update(player.position);
        draw(elapsed);queueFrame();return;
      }
      minePanel.travel(0);
      input.clearHeldInputs();
      snap=input.sample(0);
      if(trip?.arrived){
        const phase=player.activePhase;
        startAtRecovery();
        worldFrame.enter('outpost07',player.position);
        restoreOuting();
        player.setPhase(phase);
        hud.pushLog('已抵达 07 检修院　·　深井联锁状态已保留','bio');
      }
    }
    if(at('quarry04') && snap.mineMapPressed && player.position.y< -3 && player.position.x>60 && !recoveryHud.open &&
        !hud.isTitleVisible() && player.hp>0 && !snap.tabHeld){
      if(minePanel.opened)minePanel.close();
      else minePanel.open(player.position,player.yaw);
      player.chargeRatio=0;
      input.clearHeldInputs();sound.playUiSwitch();
      snap=input.sample(0);
    }
    updateMineDetail(!!snap.retryDetailPressed);
    if(minePanel.opened){
      if(snap.interactPressed&&!recovery!.inTrial&&!connected(recovery!.state)){
        selectOuting(codex.tracking==='relay'?undefined:'relay');
        minePanel.open(player.position,player.yaw);
      }
      if(snap.mineMapStep || snap.mineCluePressed){
        minePanel.change(player.position,player.yaw,snap.mineMapStep??0,!!snap.mineCluePressed);
        sound.playUiSwitch();
      }
      queueFrame();return;
    }

    // Allow Time-of-Day & Mute hotkeys even during title showcase
    if (snap.cycleTimePressed) {
      const next = atmosphere.cycleMode();
      selectPhase(climate(),next);
      saveSky();
      hud.setTimeModeVisual(next);
      sound.playUiSwitch();
      hud.pushLog(`时段 · ${TIME_LABELS[next]}`);
    }
    if (snap.cycleWeatherPressed) {
      weather.cycle();
      saveWeather();
      if (!hud.isTitleVisible()) hud.pushLog('天气 · '+weatherNames[weather.mode]);
    }
    if (snap.toggleMutePressed) {
      sound.enabled = !sound.enabled;
      hud.setMuteVisual(!sound.enabled);
    }

    // Keep the 4.6 s sky blend independent of the simulation timestep clamp.
    if (hud.vista.active || !hud.isTitleVisible()) {
      void prepareSurfaces();
      if (hud.vista.active || player.position.y >= -3) {
        surfaceModels.open();
        void enemies.prepareSlugs(loadSlug);
        void enemies.prepareGuard(loadGuard);
      }
    }
    updateSurfaces(rawDt);
    updateVfxMasks(rawDt);
    const cycle = climate();
    if (lastFront !== cycle.front) {
      weather.restore(cycle.front);
      lastFront = cycle.front;
    }
    const period=phases[phaseIndex(cycle)];
    if (atmosphere.currentMode!==period) {
      atmosphere.setMode(period);
      hud.setTimeModeVisual(period);
    }
    recovery!.raining = weather.state.rain > .45;
    recovery!.sheltered = physics.climate.shelter.protectedAt(player.position);
    weatherPanel.update(recovery!.sheltered);
    const fighting = at('singularity') && astra.unit && astra.engaged && player.hp > 0 && astra.inRange(player.position);
    const skyWeight = !fighting ? 0 : astra.phase === 1 ? .38 : astra.phase === 2 ? .85 : 1;
    atmosphere.update(elapsed,weather.state,skyWeight,at('quarry04')||at('outpost07')?player.position.y:0);
    setGroundWeather(weather.state, atmosphere.liveHorizonColor);
    water.setWeather(weather.state);
    arena.updateDecor(rawDt, hud.isTitleVisible());
    const onTitle=hud.isTitleVisible();
    const shot=hud.vista.active ? hud.vista.shot : titleShots[hud.desk.preview];
    const viewsEast=onTitle && shot.position[0]>=EAST_SEAM;
    if(viewsEast) {
      if(!hud.desk.quarryPreview)surfaceModels.open();
      enterEast();
    }
    const daylight=THREE.MathUtils.smoothstep(atmosphere.sunLight.intensity,1.22,4.5);
    const mayWatch=!power.busy && at('whitecove') && !shift.active && !onTitle && !!east && !astra.engaged && !astra.pending && player.hp>0 &&
      player.position.x>=EAST_SEAM && (player.locomotion==='grounded'||player.locomotion==='crouching');
    const court=courtView.frame(player,snap,rawDt,camera.aspect,mayWatch && !whaleView.active && !operators.pending);
    const watching=court ?? whaleView.frame(snap,rawDt,camera.aspect,mayWatch && trail.unlocked,east?.orbitTime);
    eastHud.viewing(!!watching,court?(player.seated?'court':'jib'):undefined);
    if (watching) guide?.hide();
    if(!onTitle && snap.watchPressed && !watching && (!mayWatch || !trail.unlocked)) {
      hud.pushLog(!trail.unlocked ? '按 J 追踪候鲸航线，恢复三处航标后可观鲸' : '在东线旧城安全落地后按 P 观鲸');
    }
    water.update(
      rawDt,
      atmosphere.liveHorizonColor,
      atmosphere.liveZenithColor,
      atmosphere.liveSunColor,
      atmosphere.liveSunDir
    );
    foliage.update(rawDt, player.position, atmosphere.liveSunColor, atmosphere.hemiLight.color, atmosphere.liveSunDir);

    plants.update(foliage.windTime, player.position, atmosphere.liveSunColor, atmosphere.hemiLight.color, atmosphere.liveSunDir);
    if(watching){
      fieldCamps.hide();
      east?.update(journal,trail,foliage.windTime,rawDt,daylight,weather.state.rain,watching,null);
      const wasVisible=player.group.visible;
      if(court) {
        operators.update(rawDt,atmosphere.liveSunColor,rig);
        contact.updatePreview(player.seated?undefined:player.group.position);
      } else player.group.visible=false;
      draw(elapsed,watching);
      player.group.visible=wasVisible;
      queueFrame();
      return;
    }
    if (hud.isTitleVisible()) {
      updateLakeVisuals();
      if (!hud.vista.active) titleTime += Math.min(elapsed, .1);
      const preview = hud.desk.preview;
      astraHud.showAnchor(!hud.vista.active && preview === 'astra', titleTime);
      const previewFrame=viewsEast && !east ? titleShots.field : shot;
      player.seated='seated' in previewFrame && previewFrame.seated===true;
      frameVista(camera,player.group,previewFrame,titleTime);
      // The title and the inspection cameras carry R47 local coordinates.
      // Preview only changes residency. It never calls the gameplay clock.
      const [x,y,z]=previewFrame.position;
      const region:RegionId = y<0 && x>60 ? 'quarry04'
        : x>=62 ? 'whitecove' : x>39 ? z>13?'maplevale':'outpost07'
        : x< -9 && z>20 ? 'singularity' : x< -18 && z> -25 ? 'frostlake' : 'highlands';
      worldFrame.enter(region,camera.position);
      east?.update(journal,trail,foliage.windTime,rawDt,daylight,weather.state.rain,camera,null);
      if (!rig) player.group.visible = false;
      else if (player.group.visible) rig.update(rawDt,atmosphere.liveSunColor);
      contact.updatePreview(player.group.visible && !player.seated ? player.group.position : undefined);
      draw(elapsed);
      queueFrame();
      return;
    }

    if (!recoveryHud.open && (snap.buildPressed || snap.atlasPressed || snap.inventoryPressed || snap.freightPressed || snap.networkPressed) && !snap.tabHeld) {
      if (fighting || astra.pending || player.hp <= 0) hud.pushLog('战斗结束并安全落地后可打开营造台');
      else if (snap.buildPressed && !fieldDesk.canBuild) {
        hud.pushLog('请在地表站稳后建造，O 可查看地图');
      } else {
        const home = snap.buildPressed && fieldCamps.currentHome;
        if (home) fieldDesk.open('studio',String(home.id));
        else if(snap.buildPressed&&codex.tracking==='window'&&fieldDesk.h.windowRoute==='garden'&&
          fieldDesk.h.cargo.grain<4&&!fieldDesk.h.pieces.some(p=>p.kind==='plot'&&p.at))fieldDesk.openPlot();
        else fieldDesk.open(snap.networkPressed ? 'network' : snap.freightPressed ? 'freight' : snap.inventoryPressed ? 'pack' : snap.atlasPressed ? 'atlas' : 'build');
        queueFrame();
        return;
      }
    }
    if (recoveryHud.open) {
      if (fighting) {
        recoveryHud.close();
      } else {
        recovery!.update(rawDt, rawDt, true);
        recoveryHud.update(null, false, true);
        draw(elapsed);
        queueFrame();
        return;
      }
    }

    if (snap.toggleHintsPressed) {
      hud.toggleHints();
    }

    snap.resetPressed = progressGuard.consumeReset(snap.resetPressed);
    if (progressGuard.open) { input.clearHeldInputs(); queueFrame(); return; }
    if (snap.resetPressed) {
      recoveryHud.close();
      operators.cancel();
      player.lockedTarget=null;
      shift.reset();
      power.reset();
      resetArena(true);
      restoreField();
      player.resetPosition();
      player.flight.configure(destination,trial.online);
      if (hud.desk.villageLaunch) startAtVillage(hud.desk.villageLaunch);
      else if (fromMine) startAtMine();
      else if (fromRecovery) startAtRecovery(hud.desk.wireLaunch);
      if (fromEast) startAtEast();
      if (destination === 'lake') startAtLake();
      if (destination === 'astra') startAtAstra(astra, player);
      worldFrame.enter(deploymentRegion(),player.position);
      restoreOuting();
      if(!recovery!.inTrial&&destination!=='astra'&&hud.desk.launchMode!=='sandbox'&&!hud.desk.villageLaunch)resumeJourney();
      playerWaterRippleTimer = 0;
      hud.pushLog('PRTS 实验场已重置！所有物件、炮台与 SP 恢复初始状态（复苏账本已保留）');
      sound.playUiSwitch();
    } else if (at('singularity') && retryAstra(astra, supplies, player, destination === 'astra', snap)) {
      snap = retryInput();
      hud.pushLog('Astra 再战　生命与技力已恢复，探索进度已保留');
    } else if (snap.retryPressed && !snap.tabHeld && player.hp<=0 && !astra.pending) {
      const site = recoverField(player,highlands.world,destination==='lake',fromEast);
      snap = retryInput();
      hud.pushLog('已返回'+site+'　生命与技力已恢复，探索进度已保留');
    }

    if (snap.previewDefeatPressed && !snap.resetPressed && !operators.asGuide && !operators.asAstra && rig instanceof RabbitRig) {
      player.toggleDefeatPreview();
    }
    const canSwitch = !snap.resetPressed && player.locomotion !== 'defeated' && player.hp > 0;
    if (!canSwitch) input.cancelWheel();
    const wheelOpen = snap.tabHeld && canSwitch;
    if (snap.guidePressed && canSwitch && !wheelOpen && !operators.pending) {
      if (!guide?.recruited) hud.pushLog('在自由沙盒、寒湖或东线起点与管理员交谈后解锁');
      else {
        operators.toggleGuide(guide.operator);
        hud.setOperator(operators.asAstra,operators.asGuide);
        sound.playUiSwitch();
        hud.pushLog(operators.asGuide ? '管理员接替　U 切回上一位干员' : '交接完成');
      }
    } else if (snap.operatorPressed && canSwitch && !wheelOpen && operators.asGuide) {
      hud.pushLog('按 U 结束管理员交接，再按 B 切换 Astra');
    } else if (snap.operatorPressed && canSwitch && !wheelOpen) {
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

    const gridAllowed=!recovery!.inTrial && destination!=='astra';
    power.input(snap,rawDt,gridAllowed,canSwitch && !operators.asAstra && !operators.asGuide &&
      !operators.pending && !player.seated && !fieldCamps.currentHome && !wheelOpen && !snap.resetPressed &&
      !reveal.active && !reader.current && !shift.escorting && !astra.pending && !fighting &&
      !enemies.inCombat && !player.lockedTarget && !player.swinging && player.castTimer<=0 &&
      player.chargeRatio<=0 && !player.damage.immunity && !physics.enemyProjectiles.length);
    const worldScale = wheelOpen ? 0.2 : player.getTimeScale();
    const scaledDt = rawDt * worldScale;

    const poseDt = feedback.beginFrame(rawDt, worldScale < 1 || player.locomotion === 'defeated');
    effects?.flashes.update(scaledDt, rawDt);
    player.trailBoots = !astra.engaged && hasGear(recovery!.state.homestead,'boots');
    player.rested = !astra.engaged && !!recovery!.state.homestead?.neighbors?.rested;
    player.fieldRation = !astra.engaged && (!!recovery!.state.ecology?.buffTicks || !!recovery!.state.homestead?.neighbors?.fed);
    player.update(rawDt, fieldCamps.guideWalk(snap,rawDt,!!fighting || wheelOpen || !!astra.pending), wheelOpen, poseDt);
    if (worldFrame.follow(player.position,camera.position,player.group.position)) {
      player.lockedTarget = null;
      effects?.reset();
    }
    fieldCamps.poseAtHome();
    power.render(rawDt);
    const globalFeet=toWorld(worldFrame.region,player.position);
    const origin=worldFrame.origin;
    const district=recovery!.state;
    chunks.wetness.value=weather.state.wet;
    residents.update(globalFeet,origin);
    villages.update(globalFeet,origin,rawDt,daylight,district.grid,weather.state.wet);
    farm.update(district,globalFeet,origin,rawDt);
    vergeGrass.update(globalFeet,origin,rawDt);
    woods.update(globalFeet,origin,rawDt,daylight,district.grid);
    valley.update(globalFeet,origin,rawDt,weather.state.wet);
    if (reviewing) frameSurvey?.();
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
    if (at('singularity')) astra.beforeStep(scaledDt, player);
    if (at('singularity') && astra.unit && astra.engaged) supplies.update(scaledDt, player.position);
    enemies.beforeStep(scaledDt, player, !!astra.unit, astra.pending,
      !recovery!.inTrial && codex.tracking==='relay' && !recovery!.state.expedition?.shore);
    astral?.beforeStep(scaledDt);
    if (at('quarry04') && player.locomotion==='grounded') recovery?.bridge.deep?.scale.push(player.position,player.velocity);
    physics.step(scaledDt, player.damage);
    enemies.afterStep(scaledDt, player);
    const formal=!recovery!.inTrial && destination!=='astra';
    shift.tick(scaledDt,formal);
    fieldCamps.escortingRivet=shift.movingRivet;
    recovery!.update(scaledDt, rawDt, true, true);
    fieldCamps.sync(false,rawDt);
    clearings.sync(recovery?.state.homestead?.studios, recovery?.state.homestead?.tiles);
    const beacons=at('whitecove') ? east?.step(trail,scaledDt,player)??0 : 0;
    const grew=at('whitecove') && (east?.observe(journal)??false);
    if(beacons){
      passageSites.forEach((site,i)=>{
        if((beacons & (1<<i))===0)return;
        sound.playReady(site.phase);
        hud.pushLog(site.message+'　候鲸航线 '+trail.count+'/3',site.phase);
      });
      if(trail.complete) sound.playPassage();
    }
    if (at('singularity')) astra.afterStep(scaledDt, player, atmosphere.liveSunColor, highEffects);
    // Resolve enemy counterplay first if both fields catch the same object.
    astral?.afterStep(scaledDt,highEffects);
    astra.updateWanderer(scaledDt, player, atmosphere.liveSunColor, !at('singularity') || operators.asAstra);
    const unit = astra.unit;
    const wasUnlocked = records.astraUnlocked;
    const alive = player.hp > 0 && player.locomotion !== 'defeated';
    if (unit && at('singularity')) {
      records.fight(activeUnit === unit ? elapsed : 0, unit, astra.inRange(player.position),
        unit.state.destroyed && !unit.removedSilently && unit.state.hp <= 0,
        !alive);
    }
    records.observeAstra(unit,alive);
    if (!wasUnlocked && records.astraUnlocked) hud.pushLog('干员解锁 · Astra　按 B 切换操控');
    const use = !reader.current && snap.interactPressed && !wheelOpen && !snap.resetPressed;
    const talking = guide?.frame(rawDt,atmosphere.liveSunColor,player.position,at(fromEast?'whitecove':'frostlake') && canSwitch && !wheelOpen && !fighting && !fieldCamps.residentialFocus,
      operators.asGuide,use,highlands,records.astraUnlocked);
    if(talking && use) study.mark('guide');
    const interact = use && !talking;
    if (at('highlands') && interact && arena.bowling.canReset(player)) {
      const reset=arena.bowling.reset(player);
      if (reset==='reset') {
        sound.playUiSwitch('cryo');
        hud.pushLog('已重摆球道 · 信标和探索进度保留','cryo');
      } else if (reset==='blocked') hud.pushLog('箱位或靶位被挡住了，移开物体再重摆');
    }
    if (at('singularity') && interact && !astra.unit && !astra.pending && atAstraAnchor(player)) void astra.summon();
    astraHud.update(astra, player, foliage.windTime, destination === 'astra', records.astraUnlocked, operators.asAstra);
    const previousCount = highlands.count;
    const beforeRelays=trial.count;
    const wasOnline = trial.online;
    if (at('frostlake')) trial.update(scaledDt, player, physics.bodies, interact);
    highlands.update(at('highlands')?scaledDt:0,player,trial.online,at('highlands') && interact);
    if(trial.count>beforeRelays){
      study.mark('reaction');
      for(let n=beforeRelays+1;n<=trial.count;n++) study.mark(n===1?'relay1':n===2?'relay2':'relay3');
    }
    highlandBeacons.update(scaledDt,highlands);
    if (at('frostlake')) bridge.update(physics, trial.restored, player.position);
    updateLakeVisuals();
    if (highlands.count > previousCount) {
      records.beacons(highlands.lake,highlands.rift,highlands.tower);
      player.hp = player.maxHp;
      energy.resetAll();
      arena.updateBeacons(highlands.rift,highlands.lake,highlands.tower);
      if (!wasOnline && trial.online) {
        study.mark('bridge');
        incoming=formal&&mayCall(hud.desk.launchMode,codex.tracking,recovery!.state);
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
        hud.pushLog('高原三站 3/3 · 晴空复苏　前往 SKY+ 拾取强化谐振核心', 'cryo', 'highland_restored');
      }
    }
    effects?.preview.update(player, camera, snap.aimHeld && !wheelOpen && !astral?.placing, rawDt);
    foliage.wind.update(scaledDt, player, physics);
    foliage.syncReactions();
    grassFire.update(scaledDt, foliage.windTime);
    water.syncContacts(physics.bodies);
    contact.update(player.seated ? undefined : player.position);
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

    const well = at('singularity') ? astra.wellLight(player.position) : undefined;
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
    const cutaway = reveal.update(rawDt, snap, feedback.motion, camera.aspect);
    if (at('whitecove')) east?.update(journal,trail,foliage.windTime,rawDt,daylight,weather.state.rain,cutaway??camera,codex.tracking);
    eastHud.update(rawDt,player,journal,at('whitecove') && interact,at('whitecove') && alive && !shift.escorting && !wheelOpen && !cutaway && !fighting,
      grew,trail,beacons,codex.tracking);

    if (destination !== 'astra') overworld.sync(recovery!);

    // Arbitrate F interaction strictly after existing guide, bowling, Astra, consoles, letters, and seat.
    const standing = player.locomotion === 'grounded' || player.locomotion === 'crouching';
    const existingTarget = !!talking || (at('highlands') && arena.bowling.canReset(player)) ||
      (at('singularity') && !astra.unit && !astra.pending && atAstraAnchor(player)) ||
      (at('frostlake') && trial.atConsole && trial.count === 3 && !trial.online) ||
      (at('highlands') && highlands.atConsole !== null) ||
      (at('whitecove') && standing && letters.some((_, i) => nearReceiver(player.position, i))) ||
      (at('whitecove') && standing && !!courtHint(player));
    const recEligible = alive && !wheelOpen && !cutaway && !fighting && standing && !existingTarget;
    const windTower=emberTower.update(recovery!.state,player.position,recovery!.inTrial,
      at('highlands') && recEligible&&!fieldCamps.residentialFocus,operators.asGuide,foliage.windTime);
    if(windTower&&interact&&raiseBeacon(recovery!.state,player.position,operators.asGuide,recovery!.inTrial)){
      recovery!.saveNow();
      hud.pushLog('熔燃信标点亮 · 南风塔恢复上升气流，跳起后按 Space','thermal');
    }
    const shore=lights04.update(recovery!.state,player.position,recovery!.inTrial,at('frostlake') && recEligible&&!fieldCamps.residentialFocus);
    if(shore&&interact&&latchShore(recovery!.state,player.position,enemies.relayCleared,recovery!.inTrial)){
      if(!connected(recovery!.state))selectOuting('relay');
      recovery!.saveNow();
      hud.pushLog(connected(recovery!.state)?'冰岸回电 · 北岸航灯依次亮起':'岸端已闭合 · 去 04 井复位另一端');
    }
    const recCandidate = recovery!.findInteractable(player.position, recEligible&&!shore&&!windTower);
    if (interact && recCandidate && !existingTarget) {
      recovery!.performInteract(recCandidate);
    }
    const nearYard = (at('outpost07') && player.position.x >= 36 && player.position.x <= 64 &&
      player.position.z >= -46 && player.position.z <= 22) ||
      (at('maplevale') && Math.hypot(player.position.x-56,player.position.z-20)<8);
    const downShaft=at('quarry04') && player.position.x>60 && player.position.y< -3;
    const mineCue=downShaft && recCandidate?.kind==='deep_mine';
    minePanel.update(player.position,player.yaw,downShaft && alive && !wheelOpen && !cutaway && !hud.isTitleVisible(),
      snap.aimHeld,mineCue?recCandidate.prompt:undefined);
    if(!downShaft && recovery!.navigator.tracking!=='auto')recovery!.navigator.reset();
    const showRecMonitor = nearYard || codex.tracking === 'recovery' || codex.tracking === 'garden' ||
      !!recovery!.state.bench.activeJob || recovery!.state.pump.lastReason === 'RUNNING';
    recoveryHud.update(mineCue?null:recCandidate,
      showRecMonitor && !fieldCamps.currentHome && !downShaft && !cutaway && !wheelOpen && alive, !hud.isTitleVisible());

    const route = routeState();
    const pin = codex.tracking;
    codex.tracking = advanceTracking(pin, route, player.position);
    if(pin!==codex.tracking){
      if(pin==='relay'||pin==='ember')pinOuting();
      else if(pin===recovery!.state.fieldPin)rememberPin(codex.tracking==='garden'?'garden':undefined);
    }
    if(formal&&pin==='window'&&study.recording){
      if(fieldDesk.h.pieces.some(p=>p.kind==='plot'&&p.at))study.mark('plot');
      if(fieldDesk.h.cargo.grain>=4)study.mark('grainFull');
    }
    const canGuide = !cutaway && !wheelOpen && !astra.pending && !fighting && alive;
    const atLane = at('highlands') && canGuide && inBowlingLane(player.position) &&
      (pin==='slope' || pin==='auto' || pin==='free' || arena.bowling.canReset(player));
    bowlingHud.update(arena.bowling,player,atLane);
    const homeView = fieldCamps.homeView(rawDt,{dir:atmosphere.liveSunDir,day:daylight,rain:weather.state.rain});
    const freeF=recEligible && !recCandidate && !shore && !windTower;
    const post=freeF && shift.claimsF();
    if(post && interact)shift.interact();
    const wasLit=shift.lit;
    const bio=player.activePhase==='bio';
    const resident=greeter(globalFeet);
    const estateHint=freeF && !post && formal && canGuide && !power.busy && !fieldCamps.currentHome &&
      !shift.active && !enemies.inCombat && !reader.current && !talking &&
      (resident ? 'F　交谈 · '+resident.name : farm.prompt(district,globalFeet,bio));
    estateCue.hidden=!estateHint;
    if(estateHint){
      if(estateCue.textContent!==estateHint)estateCue.textContent=estateHint;
      if(interact){
        if(resident)hud.pushLog(resident.name+'　'+resident.text);
        else {
          const message=farm.interact(district,globalFeet,bio);
          if(message){recovery!.saveNow();hud.pushLog(message);}
        }
      }
    }
    const outdoor=fieldCamps.update(freeF && !post && !estateHint && !shift.active,
      canGuide && !atLane && !shift.active && !estateHint,interact && !post && !estateHint,hudState.yawDeg);
    if(formal&&!wasLit&&shift.lit){
      study.mark('window');
      if(pin==='window'||pin==='auto'){codex.tracking='free';rememberPin();shift.resume();}
      hud.pushLog('暖窗以西的候车牌翻过来了 · 回车查看主线');
    }
    const storyMarker=shift.show(formal && canGuide && !downShaft && !fieldCamps.currentHome && !outdoor,post,hudState.yawDeg);
    if (canGuide && !reveal.active && !recCandidate && !recovery!.inTrial && !downShaft && !fieldCamps.currentHome) {
      const tip=firstWalk.step(rawDt,{x:player.position.x,z:player.position.z,phase:player.activePhase,
        nearLake:trial.nearLake,relays:trial.count,reached:trial.online,casting:snap.lmbReleased,
        aiming:snap.aimHeld,free:!!outdoor || (pin!=='auto' && pin!=='lake')});
      if (tip&&!trial.online) hud.pushLesson(tip);
    }
    if(incoming&&(!formal||!mayCall(hud.desk.launchMode,codex.tracking,recovery!.state)))incoming=false;
    const offer=incoming&&canGuide&&!reveal.active&&!reader.current&&!outdoor&&!downShaft&&!fieldDesk.active;
    const routeMarker = highlandHud.update(route,player,codex.tracking,canGuide && !incoming && !storyMarker && !atLane && !outdoor && !downShaft);
    const focus = storyMarker ?? outdoor;
    const tracking = focus ? projectLandmark(focus,worldFrame.region) : routeMarker;
    const compassLandmarks = [
      ...arena.landmarks,
      { id:'garden', label:'枫蜜河谷农庄', shortCode:'R-02', color:'#edd77f', position:{x:56,y:1,z:20} },
      { id:'quarry04', label:'04 号深井入口', shortCode:'04', color:'#8ad2ec', position:{x:53,y:0,z:-3} },
      { id: 'recovery', label: '07号站检修院', shortCode: 'R-01', complete: recovery!.state.rewards.firstIrrigation, color: '#38bdf8', position: { x: 52.8, y: 1.5, z: 5.8 } },
    ].map(mark=>projectLandmark(mark,worldFrame.region));
    hud.update(rawDt, hudState, compassLandmarks, camera, tracking,
      at('singularity') && (canRetryAstra(astra,player,destination==='astra') || astra.pending));
    flightHud.update(player);
    if (astral) astralHud?.update(player,astral,wheelOpen);
    const localLake = !tracking || tracking.id==='lake' || (trial.online && trial.restored<1);
    lakeHud.update(trial, player.position, camera, at('frostlake') && (localLake || !!cutaway) && !wheelOpen && player.locomotion !== 'defeated', !!cutaway, hudState.yawDeg);
    contextHint.update(player,!storyMarker && !recCandidate && !cutaway && !wheelOpen && !snap.aimHeld,astral?.placing && astral.placementValid);
    draw(elapsed, cutaway ?? (snap.aimHeld ? undefined : homeView), cutaway || homeView ? 0 : feedback.speedFeel);
    feedback.restoreCamera(camera);
    // The fixed-clock M0 regression tour must not acquire a new save event.
    if((!reviewing || location.hash==='#arrivals') && !offer && !cutaway && !wheelOpen &&
        !snap.aimHeld && !talking && !fieldDesk.active && !snap.interactPressed) {
      const visit=visitAt(toWorld(worldFrame.region,player.position));
      if(visit && !showcase.visits.has(visit)) showcase.arrive(visit,canShowcase());
    }
    if(offer){
      incoming=false;
      codex.tracking='free';
      junction(reader,()=>shift.open(),id=>{
        codex.tracking=id;
        codex.onTrack?.(id);
        reader.close();
        hud.pushLog(id==='free'?'自由探索 · 回车收听广播 · J 改道':nextStep(recovery!.state));
      },!highlands.rift?'golf':!highlands.tower?'tower':highlands.world.skyReward!=='amplified'?'sky':'east',
        !recovery!.state.rewards.firstIrrigation?'recovery':'garden');
    }
    queueFrame();
  }

  function queueFrame() {
    if (!reviewing) requestAnimationFrame(frame);
  }

  // Dedicated local Vite mode only. Playwright advances the actual frame loop
  // with a fixed clock and the usual title, weather, rigs and renderer.
  if (import.meta.env.DEV && import.meta.env.MODE === 'review') {
    const { mountReview } = await import('./review/ArtReview');
    surfaceModels.open();
    enterEast();
    sound.enabled = false;
    mountReview({
      recovery:recovery!,
      renderer, settings, atmosphere, weather, hud, player, camera, applyGraphics, supportsGi,
      ready: () => !!rig && !!east,
      chunks: () => chunks.stats(), showcase, power, villages, farm,
      waitForProps: async () => { await Promise.all([recovery?.bridge.deep?.load(),east!.ready, enemies.prepareSlugs(loadSlug), enemies.prepareGuard(loadGuard)]); },
      waitForVisitor: () => astra.updateWanderer(0, player, atmosphere.liveSunColor, operators.asAstra),
      step(paint, survey) {
        renderStep = paint;
        frameSurvey = survey;
        frame(lastTime + 1000/60);
      }
    });
  }
  queueFrame();
}

bootstrap().catch((err) => {
  startup.fail();
  console.error('WildArk failed to start:', err);
});
