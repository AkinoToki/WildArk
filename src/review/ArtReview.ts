import { toWorld, toLocal, nearestRegion } from '../world/WorldRegistry';
import { sampleWorldHeight } from '../world/WorldTerrain';
import type { PerspectiveCamera, WebGLRenderer } from 'three';
import type { GraphicsSettings } from '../core/GraphicsSettings';
import type { WeatherCycle, WeatherKind } from '../core/Weather';
import type { PlayerController } from '../player/PlayerController';
import type { PrtsHud } from '../ui/PrtsHud';
import type { AtmosphereController, TimeOfDayMode } from '../visuals/AtmosphereController';
import { prepareSurfaces } from '../visuals/SurfaceFinish';
import { prepareVfxMasks } from '../visuals/VfxMasks';
import { ruinVistas, vistas, type Frame } from '../visuals/VistaCamera';

import type { RecoveryController } from '../recovery/world/RecoveryController';
import { createFactoryState,deployStarterLine,deployTwinLines,placeMachine,stepFactory } from '../recovery/sim/factory';
import { createRecoveryWorld,stepRecovery } from '../recovery/sim/engine';
import { releaseTour, tourPower } from './ReleaseTour';
import { reviewSky } from './reviewSky';
interface Context {
  villages:import('../world/VillageBuilder').VillageBuilder;
  farm:import('../world/FarmEstate').FarmEstate;
  power:import('../power/PowerField').PowerField;
  showcase:import('../cinematic/RegionShowcase').RegionShowcase;
  recovery:RecoveryController;
  renderer:WebGLRenderer;
  settings:GraphicsSettings;
  atmosphere:AtmosphereController;
  weather:WeatherCycle;
  hud:PrtsHud;
  player:PlayerController;
  camera:PerspectiveCamera;
  supportsGi:boolean;
  ready():boolean;
  chunks(): Record<string,number>;
  waitForProps():Promise<void>;
  waitForVisitor?():Promise<void>|void;
  step(paint:boolean,survey?:()=>void):void;
  applyGraphics():void;
}

// Fixed third-person checkpoints for comparing the same unrepaired field.
// Use as a separate series, e.g. --views vergeStart,rill,breach,seed,corner.
// Only a camera survey. The regular Playwright route drives actual inputs.
const fieldViews:Record<string,readonly [number,number,number,number]>={
  vergeStart:[0,21, .27,.13],
  iceLine:[-5.95,9.2,0,.57],
  iceAway:[-5.95,12.68,0,.28],
  behind:[-5.95,9.38,0,.13],
  rill:[-3.8,17.6,.31,.28],
  breach:[-3.65,12.65,.94,.31],
  seed:[-7.1,6.55,.75,.32],
  dredge:[-6.82,20.93,-.065,.34],
  plat:[-10.32,21.17,-.51,.32],
  clay:[-7.09,22.31,.21,.4],
  breachIn:[-5.81,13.84,.18,.28],
  northBank:[-6.18,5.3,3.16,.26],
  ebb:[-9.52,7.84,-1.26,.18],
  lakeTip:[-12.84,10.06,1.1,.145],
  fordStep:[-15.41,5.87,1.28,.14],
  lakeCorner:[-18.44,10.48,.71,.085],
  mount:[-3.58,18.61,.41,-.09],
  routeLamps:[1.38,17.16,.56,.11],
  courtDoor:[0.42,28.46,.37,.16],
  bridgeToe:[-4.18,11.23,1.12,-.19],
  corner:[107.75,26.2,-.60,.17],
  counter:[108.5,25.65,-.73,.055],
};

