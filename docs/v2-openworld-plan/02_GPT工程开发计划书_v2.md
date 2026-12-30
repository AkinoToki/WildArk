# 《WildArk》v2.0 工程开发计划书（GPT / Coding Agent 可执行版）

> **适用对象**：可直接作为系统蓝图与分阶段工单提供给 GPT / Coding Agent 在 [AkinoToki/WildArk](https://github.com/AkinoToki/WildArk) 仓库（当前主干基线 `R47` / `40773c9`）上迭代开发。  
> **技术栈约束**：TypeScript + Vite + Three.js + `@dimforge/rapier3d-compat` (WASM) + Vitest + Python Playwright（保留 `npm test`、`npm run build`、`npm run build:offline` 全通过约束）。  
> **配套设计文档**：世界观、7 大区块定位与六幕剧情见 [WildArk_大世界重构与全玩法策划案_v2.md](./01_大世界重构与全玩法策划案_v2.md)。

---

## 一、总体架构改造策略（最大化复用 R47 现有资产）

WildArk R47 已经拥有非常健康的底层基础设施。**严禁推倒重写**，所有新特性必须按以下映射原则在现有模块上增量演进：

| 现有核心模块 | 当前职责 | v2.0 扩展改造方向 |
| :--- | :--- | :--- |
| `src/visuals/HighlandTerrain.ts` + `LandscapeLod.ts` | 单片高原草坡 + 48 扇区 LOD 索引表 | 扩展为 **`1400m × 1200m` 分块高度场（`WorldAtlas` + 7×6 Chunk 地形瓦片）**，保留统一的 `meadowHeight(x, z)` 连续采样函数与物理碰撞查询。 |
| `src/sandbox/SandboxArena.ts` + `src/east/EastLine.ts` + `src/recovery/world/` | 各测试区硬编码坐标堆叠在同一中心 | 抽离 **`src/world/WorldRegistry.ts`** 统一管理 7 大区块原点偏移（`RegionAnchor`），将现有寒湖、裂谷、风车、07 院、深井、蓝晶废墟、东线旧城作为各区核心 Hero Anchor 挂载，零破坏原有内部相对坐标！ |
| `src/recovery/world/KitArchitecture.ts` + `StudioExterior.ts` + `PaintedBatch.ts` | 玩家自由建家模块与顶点色合批器 | 新增 **写实工业/废土生活双材质外观预设**，并复用同一套 `kitSolids()` + `PaintedBatch` 编写 **`VillageBuilder.ts`**，批量实例化各区块村落民居与碰撞体，控制 DrawCall。 |
| `src/recovery/sim/factory.ts` + `homePower.ts` + `data/recovery/factory.json` | 100ms 整数步产线与电力优先级模拟 | 新增 **`src/power/PowerGridSim.ts`**（图拓扑联通性 + 跨区供电塔节点），与 `factory.ts` / `homePower.ts` 共享同一套 100ms 功率账本，并在 3D 层新增 **`WirePullController.ts` + `PowerVisuals.ts`**（终末地电塔、悬链线、电流脉冲）。 |
| `src/recovery/sim/succession.ts` + `src/recovery/world/GardenYard.ts` | 单块高畦与授粉生长 | 扩展为 **`FarmEstate.ts`**（成片 `4m×4m` 阶梯田块 `InstancedMesh` 渲染 + 共享明渠水源判定 + 农庄谷仓自动归集）。 |
| `src/recovery/sim/distribution.ts` | 跨仓货运调度账本 | 新增 **`src/rail/RailNetwork.ts` + `TrainSim.ts` + `TrainView.ts`**，用真实全图 3.6km 环线样条列车承接跨区货运与玩家乘车观光视角切换。 |
| `src/visuals/VistaCamera.ts` + `src/ui/` | 静态观景机位 | 扩展出 **`src/cinematic/RegionShowcase.ts`**，实现入区触发器 + Hero 样条慢推镜头 + 终末地纯白大字标题 Overlay。 |
| `src/story/Reading.ts` + `docs/narrative/*.wa` | `<dialog>` 整页阅读器 | 升级为 **`src/story/ArknightsDialogStage.ts`**（底部暗色方舟框 + 独立 3D/体素 Portrait Viewport + 通讯框 + 乘车轻字幕条 + 扩展 `.wa` 解析器）。 |

---

## 二、核心数据结构与接口契约（供 GPT 直接编码实现）

### 2.1 大世界区块与首访镜头契约（`src/world/WorldRegistry.ts`）
```ts
export type RegionId =
  | 'frostlake'   // Zone 01 寒湖观测谷
  | 'outpost07'   // Zone 02 07号前哨工业区
  | 'maplevale'   // Zone 03 枫蜜河谷农庄
  | 'highlands'   // Zone 04 风蚀裂谷与观测高地
  | 'quarry04'    // Zone 05 04号深井巨构
  | 'singularity' // Zone 06 蓝晶奇点废墟
  | 'whitecove';  // Zone 07 白汀湾旧城聚落

export interface RegionSpec {
  id: RegionId;
  code: string;         // e.g. "SECTOR 07"
  nameZh: string;       // e.g. "白汀湾旧城"
  nameEn: string;       // e.g. "WHITECOVE OLD TOWN"
  anchor: [number, number, number]; // 世界原点偏移 [x, y, z]
  boundsRadius: number; // 首访判定与区块活跃半径 (m)
  elevationM: number;   // 标题卡展示海拔
  showcase: {
    durationSec: number; // 默认 4.2
    eyeSpline: [number, number, number][];    // 相机轨迹关键点（局部或世界坐标）
    lookAtSpline: [number, number, number][]; // 焦点轨迹关键点（聚焦标志建筑）
  };
  stationId: string;
}
```

### 2.2 终末地电网与阿米娅拉电线契约（`src/power/PowerGridSim.ts`）
```ts
export type PowerNodeKind =
  | 'protocolCore' // 07站主控枢纽 (发电+大范围配电)
  | 'relayTower'   // 8.5m 远程中继塔 (maxSpan: 75m)
  | 'subPylon'     // 3.2m 区域配电桩 (supplyRadius: 24m)
  | 'stationBox'   // 火车站/农庄/矿井变电箱 (受电目标)
  | 'generator';   // 临时便携发电机

export interface PowerNode {
  id: string;
  kind: PowerNodeKind;
  pos: [number, number, number];
  maxSpanM: number;
  supplyRadiusM: number;
  maxLinks: number;
  powered: boolean;     // 由 BFS 从发电节点实时重算
  hopDistance: number;  // 用于渲染多米诺电流脉冲逐塔延迟
}

export interface PowerLink {
  id: string;
  fromId: string;
  toId: string;
  lengthM: number;
  sagM: number; // 悬链线下垂量：Math.min(3.2, lengthM * 0.045)
}

export interface WirePullState {
  active: boolean;
  sourceNodeId: string | null;
  currentLengthM: number;
  maxLengthM: number;          // 75m 常规 / 85m 弹性拉断
  snapTargetNodeId: string | null;
  previewPos: [number, number, number] | null;
  previewValid: boolean;
  newlyPoweredPreviewIds: string[]; // 预估接线后可点亮的设备高亮
}
```

### 2.3 全图环线铁路与乘车契约（`src/rail/RailNetwork.ts`）
```ts
export type RailSegmentId =
  | 'north_lake_07'      // 寒湖 <-> 07站 (初始存在，通电即跑)
  | 'north_07_farm'      // 07站 <-> 枫蜜农庄 (第一幕修通)
  | 'west_highlands'     // 高地哨站 <-> 寒湖 (第二幕修通)
  | 'south_singularity'  // 蓝晶高架段 (第三幕修通)
  | 'east_quarry_town';  // 04深井 <-> 白汀湾 <-> 农庄 (第四/五幕闭环)

export interface TrainStation {
  id: string;
  regionId: RegionId;
  nameZh: string;
  trackS: number; // 在总闭环样条上的弧长位置 (0..totalLengthM)
  powerNodeId: string;
  unlocked: boolean;
}

export type TrainCameraMode = 'window' | 'roofDeck' | 'cinematicOrbit';

export interface TrainRuntimeState {
  trackS: number;
  speedMps: number;      // 巡航 14 m/s (~50 km/h)，进站平滑减速至 0
  state: 'running' | 'docked' | 'waitingPower';
  currentStationId: string | null;
  playerAboard: boolean;
  adminAboard: boolean;
  cameraMode: TrainCameraMode;
  cargoVisuals: { grainBags: number; ironIngots: number; roadBricks: number };
}
```

### 2.4 程序化村落蓝图契约（`data/world/villages/*.json`）
```ts
export interface VillagePlot {
  id: string;
  regionId: RegionId;
  pos: [number, number, number];
  yawDeg: number;
  archetype: 'cottage' | 'duplex' | 'barn' | 'workshop' | 'dorm' | 'watchpost';
  palette: 'industrialConcrete' | 'weatheredSlate' | 'warmTimberIndustrial';
  kitCells?: { x: number; y: number; z: number; part: string; turn: number }[];
  enterable: boolean; // true 生成室内地板与门洞碰撞，false 生成外包精简碰撞
}
```

### 2.5 存档兼容策略（`v1` → `v2` 无痛迁移）
- 保持原有 `RecoverySnapshot`（`schemaVersion: 1`）可读取，升级为可选扩展字段 `v2`（或 `schemaVersion: 2` 向下兼容迁移函数 `migrateV1ToV2`）：
  - `visitedRegions: RegionId[]`
  - `powerGrid: { nodes: PowerNode[]; links: PowerLink[] }`
  - `rail: { unlockedSegments: RailSegmentId[]; lastStationId?: string }`
  - `storyProgress: { act: number; sceneId: string; flags: Record<string, string | boolean> }`
- **兼容铁律**：旧档导入后不丢弃原有背包、07 产线、已读手记与暖窗状态；原有 07 院与旧城自动映射到对应新区块 Anchor。

---

## 三、渲染与性能硬性预算（大世界不掉帧保障）

为了在 1.4km 级大世界 + 村落民居 + 全图铁路 + 悬链线电网下依然保住 WebGL 2 浏览器流畅运行与单文件离线打包能力：

1. **Chunk 距离流式显隐 & 碰撞激活（`src/world/ChunkStreamer.ts`）**：
   - 将世界按 `200m × 200m` 划分逻辑 Chunk；
   - **渲染三档**：
     - `0–280m`（近景活跃区）：完整精细网格、动态长草、风车/机器运动件、粒子与阴影投射；
     - `280–650m`（中景可见区）：合批建筑主体 + 铁轨主桥 + 电塔主干（关闭精细小品、草丛与逐件阴影）；
     - `650m+`（远景剪影区）：仅渲染各区 Hero Landmark 剪影（浮空残骸、白汀湾高楼群、04 井巨臂、07 主塔）与远山雾层。
   - **物理碰撞按需挂载**：Rapier 静态刚体仅在距离玩家 `< 260m` 或列车前方 `< 120m` 的 Chunk 内保持激活，远离时卸载静态网格碰撞体，杜绝物理步退化。
2. **程序化建筑零 DrawCall 爆炸铁律**：
   - 村庄建筑必须经 `PaintedBatch.bake()` 按材质类别（混凝土墙/金属屋顶/暖木框/夜灯窗）合并为**每村 ≤ 6 个 DrawCall**；
   - 农田麦穗/花带、铁轨枕木与接触网立柱、电塔桁架、行道树全部强制使用 **`THREE.InstancedMesh`**；
   - 所有悬链线电缆合并进**单一动态 `BufferGeometry` / `InstancedMesh` 管线**，电流脉冲通过顶点 UV + 自定义着色器 uniform `uTime` 在 GPU 上纯算，零每帧 CPU 重建。
3. **帧预算红线（目标硬件 / CI 审图对比）**：
   - 任意常规视角 DrawCall 控制在 **`≤ 280`**；活跃三角面控制在 **`≤ 1.2M`**；离线单 HTML 增量严格控制（尽量用程序化几何 + 复用现有纹理/GLB，不新增大体积外部贴图）。
4. **概念图 → 实机清爽降噪转译铁律（严格对照 `11_clean_ingame_render_benchmark.png`）**：
   - **形体抄参考图，表面做减法**：建筑大结构、屋顶坡度、电塔钢架与配色（哑灰/工业白/信号黄/暖木）严格对齐 `01`–`06` 概念图，但表面材质必须收束到 `WildArk` 现有的 `PaintedBatch` 顶点色 + `BrushField.ts` 宽笔触着墨 + 4 套现有 PBR，**严禁在墙面、地面、树干堆砌高频碎纹理、过密砖缝或重度脏污噪点**，单表面内部明暗反差控制在 **15%–25%**。
   - **留白给环境，细节给交互**：草坡、墙面、屋顶保持干净通透的大受光面，高饱和与高对比微细节仅聚焦于交互锚点（发光黄电缆、电塔顶标、青色供电框、暖琥珀窗光、采汁铜嘴木桶、亮色采集果簇、列车暖窗），确保 **~2.8 头身 SD 阿米娅/管理员永远是第一视觉焦点**。
   - **植被与红枫走“蓬松大叶簇”，严禁写实碎叶**：红枫与松柏树冠使用多层交叉大团块柔边叶面 + 透光暖边渐变，既保证塞尔达式清爽感，也杜绝切入 `PixelLayers.ts` 体素/堆叠像素视图时出现高频闪烁锯齿。
5. **终末地风引擎光影、丝缎质感与 28mm 电影镜头规范（给 M1 / M3 渲染调优）**：
   - **4:1 均衡光照比例（`Balanced 4:1 Lighting Ratio`）**：晴昼默认采用清透明亮的午后日光（`Bright Afternoon Daylight`）+ 柔和全局环境补光——`DirectionalLight` 主光与 `HemisphereLight` 天空/地面补光按约 **4:1** 有效能量比配平，辅以克制的自然接触阴影（`Contact Shadow` / 轻量 AO），既让建筑与人物有扎实立体感，又避免写实废土常见的暗部死黑与整体发灰。
   - **丝缎风格化材质与轻度次表面散射（`Satin Stylized 3D + Gentle SSS`）**：建筑大面、岩体、红枫叶团与奇点晶体追求**柔和体块、丝缎感平滑过渡、自然色阶渐变与锐利边缘定义**（`smooth, satin-like surfaces` + `crisp digital definition`）；对**高原红枫叶冠、蓝晶奇点、Astra 虹彩晶翼、野外采集果/菌菇**施加轻量级逆光半透/次表面散射近似（自定义 `onBeforeCompile` 轻度 backlit wrap/rim 透光，单材质零额外 Pass），显著拉升通透质感而不增加表面噪点。
   - **28mm 低机位框景 + `21:9` 首访镜头语言（用于 `RegionShowcase.ts`）**：
     - 区域首访英雄镜头优先采用 **低机位中广角（等效 28mm，Three.js `PerspectiveCamera` 约 `FOV 46°–50°`）**，入场自动平滑压入 **21:9 电影宽银幕上下哑光遮幅**（约 `6%–8%`）；
     - 严格组织**三层空间纵深构图**：前景一角局部遮挡框景（如半截红枫枝、混凝土护栏或电塔钢梁）→ 中景核心标志巨构形成主视觉压迫感 → 前景下方保留极小比例的 **阿米娅 × 管理员双人剪影作尺标**，直观放大世界巨构与自然奇观的宏大尺度。
6. **Three.js 风格化程序化地貌、水体、天穹与画质自适应实现参考（借鉴 `Small Gravity` 程序化手法，色板严格保持 `WildArk` 终末地冷灰工业 × 红枫暖窗基调）**：
   - **平滑阶梯台地 + 坡度/海拔分层着墨（对接 `WorldTerrain.ts` / `HighlandTerrain.ts` / `Escarpments.ts`）**：
     - 摒弃高频噪点乱坡，在缓坡台地与梯田区采用平滑阶梯函数（Terraced Smoothstep，如 `h = floor(h/s)*s + smoothstep(0.18, 0.82, fract(h/s))*s`）塑造克制的层叠地形；
     - 着色按法线坡度 `normal.y` + 相对水线高度切分大色块（顶面青灰草坡 / 陡崖哑灰岩层带轻微水平层纹 / 水岸砂砾），零高频贴图噪点，天然适配 `PixelLayers.ts`。
   - **零额外深度 Pass 的水深渐变 + 岸线白沫（对接 `InteractiveWater.ts` / `ChannelWater.ts` / `SpillSurface.glsl`）**：
     - 在水体片元着色器中直接利用解析/贴图地形高度差 `depth = waterY - sampleTerrainHeight(worldXZ)` 驱动三层表现：浅滩半透明透出砂石水床（清透青绿）→ 深水渐变至冷青/冰蓝 → `depth < 0.45m` 及桥墩/礁石边缘叠加柔和动态白色岸线浪花环，零额外深度渲染 Pass。
   - **宽笔触绘画感天空穹顶 + 体积蓬松云团（对接 `Cloudscape.glsl` / `SkyField.ts` / `BrushField.ts`）**：
     - 天空云带采用方向明快的宽平笔刷水粉/油画笔触（而非写实照片噪点云），前景叠加少量柔和低噪 3D 蓬松云团，与远景废楼剪影和 `21:9` 白字首访镜头形成高级概念画质感。
   - **蓬松团块树冠 + 扎实接触阴影（对接 `LeafBrush.ts` / `CanopyLight.ts` / `ContactShade.ts`）**：
     - 红枫、松柏与灌木采用圆润蓬松叶团/尖锥剪影 + 顶部受光半球渐变，并在树根、村落墙脚、电塔底座统一强化柔和接触阴影（Contact Shadow），杜绝程序化模型“飘在地面上”的塑料感。
   - **紧凑 JSON 配方驱动 + 三档网格分离 + `Auto` 动态分辨率缩放（对接 `GraphicsSettings.ts` / `ChunkStreamer.ts`）**：
     - 村落、生态与地貌坚持确定性小 JSON 配方生成，几何体严格区分**近景精细 / 远景简模 / Rapier 简化碰撞体**三档（保住 `npm run build:offline` 单文件包体）；
     - 在 `GraphicsSettings.ts` 中新增 **`Auto` 动态 DPR 档位**（依据滚动帧耗时自动在 `0.75×`–`maxDpr` 之间平滑调节渲染像素比，确保普通集显轻薄本在大世界流畅运行）。

---

## 四、分阶段开发里程碑（M0 → M8 施工路线图）

> 每个里程碑均为**可独立提交、可自动化验收（`npm test` + `npm run build` + Playwright 截图）**的闭环增量。

### M0 · 大世界坐标骨架与地形扩充（地基阶段）
- **核心交付**：
  - 建立 `src/world/WorldRegistry.ts`（7 大区块 Anchor 与边界）与 `src/world/WorldTerrain.ts`（`1400m × 1200m` 连续高度场、平滑阶梯台地与坡度分层着墨、公路网、河谷水系、缓冲荒野）；
  - 将现有 Z-01~Z-05、SKY+、07 院、04 深井入口、东线旧城无损重定位至各自区块 Anchor，确认原有玩法、导航与碰撞全部正常；
  - 接入 `ChunkStreamer.ts` 距离分级显隐与三档网格/碰撞激活，并在 `GraphicsSettings.ts` 补齐 `Auto` 动态分辨率（DPR）档位。
- **验收标准（DoD）**：全图无缝步行/御杖飞越无空气墙、无悬空/穿模；原有 Vitest 回归测试更新坐标断言后 100% 通过。

### M1 · 区域首访镜头演出（终末地经典白色大字）
- **核心交付**：
  - 实现 `src/cinematic/RegionShowcase.ts` 与 `src/cinematic/showcase.css`；
  - 严格按「第三章第 5 节」**28mm 等效低机位（`FOV 46°–50°`）+ 前景局部框景 + 阿米娅/管理员比例尺 + 21:9 电影遮幅**构图规则，为全部 7 大区块 + `SKY+` + `04 深井` 配置专属 `HeroCameraSpline` 与纯白工业大字排版（含坐标/海拔微动效、安全触发保护、跳过键、`visitedRegions` 持久化与终端复看）。
- **验收标准（DoD）**：Playwright 自动遍历 7 个区块入区触发，产出 7 张 1280×720 白色大字定场验收图；战斗/攀爬期间不误触发；无镜头卡死。

### M2 · 终末地风基建重塑与「阿米娅拉电线」系统
- **核心交付**：
  - 实现 `src/power/PowerGridSim.ts`（BFS 电网拓扑、跨区输电、接入 100ms 工业与家居功率账本）；
  - 建模/程序化生成终末地风**协议核心、8.5m 中继塔、3.2m 配电桩**与工业写实化机器外壳（黑灰/哑白/信号黄/耐候钢）；
  - 实现 `src/power/WirePullController.ts` & `PowerVisuals.ts`：阿米娅亲手牵引悬链线电缆、移动/跳/滑翔兼容、75m 跨距与落点预览、一键连续插桩、通电多米诺电流流光与声效。
- **验收标准（DoD）**：Vitest 覆盖环路电网、断塔重算、功率过载、跨距限制；Playwright 实测操控阿米娅从 07 站连拉 3 根中继塔点亮远端水泵，验证电流脉冲与机器真实启动。

### M3 · 美术风格统一与程序化村落 / 农庄 / 自然生态 / 基石造裔扩展
- **核心交付**：
  - 升级 `KitArchitecture.ts`、`StudioExterior.ts` 与 `ProceduralMaterials.ts`，严格对照参考图 `04_modular_village_architecture.png`、`11_clean_ingame_render_benchmark.png` 与「第三章第 5–6 节」**4:1 均衡光比 + 丝缎感风格化材质 + 红枫/晶体轻量次表面散射 + 零深度 Pass 浅水渐变岸线白沫 + 宽笔触天空云带 + 墙脚/树根接触阴影**规范，落地清爽低噪的写实废土工业 + 温馨木构内衬建筑与自然渲染体系；
  - 实现 `src/world/VillageBuilder.ts` 与 `data/world/villages/*.json`，在 Zone 02（工程师营房）、Zone 03（枫蜜拓荒村）、Zone 05（矿工营地）、Zone 07（白汀湾梯级民居群）批量程序化铺设建筑与生活小品；
  - 对照 `06_maple_vegetation_crops.png` 与 `07_npc_residents_lineup.png`，升级三形态高原红枫（含采汁口与飘落红叶）、6 种可采集植物、4 阶段农田作物（`FarmEstate.ts`）与 5 类 2.8 头身 SD 村落 NPC；
  - **Zone 06 基石造裔占位与热替换接口（重要）**：原仓库中的**「盾卫」不属于基石阵营**，现阶段开发请**先临时沿用现有盾卫/炮台作为 Zone 06 占位模型与战斗逻辑原型**（严禁在命名、图鉴或剧情中将盾卫归属为基石阵营），同时在代码中抽象出独立的模型热替换注册口（如 `src/combat/Zone06EnemyVisualRegistry.ts`，预留 `keystone_bulwark` / `keystone_prism` / `keystone_centurion` 三个模型槽位），待作者后续制作好终末地 2.0 风格的基石造裔 3D 模型资源（参考 `12_keystone_creatures_and_astra.png` 与 `00_official_keystone_refs_sheet.png`）后可零代码侵入一键替换。
- **验收标准（DoD）**：村庄 DrawCall 符合预算（每村 ≤ 6）；室内外碰撞无卡脚；Zone 06 临时占位敌人战斗闭环正常且模型替换接口可单测验证；晴昼/黄昏/星夜（含通电窗灯）三时段审图通过。

### M3.5 · 开放世界饱食度、野外采集与方舟/终末地经典烹饪系统
- **核心交付**：
  - 实现 `src/survival/SatietySim.ts`（正向激励型 0–100 饱食度、三档状态、不饿死规则、乘车/长椅暂停衰减、双 Buff 槽倒计时）与 `src/survival/CookingRecipes.ts`（兼容原 `homeMeals.json`，扩展至 36+ 官方图标 + 7 道 WildArk/玩家名菜）；
  - 实现野外石灶篝火（支持 `1` 熔燃相直接生火开锅）、野外采集物交互与 07 站工业罐装/胶囊封装台；
  - 接入 `00_official_foods_sheet.png` 与 `10_wildark_custom_foods_and_campfire.png` 对应道具图标，并在主 HUD 左下集成饱食条、Buff 倒计时与 `[5][6]` 快捷食槽（对照 `08_ui_hud_and_region_title.png` 与 `09_ui_avg_and_cooking_menu.png`）。
- **验收标准（DoD）**：Vitest 覆盖饱食消耗、熔燃点火、配方合成、同类 Buff 覆盖与存档迁移；Playwright 实测野外采集 → 熔燃点火 → 烹饪食用触发 Buff。

### M4 · 全图环线铁路与「乘车观光」系统
- **核心交付**：
  - 严格对照 `05_ring_train_and_station.png` 实现 `src/rail/RailNetwork.ts`（3.6km 闭合样条 + 7 站 + 跨湖/跨谷钢桁架桥 + 5 个分阶段解锁轨段）、`TrainSim.ts`（进出站加减速、通电校验、真实货物装载同步）与 `TrainView.ts`（写实电力机车 + 温馨玻璃观光客厢 + 露天货运板车）；
  - 实现玩家登车/离车与三种观光镜头（靠窗伴乘视角 / 车顶观景台 / 电影跟车环绕），以及经过地标/自建房时的非阻塞轻字幕彩蛋。
- **验收标准（DoD）**：Playwright 实测完整环线通车一圈，验证零脱轨、三种视角切换流畅、在车厢中清晰可见沿途电塔、农田与玩家自建房屋。

### M5 · 明日方舟式 3D/体素 AVG 对话演出器
- **核心交付**：
  - 对照 `09_ui_avg_and_cooking_menu.png` 实现 `src/story/ArknightsDialogStage.ts` 与 `src/story/scriptParser.ts`（兼容并扩展 `.wa` DSL：`@mode`、`@card`、`@stage`、`@fx`、`@choice`、`@cond`、`@unlock`）；
  - 集成独立透明 Three.js Portrait Viewport，复用 `RabbitRig` / `AdminRig` / `AstraRig` / `Neighbors.figure`（自动同步写实原画/体素切片模式），支持三站位、发言高亮/旁听压暗、PRTS 扫描线通讯框、6 套轻量姿态、`AUTO / LOG / SKIP梗概确认`、过肩短对话模式与乘车轻字幕模式。
- **验收标准（DoD）**：全部 5 位核心角色在原画与体素两种模式下均可正常入画与明暗切换；对话期间正确暂停/恢复物理，无焦点泄漏。

### M6 · 六幕完整温馨末世剧情实装与全玩法串联
- **核心交付**：
  - 直接接入已校验定稿的 `MainStory_v2.wa`（40 场主线）、`Byways_v2.wa`（18 篇支线与乘车轻对话）及 `check_v2.py` 校验器（覆盖管理员认识罗德岛、07 站源石协议底层权限震撼演出、Zone 06 苍白基石造裔与神秘「永恒的新生」Astra、拉电线、野炊、深井、断铃绳、收工站与全环通车）；
  - 将**管理员**从序章起绑定为常驻核心 NPC（自然解锁 `U` 键切换与并肩乘车）；
  - 打通全部任务触发器、状态持久化（`storyProgress`）、旧存档安全迁移，并确保**主线尾声演职表结束后无缝返回大世界永久自由探索与建造模式**（不锁档、不踢回标题，全部 7 区、电网、环线列车、暖窗早市、建家与剩余支线可无限游玩）。
- **验收标准（DoD）**：支持全新档从序章玩到全环通车尾声并无缝转入永久自由探索，且支持按阶段直达试玩；无软锁，所有分支均有真实玩法/台词反馈。

### M7 · 全量性能优化、离线打包与终验交付
- **核心交付**：
  - 全图 7 区块 × 3 时段（晴昼/黄昏/星夜）审图回归与性能 P95 基线核对；
  - 校验 `npm test`、`npm run build`、`npm run build:offline`（单文件断网可完整跑通大世界、拉电线、乘火车与 AVG 剧情）。

---

## 五、可直接投喂给 GPT 的开发启动 Prompt 模板

当你准备把具体里程碑交给 GPT / Coding Agent 执行时，直接复制以下模板并填入对应里程碑编号（如 `M0` / `M2`）即可：

```markdown
# 任务指令：执行 WildArk v2.0 里程碑 [填入 M0~M7]

## 项目背景与铁律
你正在迭代开源《明日方舟》同人 3D 物理沙盒项目 `AkinoToki/WildArk`（TypeScript + Vite + Three.js + Rapier3D WASM + Vitest）。
请先阅读仓库中的 `README.md`、`docs/ART_DIRECTION.md` 与当前相关源码，严格遵守以下开发红线：
1. **复用优先**：严禁破坏既有四相源石技艺、100ms 整数步工业/物流模拟、已有存档迁移链路与 `npm run build:offline` 单文件断网构建。
2. **美术与清爽降噪红线**：所有新增建筑、电塔、车站、铁路与 Zone 06 基石造裔在**形体比例与色板**上对齐 `HighriseRuins.webp` 与参考图 `01`–`07`、`12`，在**表面清爽度与纹理密度**上严格对齐 `11_clean_ingame_render_benchmark.png`——使用干净的大受光色块与宽笔触着墨（墙面/地面内部反差 15%–25%），严禁堆砌高频碎纹理，把高对比细节留给交互点与 SD 角色，并确保 `PixelLayers.ts` 体素视图下无闪烁锯齿。
3. **性能红线**：批量重复元素（草、麦田、枕木、电塔、村落民居）必须复用 `PaintedBatch.ts` 或 `THREE.InstancedMesh`，控制 DrawCall 增量，并严格与 Rapier 物理碰撞同步。
4. **验证红线**：每完成一个子任务必须运行 `npm test` 与 `npm run build` 验证零报错，并补充对应的纯逻辑 Vitest 单测和（如涉视觉/交互）Playwright 实机验证脚本。

## 本次里程碑目标（来自《WildArk_GPT工程开发计划书_v2.md》）
[粘贴对应 M0~M7 的核心交付内容与相关 TypeScript 接口契约]

## 执行要求
1. 先输出你阅读现有代码后的精确文件修改清单与风险点；
2. 小步提交、保持类型严格（零 `any` 滥用），保留原有注释风格；
3. 完成后汇报：改动文件、新增测试数量、构建与离线包体积变化、以及尚需人工目视确认的画面点。
```

---

> **全套交付物已齐备**：大世界策划案 + GPT 工程开发计划书 + 12 张参考图（含 `11` 号清爽实机定调与 `12` 号基石造裔）+ 77 枚原作官方原图与 3 张母本板 + 已校验的 40 场主线/18 篇支线 `.wa` 完整剧本集。如需打包提交至 `WildArk` 仓库的独立规划分支（如 `docs/v2-openworld-plan`），确认后即可一键执行！