// These additional cameras are only staged in the title's virtual player rig.
const extra:Record<string,Frame>={
  // District studies. These are actual world positions; keep the virtual
  // visitor at deck height while surveying a street, bridge or cave.
  sorterLine:{position:[41.39,2.93,-3.92],target:[42.62,.863,-6.39],fov:61,traveller:[40.91,-5.17,-.7],surfaceY:.035},
  drive:{position:[42.32,1.68,-9.94],target:[43.50,.53,-8.51],fov:46,traveller:[42.48,-8.87,-2.43],surfaceY:.035},
  closeLine:{position:[42.63,2.23,-4.07],target:[42.48,.88,-6.53],fov:55,traveller:[41.77,-5.17,-.44],surfaceY:.035},
  followLine:{position:[39.32,2.92,-1.08],target:[43.61,1.12,-6.17],fov:61,traveller:[41.53,-5.1,-.76],surfaceY:.035},
  singleLine:{position:[46.15,8.47,2.11],target:[43.27,.42,-6.22],fov:49,traveller:[40.94,-3.94,-1],surfaceY:.035},
  twinLine:{position:[46.15,8.47,2.11],target:[43.27,.42,-6.22],fov:49,traveller:[40.94,-3.94,-1],surfaceY:.035},
  service0:{position:[53.98,1.96,8.3],target:[52.5,.88,5.8],fov:52,traveller:[52.02,7.24,-.32],surfaceY:.02},
  adit:{position:[52.5,-5.56,-34.68],target:[60.3,-5.25,-35.1],fov:68,traveller:[55.2,-34.93,-1.57],surfaceY:-7.2},
  steps04:{position:[92.87,-11.07,-20.54],target:[113,-19.85,-13.67],fov:79,traveller:[95.32,-18.84,-1.74],surfaceY:-15.03},
  wheelhouse:{position:[88.3,-8.23,-14.42],target:[113.5,-18.12,-10.8],fov:74,traveller:[94.31,-11.83,-1.57],surfaceY:-12},
  quarry:{position:[90.32,-7.56,-11.85],target:[113,-18.1,-12.7],fov:75,traveller:[94.53,-10.84,-1.32],surfaceY:-12},
  gantry04:{position:[99.3,-9.42,-38.9],target:[117.2,-9.48,-36.35],fov:74,traveller:[103.1,-38.15,-1.55],surfaceY:-12},
  winch04:{position:[145.3,-8.83,-31.08],target:[146,-10.1,-40.19],fov:82,traveller:[145.95,-33.45,.2],surfaceY:-12},
  dock04:{position:[153.05,-17.48,-11.8],target:[161,-18.58,-12],fov:72,traveller:[156.1,-11.49,-1.7],surfaceY:-20},
  sump04:{position:[145.3,-23.73,6.61],target:[146,-25.34,15.69],fov:87,traveller:[145.5,9.53,3.08],surfaceY:-27},
  river04:{position:[128.54,-24.7,11.31],target:[116,-23.83,12.53],fov:77,traveller:[124.84,12.2,1.49],surfaceY:-27},
  heart04:{position:[104.4,-18.97,-6.07],target:[110.44,-18.35,-12.5],fov:79,traveller:[103.34,-9.35,-1.89],surfaceY:-22},
  fork04:{position:[137.65,-9.28,-34.75],target:[143,-18.82,-11.92],fov:76,traveller:[137.36,-31.75,-3.13],surfaceY:-12.1},
  underwheel:{position:[96.31,-20.2,9.01],target:[112.6,-17.12,-9],fov:72,traveller:[97.39,6.39,-.84],surfaceY:-22},
  sample04:{position:[80.73,-9.64,-29.52],target:[87.5,-11.14,-35.75],fov:67,traveller:[82,-32.13,-.99],surfaceY:-12},
  tram:{position:[84.3,-19.3,7.22],target:[89,-20.6,12.51],fov:62,traveller:[87.4,8.09,-2.3],surfaceY:-22},
  shaft:{position:[52.14,-.46,-12.2],target:[53.1,-4.58,-24.9],fov:69,traveller:[53.55,-16,0],surfaceY:-3.92},
  runnel:{position:[51.36,-2.71,-17.45],target:[52.4,-5.42,-26],fov:66},
  underpass:{position:[53.38,-5.52,-25.6],target:[52,.6,-7],fov:60,traveller:[54.2,-21.6,3.14],surfaceY:-5.74},
  geode:{position:[53.21,-5.67,-28.8],target:[52.92,-5.14,-39.4],fov:63,traveller:[51.8,-33.5,.19],surfaceY:-7.2},
  gallery:{position:[54.35,-6.38,-34.4],target:[47.48,-4.23,-38.88],fov:72,traveller:[50.24,-35.93,1.17],surfaceY:-7.2},
  crystal:{position:[50.78,-5.89,-33.7],target:[57,-4.7,-41.52],fov:67},
  rivet:{position:[52.94,-.42,-11],target:[53.89,-5.36,-25.4],fov:66,traveller:[54.72,-17.12,-.25],surfaceY:-4.28},
  station:{position:[112.62,1.3,21.35],target:[145.9,9.1,24.6],fov:64,traveller:[119,22.77,-1.41],surfaceY:.05},
  drain:{position:[147,1.25,27],target:[171,8,42],fov:66,traveller:[152.9,27.74,-2.2],surfaceY:.02},
  weir:{position:[168.8,1.41,24],target:[174,11.7,62],fov:62,traveller:[167.63,30.43,3.01],surfaceY:.02},
  ramp:{position:[149.45,2,19.7],target:[186,14,22.6],fov:63,traveller:[154.47,21.59,-1.64],surfaceY:.02},
  riftGate:{position:[126.44,1.08,22.45],target:[184.6,14.51,23.95],fov:63,traveller:[134.6,25.41,-1.5],surfaceY:.05},
  locks:{position:[118.25,1.22,21.35],target:[116.5,20,35],fov:61},
  vantage:{position:[126.5,66.5,7.86],target:[174,23,66],fov:62},
  lookout:{position:[173.1,51.2,-6.99],target:[201,30,82.2],fov:64},
  cloudWall:{position:[162,54,7],target:[246,48,23],fov:61},
  towpath:{position:[173,14.4,-11.1],target:[201,25,63],fov:62,traveller:[170.6,-5.5,-2.65],surfaceY:13},
  level:{position:[124,64.1,10],target:[178,35,75],fov:59,traveller:[125.72,14.65,-2.28],surfaceY:61.686},
  plain:{position:[137.24,2.1,24.5],target:[202,23,23],fov:59,traveller:[143.6,22.85,-1.4],surfaceY:.04},
  crestside:{position:[131.3,63.32,12.33],target:[215,43.6,22.3],fov:59},
  quay:{position:[120.9,2.2,-38],target:[115,15,-66],fov:57},
  bend:{position:[49.4,1.15,17.83],target:[55,8,-7],fov:58,traveller:[51.24,12,.23]},
  inlet:{position:[-14.55,1.15,-1],target:[-41,5,-6.45],fov:59},
  streetlight:{position:[106.12,1.36,25.7],target:[117.85,5.11,35.8],fov:58,traveller:[110,28.9,-2.42],surfaceY:.01},
  penstock:{position:[50.61,-4.68,-20.33],target:[51.85,-1.36,-10.03],fov:64,traveller:[52.6,-16.51,-.06],surfaceY:-4.07},
  ironfall:{position:[50.58,-1.985,-10.1],target:[52.1,-4.63,-20.04],fov:67,traveller:[52.66,-15.87,-.06],surfaceY:-3.86},
  cascade:{position:[50.76,-2.15,-12.15],target:[52.9,-5.24,-24.15],fov:59,traveller:[53.44,-18.84,-.09],surfaceY:-4.83},
  torches:{position:[50.89,-2.55,-14.28],target:[52.45,-4.55,-24.36],fov:65,traveller:[53.33,-19.2,-.21],surfaceY:-4.94},
  deep:{position:[56.53,-5.63,-30.59],target:[49.4,-4.04,-41.29],fov:61,traveller:[53.45,-35,.41],surfaceY:-7.16},
  alabaster:{position:[53.82,-4.84,-32.76],target:[48.18,-4.74,-40.87],fov:56,traveller:[51.86,-37.45,.8],surfaceY:-7.16},
  needle:{position:[56.87,-5.8,-37.67],target:[47.9,-4.22,-42.13],fov:63,traveller:[52.43,-38.4,1.04],surfaceY:-7.16},
  fluorite:{position:[49.5,-4.97,-38.4],target:[58,-3.65,-36.14],fov:61,traveller:[53.48,-38.69,-1.88],surfaceY:-7.16},
  frost:{position:[52.55,-4.96,-36.99],target:[59.44,-4.67,-39.34],fov:63},
  opal:{position:[55.55,-3.54,-41.55],target:[49.46,-4.6,-36.76],fov:59,traveller:[52.23,-39.7,2.13],surfaceY:-7.14},
  tunnel:{position:[50.95,-1.69,-14.08],target:[52.22,-4.63,-24.68],fov:63,traveller:[53.14,-18.75,-.08],surfaceY:-4.79},
  tide:{position:[50.86,-2.28,-14.63],target:[52.42,-4.31,-24.52],fov:62},
  duct:{position:[51.38,-1.81,-14.95],target:[52,-4.98,-25.39],fov:67,traveller:[52.95,-20.24,-.12],surfaceY:-5.28},
  glassworks:{position:[51.61,-2.17,-16.16],target:[52.5,-4.99,-25.21],fov:69,traveller:[53.82,-21.92,-.09],surfaceY:-5.82},
  signal:{position:[50.92,-1.74,-14.28],target:[52.41,-4.96,-25.65],fov:61,traveller:[53.64,-19.27,-.09],surfaceY:-4.95},
  stratum:{position:[58.06,-4.73,-31.38],target:[50.64,-4.54,-38.17],fov:64,traveller:[52.35,-34.92,.67],surfaceY:-7.19},
  grotto:{position:[57.21,-4.33,-30.29],target:[48.91,-4.77,-39.86],fov:56,traveller:[52.12,-34.71,.61],surfaceY:-7.19},
  core:{position:[53.28,-5.6,-40.72],target:[49.24,-4.48,-35.19],fov:58},
  seam:{position:[52.72,-5.28,-39.83],target:[47.26,-4.51,-34.66],fov:55,traveller:[50.26,-36.31,2.54],surfaceY:-7.18},
  railDay:{position:[104.67,1.15,22.19],target:[145,6.6,23.28],fov:52,traveller:[111.71,23.96,-1.46],surfaceY:.05},
  rails:{position:[118.22,.83,20.81],target:[159,7.83,23.46],fov:58,traveller:[126.86,22.91,-1.51],surfaceY:.04},
  reflection:{position:[109.4,1.26,22.29],target:[136.18,3.34,23.74],fov:59,traveller:[117.93,21.77,-1.61],surfaceY:.04},
  tramline:{position:[127.43,.77,25.07],target:[96,4.85,22.69],fov:62,traveller:[120.73,23.58,1.24],surfaceY:.04},
  rainstreet:{position:[123.16,.84,24.13],target:[89,5.93,22.4],fov:61,traveller:[115.59,24.65,1.54],surfaceY:.04},
  ribbon:{position:[138.87,1.27,21.84],target:[112,6.9,26.11],fov:56,traveller:[131.5,24.27,1.97],surfaceY:.04},
  tracks:{position:[113.21,.41,23.49],target:[148,6.7,20.56],fov:58},
  lamplight:{position:[117.42,.62,21.2],target:[103,4.2,28.19],fov:57,traveller:[111.9,23.7,1.98],surfaceY:.05},
  yardlamp:{position:[125.9,1.08,25.3],target:[104,6.2,29.3],fov:59},
  crossrail:{position:[118.69,1.26,25.09],target:[179,17.36,20.94],fov:61,traveller:[126.65,23.16,-1.26],surfaceY:.05},
  splinter:{position:[127,.91,23.2],target:[181,19.61,21.1],fov:66,traveller:[134.4,24.83,-1.64],surfaceY:.05},
  crag:{position:[133.64,1.15,24.48],target:[184,17.3,19.2],fov:59,traveller:[140.86,22.71,-1.35],surfaceY:.05},
  crossing:{position:[111.79,6.61,23.94],target:[178,27.65,22.7],fov:61},
  northline:{position:[131.16,18.23,27.55],target:[208,46.7,22],fov:57},
  spill:{position:[169.75,.82,29.1],target:[169,8.3,56],fov:60,traveller:[168.41,36.4,3.02],surfaceY:.04},
  sluice:{position:[166.8,1.17,27.27],target:[171,11.2,59.6],fov:63,traveller:[169.19,34.7,-2.84],surfaceY:.04},
  torrent:{position:[170.3,1.82,34.7],target:[168.8,5.4,48.1],fov:61,traveller:[168.58,40.9,3.07],surfaceY:.045},
  azur:{position:[181.7,1.06,27.9],target:[171,7.65,49],fov:58,traveller:[179.31,34.27,2.72],surfaceY:.05},
  ford:{position:[173.9,.73,31.4],target:[168,9.2,51],fov:65,traveller:[170.27,37.54,2.76],surfaceY:.045},
  islet:{position:[173.42,.69,28.86],target:[168.75,5.92,52.37],fov:54,traveller:[168.92,36.41,2.98],surfaceY:.04},
  drainEast:{position:[151.3,1.98,29.3],target:[170.4,8.3,49],fov:61,traveller:[154.41,34.9,-2.27],surfaceY:.04},
  millpond:{position:[169.1,3.18,27.1],target:[169,3.1,46.5],fov:61,traveller:[169.22,33.6,3.02],surfaceY:.04},
  surge:{position:[165.93,1.21,44.33],target:[170,3.42,47.04],fov:68,traveller:[169.37,44.86,-2.93],surfaceY:.04},
  bore:{position:[154.72,1.52,25.99],target:[160.03,14.91,54.45],fov:63,traveller:[156.73,33.87,-2.9],surfaceY:.04},
  farbank:{position:[188.4,.96,30.67],target:[161.7,6.4,49.4],fov:61,traveller:[183.32,36.6,2.13],surfaceY:.045},
  harbor:{position:[172.4,8.61,18],target:[164.2,7.93,44.1],fov:61},
  headpond:{position:[180.67,29.6,10.66],target:[167,3.46,45.3],fov:56},
  intake:{position:[169.39,1.73,42.32],target:[169,6.72,49.67],fov:68,traveller:[168.2,45.89,3],surfaceY:.04},
  backflow:{position:[169,1.6,45.74],target:[169,6.9,21.7],fov:62,traveller:[170.1,39.11,-.16],surfaceY:.04},
  downpour:{position:[157.87,1.2,38.84],target:[169,6.14,47.12],fov:61,traveller:[162.82,39.97,-2.34],surfaceY:.045},
  watchtower:{position:[191.93,8.9,39.25],target:[165,4.5,45],fov:59},
  rise:{position:[167.9,.96,26.63],target:[175,18,55],fov:68,traveller:[168.16,35.6,-2.98],surfaceY:.04},
  // The visitor stands on the real roof or its broken southeast crane.
  balconyEast:{position:[136.4,65.73,10.46],target:[172,36,79],fov:60,traveller:[141.49,14.27,-2.59],surfaceY:61.66},
  overSea:{position:[156,74,22],target:[173,25,94],fov:57},
  front:{position:[138.16,64.95,8.46],target:[159,32,71],fov:59,traveller:[141.4,13.97,-2.8],surfaceY:61.66},
  damTop:{position:[159.68,14.86,43.84],target:[177,35.2,84],fov:58,traveller:[163.74,48.78,-2.67],surfaceY:11.2},
  defile:{position:[186,58.4,35],target:[183,34.76,90],fov:61},
  damView:{position:[172,14.21,45.79],target:[187,41,111],fov:63,traveller:[174,48.27,-2.89],surfaceY:11.2},
  flight:{position:[140.1,67.4,15.48],target:[182,31.33,84],fov:46,traveller:[145.46,19.67,-2.62],surfaceY:61.68},
  skygarden:{position:[140.12,66.41,15.38],target:[184,38.37,89],fov:43,portraitFov:68,traveller:[145.46,19.67,-2.62],surfaceY:61.68},
  oriel:{position:[139.72,67.4,15.21],target:[184,32.38,88],fov:46,portraitFov:69,traveller:[145.46,19.67,-2.62],surfaceY:61.68},
  craneBase:{position:[136.21,66.26,11.13],target:[185,31,88],fov:48,portraitFov:70,traveller:[141.39,14.19,-2.47],surfaceY:61.68},
  gardens:{position:[144.73,64.71,20.86],target:[195,35,92],fov:41},
  basin:{position:[164,52,43],target:[190,25,87],fov:45},
  kites:{position:[140.12,65.93,15.38],target:[184,40.2,89],fov:46,portraitFov:68,traveller:[145.46,19.67,-2.62],surfaceY:61.68},
  witchlight:{position:[139.1,66.41,16.1],target:[189,39,93],fov:46,portraitFov:70,traveller:[145.46,19.67,-2.62],surfaceY:61.68},
  fish:{position:[-35.22,.72,-5.98],target:[-37.51,.13,-21.7],fov:54},
  lilies:{position:[-37.36,.45,-5.38],target:[-40.8,1.28,-14.21],fov:60},
  reservoirLight:{position:[-18.36,1.54,7.31],target:[-37.5,.98,-1.18],fov:61},
  shellBank:{position:[-18.58,1.86,10.58],target:[-31.1,2.36,2.5],fov:62,traveller:[-21.31,7.8,1.25]},
  plume:{position:[-31.62,3.81,-1.43],target:[-43,3.3,-21],fov:62},
  crowns:{position:[-6.83,1.37,-44],target:[-44,9.4,-43.7],fov:56,traveller:[-15.52,-42,.98]},
  rainTree:{position:[-36.17,1.37,-8.72],target:[-46.79,3.51,-13],fov:66},
  sunlit:{position:[165.93,1.19,27.42],target:[170.24,10.84,55.3],fov:62,traveller:[169.86,36.17,-2.84],surfaceY:.025},
  cascadeStudy:{position:[173.64,1.38,28.26],target:[167.4,10.61,51],fov:66,traveller:[169.01,36.19,2.89],surfaceY:.025},
  washing:{position:[161.45,1.32,27.74],target:[164.83,12.41,53],fov:66,traveller:[161.4,35.32,-2.94],surfaceY:.022},
  rush:{position:[164.57,2.15,29.41],target:[170,7.84,49],fov:69},
  falls:{position:[177.89,.64,32.26],target:[170,9.11,52.68],fov:61},
  precipice:{position:[139.72,66.88,14.79],target:[183,37,101],fov:47,traveller:[145.86,20.05,-2.62],surfaceY:61.68},
  shoal:{position:[143.2,65.48,14.18],target:[181,42.5,93],fov:51,traveller:[145.8,19.89,-2.62],surfaceY:61.68},
  firn:{position:[55.7,-5.27,-33.9],target:[52.4,-4.2,-42.64],fov:65,traveller:[53.49,-38.4,.23],surfaceY:-7.16},
  pearl:{position:[57,-5.34,-33.9],target:[52.47,-4.79,-42],fov:64,traveller:[53.54,-38.68,.58],surfaceY:-7.16},
  canopy:{position:[53.67,-5.1,-33.46],target:[52.2,-4.22,-40.48],fov:69,traveller:[53.47,-38.45,.22],surfaceY:-7.16},
  crystalBay:{position:[129.14,.71,23.4],target:[186,24,24],fov:63,traveller:[137.57,22.12,-1.55],surfaceY:.04},
  slant:{position:[134.97,.65,23.52],target:[193,26,19.39],fov:65,traveller:[142.97,24.09,-1.6],surfaceY:.04},
  highNeedle:{position:[136.82,1.01,22.99],target:[194,29.23,19.2],fov:68,traveller:[145.56,22.12,-1.4],surfaceY:.022},
  depot:{position:[121.7,.68,24.94],target:[91,6.7,20.88],fov:59,traveller:[115.82,24.94,1.49],surfaceY:.04},
  westRail:{position:[113.46,.8,23.36],target:[164,8.75,23],fov:57,traveller:[120.91,23.97,-1.6],surfaceY:.04},
  tramRush:{position:[119.44,.76,24.86],target:[161,9.24,21.3],fov:62,traveller:[126.14,23.26,-1.43],surfaceY:.04},
  archRain:{position:[138.45,.98,24.3],target:[105,6.84,23],fov:62,traveller:[130.79,25.43,1.61],surfaceY:.04},
  trackway:{position:[103.4,.84,24.1],target:[145,9.55,21.1],fov:59,traveller:[110.83,22.25,-1.48],surfaceY:.04},
  fig:{position:[46,2.1,27],target:[78,11,6],fov:48},
  join:{position:[86,2.3,24],target:[124,27,20],fov:60},
  verge:{position:[82,2.6,29],target:[95,0,25],fov:49,traveller:[88,27,-1.4]},
  under:{position:[143,2.25,23.8],target:[115,4,23],fov:52,traveller:[136,23.8,1.57]},
  garden:{position:[129.8,57.6,22],target:[118.9,49,36],fov:46},
  chute:{position:[115,28,17],target:[116.6,46,31],fov:46},
  bank:{position:[125.1,51.6,32.4],target:[116.6,50.5,39],fov:60},
  court:{position:[137.4,1.5,22.7],target:[207,39,24.1],fov:65,traveller:[146,20.2,-1.38],surfaceY:.02},
  crest:{position:[158,14.18,-24.2],target:[184,38,80],fov:56,traveller:[161.8,-17.7,-2.84],surfaceY:13},
  rampart:{position:[177,17,-27],target:[210,32,52],fov:58},
  overlap:{position:[136,24,22],target:[225,53,20],fov:44},
  gulfwide:{position:[167,14,-23],target:[196,33,79],fov:55,traveller:[166.7,-17.2,-3.04],surfaceY:13},
  downstreet:{position:[122.3,1.34,22.25],target:[202,26,28],fov:59,traveller:[130.7,23.45,-1.56],surfaceY:.01},
  ridge:{position:[179,17,11],target:[206,51,78],fov:62},
  arcade:{position:[115.7,1.2,22.6],target:[145,9.2,24.9],fov:61,traveller:[122.4,24,-1.55],surfaceY:.02},
  skywalk:{position:[132,21.3,25.4],target:[219,38,23.2],fov:48},
  spine:{position:[118,2.4,22],target:[224,25,22],fov:53},
  brink:{position:[174,11,9],target:[207,33,82],fov:54},
  high:{position:[95,32,26],target:[172,29,28],fov:61},
  // Keep these inspection cameras fixed across versions, even if a public
  // vista changes framing. The roofline sits just above the grassy overlook.
  district:{position:[163,14.68,-23],target:[202,17,100],fov:44,traveller:[163,-17.39,-3.02],surfaceY:13},
  avenue:{position:[125.2,3.4,21.1],target:[132.6,10.6,28.91],fov:62},
  balcony:{position:[126.61,6.75,19.2],target:[136.6,9.8,31.8],fov:56},
  wheel:{position:[99.7,5.69,-25],target:[93,5.5,-29.8],fov:52},
  viaduct:{position:[104.2,5.4,27.2],target:[114.4,11,21.5],fov:53},
  dockWide:{position:[120,1.6,-17],target:[94,7,-26],fov:48},
  gulf:{position:[86,22,28],target:[187,20,44],fov:47},
  lobby:{position:[76,2.62,13.4],target:[77,1.46,6],fov:67},
  window:{position:[81.4,2.35,10.96],target:[85.45,1.17,13.55],fov:49},
  roof:{position:[72.7,16.14,12.4],target:[80.5,16.3,5],fov:65,traveller:[78,8.5,-.51],surfaceY:13.5},
  desk:{position:[75.6,2.01,11],target:[80.5,1.33,7.53],fov:55},
};
export function mountReview(ctx:Context) {
  const {renderer,settings,player,camera,hud,step}=ctx;
  const canvas=renderer.domElement;
  renderer.info.autoReset=false;
  const shots:Record<string,Frame>={...extra,...releaseTour};
  vistas.forEach(({near,far},i)=>{ shots[String(i+1)]=near;shots[(i+1)+'f']=far; });
  ruinVistas.forEach(({near,far},i)=>{ shots['r'+(i+1)]=near;shots['r'+(i+1)+'f']=far; });
  shots.service1=shots.service2=shots.service0;
  // Review-only fixtures use isolated state. Never write to the player's
  // ledger or overwrite a saved blueprint during a visual comparison.
  function industrial(id:string){
    const f=createFactoryState(true);
    if(id==='drive')placeMachine(f,'waterPump',5,3,180,{loaned:true,id:'loan:waterPump'});
    else if(id==='twinLine')deployTwinLines(f);
    else if(id.endsWith('Line'))deployStarterLine(f,true);
    else if(id.startsWith('service')){
      const s=createRecoveryWorld({seed:202607});
      s.pump.installedKits=Number(id.slice(-1));
      s.pump.valveOpen=s.pump.powerOn=s.pump.pipeConnected=s.battery.switchOn=true;
      ctx.recovery.yard.update(s,.1,3,stepRecovery(s).pumpedMl);
    } else return;
    for(let i=0;i<160;i++){
      stepFactory(f);
      if(f.machines.some(m=>m.kind==='wash'&&m.status==='RUNNING'))break;
    }
    ctx.recovery.factoryYard.update(f,.1,3);
  }
  let walking=false, field=false;
  let survey:(()=>void)|undefined;
  // Replay the measured S6 eye for the street still. The new clearance for
  // projecting sills moves the live boom by 24 cm. Player walks stay free.
  const streetEye=()=>{
    camera.position.set(103.69816123,3.86961435,32.74241493);
    camera.lookAt(107.75,1.75,26.2);
  };
  const pass=(n:number)=>{for(let i=0;i<n;i++) step(false);};
  function sample() {
    renderer.info.reset();
    step(true,survey);
    const {calls,triangles,points}=renderer.info.render;
    return {calls,triangles,points};
  }
  const review={
    ready:ctx.ready,
    settlementState() {
      return {villages:ctx.villages.stats(),farm:ctx.farm.stats(),sun:ctx.atmosphere.sunLight.intensity,
        mode:ctx.atmosphere.currentMode,weather:ctx.weather.current};
    },
    clearSky(time:TimeOfDayMode) {
      ctx.recovery.state.climate=reviewSky(time,'clear');
      ctx.atmosphere.setMode(time);
      hud.setTimeModeVisual(time);
      ctx.weather.restore(ctx.recovery.state.climate.front);
      pass(310);
    },
    powerState() {
      const g=ctx.recovery.state.grid;
      const frame=player.physics.frame!;
      const cable=ctx.power.state;
      return {grid:g, cable, visual:ctx.power.telemetry, mode:player.locomotion, region:frame.region, metres:toWorld(frame.region,player.position),
        yaw:player.yaw, pitch:player.pitch, phase:player.activePhase, hp:player.hp, swing:player.swinging,
        tick:ctx.recovery.state.header.tick, pixels:settings.pixels, active:ctx.showcase.current,
        warning:ctx.recovery.loadWarning, calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};
    },
    visitState() {
      const s=ctx.showcase;
      return {ready:s.ready, id:s.current, seconds:s.seconds, visited:s.visits.visitedRegions,
        safe:player.locomotion,position:player.position.toArray(),region:player.physics.frame?.region};
    },
    // Place feet at an approach corridor. The next ordinary simulation step
    // must acquire the floor and pass the same gameplay gate as a walking visit.
    approach(x:number,z:number,y?:number) {
      if(ctx.showcase.active) throw Error('A shot is still running');
      const frame=player.physics.frame!, id=nearestRegion({x,z});
      const local=toLocal(id,{x,y:y??sampleWorldHeight(x,z)+.012,z});
      frame.enter(id,local);
      player.position.copy(local);
      player.group.position.copy(local);
      player.lockedTarget=null;
      player.velocity.set(0,0,0);
      player.locomotion='grounded';
      camera.position.copy(local).add({x:0,y:2,z:6});
      camera.lookAt(player.position);
    },
    tour(live:boolean) {
      const state=tourPower(live);
      ctx.recovery.yard.update(state,.1,3,stepRecovery(state).pumpedMl);
      const mine=ctx.recovery.bridge.deep;
      if(!mine)throw Error('Review mine failed to load');
      mine.annex.show(state);
      return Object.keys(releaseTour);
    },
    // Fixed cameras for checking visibility through the two east portals.
    // Override only the camera in a normal frame, without teleporting the player.
    mineSurvey(eye:[number,number,number],target:[number,number,number]){
      const signMaps=new Set<unknown>();
      let signDrawables=0;
      ctx.recovery.bridge.deep?.root.traverse(node=>{
        const image=(node as import('three').Mesh & {material:import('three').MeshBasicMaterial}).material?.map?.image;
        if(image?.width===768 && image.height===2688){signMaps.add(image);signDrawables++;}
      });
      renderer.info.reset();
      step(true,()=>{camera.position.set(...eye);camera.lookAt(...target);});
      const {calls,triangles}=renderer.info.render;
      return {calls,triangles,signMaps:signMaps.size,signDrawables};
    },
    async setup(time:TimeOfDayMode,weather:WeatherKind,gi:boolean) {
      if(gi && !ctx.supportsGi) throw Error('GI+ unsupported on this device');
      Object.assign(settings,{high:true,clouds:true,resolution:'native',fps:0,gi:false});
      ctx.applyGraphics();
      await Promise.all([prepareSurfaces(),prepareVfxMasks(),ctx.waitForProps()]);
      hud.vista.active=true;
      hud.vista.index=0;
      ctx.recovery.state.climate = reviewSky(time, weather);
      ctx.atmosphere.setMode(time);
      ctx.weather.restore(ctx.recovery.state.climate.front);
      pass(330);
      sample();
      if(gi){ settings.gi=true; ctx.applyGraphics(); }
      return [canvas.width,canvas.height];
    },
    // All atlas probes are confined to the local review module. Enter
    // gameplay through the normal deploy button, then stage a survey in metres.
    atlas(x:number,z:number,yaw:number,pitch:number,altitude:number,pixels:GraphicsSettings['pixels']) {
      const frame = player.physics.frame!;
      if (hud.isTitleVisible()) {
        hud.vista.active=false;
        document.querySelector<HTMLButtonElement>('#wa-deploy-btn')!.click();
      }
      settings.pixels = pixels;
      ctx.applyGraphics();
      const id = nearestRegion({x,z});
      const local = toLocal(id,{x,y:sampleWorldHeight(x,z)+altitude,z});
      frame.enter(id,local);
      player.position.copy(local);
      player.velocity.set(0,0,0);
      player.lockedTarget=null;
      player.locomotion=altitude>1 ? 'riding' : 'grounded';
      player.yaw=yaw; player.pitch=pitch;
      player.group.rotation.y=yaw;
      camera.position.copy(player.position);
      camera.position.y+=2;
      pass(18);
      const metrics=sample();
      return { ...metrics, region:frame.region, metres:toWorld(frame.region,player.position),
        chunks:ctx.chunks(), mode:player.locomotion, image:canvas.toDataURL('image/png') };
    },
    // Read-only telemetry and fixed clock for real keyboard/mouse runs.
    // Kept in Vite review mode, never exposed by a production build.
    advance(ticks:number,paint=false) {
      pass(ticks);
      if(paint)sample();
      const deep=ctx.recovery.bridge.deep;
      const point=player.position;
      const frame=player.physics.frame;
      return {region:frame?.region, metres:frame && toWorld(frame.region,point), chunks:ctx.chunks(),
        position:point.toArray(),yaw:player.yaw,pitch:player.pitch,mode:player.locomotion,
        current:ctx.recovery.findInteractable(point,true)?.id,load:deep?.scale.load,
        solved:ctx.recovery.state.sample04===true,
        brake:!!ctx.recovery.state.brake04,drain:!!ctx.recovery.state.drain04,
        power:!!ctx.recovery.state.power04,ride:ctx.recovery.ridingLift,
        rpm:deep?.annex.circuit.rpm,level:deep?.annex.circuit.percent,flow:deep?.annex.circuit.inletFlow,
        out:deep?.annex.circuit.outletFlow,spans:deep?.annex.circuit.open,
        camera:player.camera.position.toArray(),
        ledgers:ctx.recovery.state.veins.map(v=>[v.position.x,v.position.z,v.remainingUnits]),
        ice:player.physics.bodies.filter(b=>b.isIceConstruct).map(b=>player.physics.getBodyPos(b).toArray()),
        pending:ctx.recovery.state.pendingDrops.filter(v=>v.qty>0).length};
    },
    // The real controller resolves the boom and stair obstructions on every tick.
    walk() {
      if(walking)return;
      walking=true;
      hud.vista.active=false;
      document.querySelector<HTMLButtonElement>('#wa-east-btn')!.click();
      player.position.set(76,0,21);
      player.yaw=0;
      player.pitch=.08;
      camera.position.set(76.35,3.18,28.8);
      pass(32);
    },
    async take(id:string,frames:number) {
      industrial(id);
      survey=id==='corner' ? streetEye : undefined;
      if(fieldViews[id]){
        if (!field) {
          field=true;
          hud.vista.active=false;
          document.querySelector<HTMLButtonElement>('#wa-deploy-btn')!.click();
          // Entering the field lazily loads the guide and the second rig.
          // Frames must include the same visitor and shadow on a cold cache.
          // No simulated ticks elapse while waiting in review mode.
          const until=performance.now()+30000;
          while (!document.querySelector('.wa-guide')) {
            if (performance.now()>until) throw Error('Field guide failed to load');
            await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
          }
        }
        const [x,z,yaw,pitch]=fieldViews[id];
        player.position.set(x,0,z);
        player.physics.frame?.enter(x>=62?'whitecove':'frostlake',player.position);
        player.velocity.set(0,0,0);
        player.yaw=yaw;
        player.pitch=pitch;
        player.group.rotation.y=yaw;
        camera.position.set(x,2,z);
        // A walk past the observatory loads a second rig independently.
        // Request it through the same distance test, without starting a duel.
        await ctx.waitForVisitor?.();
        pass(42);
      }else if(walking){
        const [x,z,angle,ticks]=id.split(',').map(Number);
        const from=player.position.clone(),start=player.yaw;
        for(let i=1;i<=ticks;i++){
          const t=i/ticks;
          player.position.set(from.x+(x-from.x)*t,0,from.z+(z-from.z)*t);
          player.yaw=start+(angle-start)*t;
          step(false);
        }
      }else{
        if(!shots[id]) throw Error('Unknown frame '+id);
        // Override only the local review instance, not the shared Vista data.
        Object.defineProperty(hud.vista,'shot',{configurable:true,value:shots[id]});
        pass(5);
      }
      const metrics=sample();
      const position=camera.position.toArray();
      const view=[...camera.quaternion.toArray(),camera.fov,camera.zoom];
      const image=canvas.toDataURL('image/png');
      const times:number[]=[];
      if(frames){
        const gl=renderer.getContext();
        gl.finish();
        for(let i=0;i<frames;i++) {
          const start=performance.now();
          sample();
          gl.finish(); // serialised CPU+GPU diagnostic, not a gameplay FPS estimate
          times.push(performance.now()-start);
        }
      }
      return {image,position,view,...metrics,times};
    },
  };
  Object.assign(window,{waReview:review});
}
