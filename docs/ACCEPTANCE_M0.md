# WildArk v2 · M0 统一地表、流式装配与画质验收

本轮基于本地 `dev/v2-m0` 的 `781cddc`，对应远端规划 [e8a6715](https://github.com/AkinoToki/WildArk/commit/e8a6715df0212a7f8fa1d1203bbb2a12435bc54a) 与 [842a0b3](https://github.com/AkinoToki/WildArk/commit/842a0b3af4c08409c18c0788636ba7ca84a23ee9)。后续施工同时查看 [02 第三章](./v2-openworld-plan/02_GPT工程开发计划书_v2.md) 和 [06 第五节](./v2-openworld-plan/06_程序化架构与渲染体验增强指南_v2.md)。运行时继续使用 Three.js WebGL、GLSL 和单文件离线打包，无新增依赖。

## 取样与落点

- 在 `src/world/WorldTerrain.ts` 调用 `sampleWorldHeight(x,z)` 和 `sampleWorldBiome(x,z)`。输入是绝对世界米制坐标。局部场景先通过 `toWorld` 换算，避免切区后地表滑动。原来的 `worldHeight` 是同一函数的兼容导出。
- 高度来自近景网格相同的三角形插值。两座井口内返回井沿基准高，井内落点还要检查 `inShaft` 及实际井道碰撞。坡度取四米邻域的中心差分，适合着色和生态。角色行走仍由真实三角面判定。
- `data/world/plateau.json` 管理 3.6 米阶高、三组低频起伏和五种基色。保留两块旧草场的 2 米采样、公路与锚点净空。生态样本提供高度、法线、坡度、生态带、湿度、可种树标记、水位与归一化权重。河面跟随浅滩水位，寒湖沿用旧物理水域边界。河谷浅滩保留步行通行，原有浮冰和浮力仍限定在寒湖。
- 地标在合批前按中心和底面四角取地基，桥面标高、吊臂和 SKY+ 的悬空高度保留。后续电塔、村落和铁轨桥墩沿用这套落点查询，跨越井口时单独设计基础。

## 分帧与碰撞

`FrameWorkBudget` 在一次实际渲染帧起点清零。M0 选择 6 ms 的 CPU 装配预算，其中 2 ms 为近景保留。近景超时会挤占后台额度。生成器分批准备高度、颜色、法线、索引和碰撞数据，按到地块边界的最近距离排序。已有地面保持可见，替代网格准备好才切换。掉头、卸载时取消过期任务。

- 近景小于 280 m，280–650 m 使用地形简模，650 m 外保留远山和地标剪影。
- 玩家 260 m 内和列车前方 120 m 范围按需挂载 Rapier。碰撞网格仅保留位置与索引，压缩共面行段，保留地块边缘、井口、非平面格的对角线。近景可提前准备 20 m 缓冲区的碰撞数据。
- 预算是可协作的工作时间目标。冷启动和传送时，48 m 内的可见地面及当下必需的碰撞优先同步完成，单次 Rapier 操作、着色器编译及 GPU 上传仍可能超过预算。固定时钟审图和 Node 验收同步跑完相同生成器，分帧行为单独用可控时钟验证。

## 画质与输入

按 G 查看自动分辨率的实际像素与倍率。沿用原有 `auto` 键。按已渲染帧的滚动耗时判断负载，目标默认 60 FPS，锁 30 帧时跟随。持续高负载每次降 0.05，恢复时每次升 0.025。正常范围从 0.75× 到按设备 DPR、1.5× 上限和 240 万像素软预算算出的最大倍率。显卡纹理尺寸硬上限优先。堆叠像素以最高倍率的格距为准，降档时缩小实际着色网格。720p、1080p、原生档不参与自适应。

`LookEase` 以每个鼠标事件的二维位移判定快甩。达到 6 px 的输入当帧完整传递，微动在约 50 ms 内按指数分摊。丢焦、切换指针锁、轮盘或清空输入时取消余量。

## Zone 06 模型交接

盾卫与失控炮台仅为临时占位。名字、阵营、图鉴、AI、生命和碰撞均沿用原逻辑，注册槽只负责外观。模型用米制、脚底位于 Y=0、朝向 +Z 的独立根节点。载入后使用下面的接口，撤销时恢复占位模型。

```ts
const registry = Zone06EnemyVisualRegistry.forWorld(physics);
const remove = registry.register('keystone_bulwark', { root: loadedRoot, dispose: releaseOwnedAssets });
// 卸下当前模型时调用，过期回调不会移除后注册的新模型。
remove();
```

`keystone_bulwark` 与 `keystone_prism` 分别接入南侧盾卫和炮台。`keystone_centurion` 仅预留槽位。可替换模型的标准材质会按实例隔离，冻结、束缚解除后恢复原色。共享几何和纹理由资源所有者管理。

## 后续里程碑验收点

| 阶段 | 施工要求 |
| --- | --- |
| M1 | `RegionShowcase.ts` 与 P 键观景共用全画幅 mm ↔ 垂直 FOV 换算。24 mm 画幅高度下 28 mm 约为 46.4°。七区首访采用低机位、前景局部框景、下方双人比例尺与 21∶9 哑光遮幅。遮幅按窗口实际宽高计算。 |
| M3 | 对照 11 号图保持冷灰工业与红枫暖窗、15%–25% 内部反差。4∶1 主辅光、丝缎大面、轻量逆光透射、解析水深与动态白沫、宽笔触云带、蓬松树冠、墙脚及树根接触阴影。水体不加深度 Pass。 |
| M3 | 白汀湾和农庄用 `windowTexture` 程序化生成带室内层次的 DataTexture。塔顶标、暖窗、信号灯在接近亚像素时平滑切换为稳定远灯。Zone 03 麦田与草海通过 `uActorPos` 控制约 1.4 m 内的顶点压弯回弹。工业建筑五尺度互质微旋转细节在约 85 m 外平滑淡出。04 深井出入口做平滑曝光。可选用同一个 `uWetness` 驱动湿地及住宅玻璃雨痕。 |
| M3.5 / M4 | 饱食、跨距、到站等信息变化时展开，平时收束为轻量行。昼夜用内联 SVG 微线条。列车玻璃雨痕与夜景远灯纳入乘车验收。 |

## 契约与实测范围

| 检查 | 防止的回归 |
| --- | --- |
| `groundSeam.test.ts`、`worldTerrain.test.ts` | 全图 42 块地形，东西 36 条、南北 35 条公共边。近近、近远、远近、远远组合逐点比较位置、法线与颜色，两侧碰撞网格逐点比较位置。另查七区锚点、台地过渡、岸线与生态权重。 |
| `terrainCollider.test.ts`、`worldLandmarks.test.ts` | 检查压缩后坡面、岸线和井口，桥墩触地，塔基贴合，SKY+ 保持悬空。 |
| `frameWorkBudget.test.ts`、`chunkStreamer.test.ts` | 验证前景保留、超时扣减、分帧与同步网格完全一致，掉头和重置时没有陈旧任务、空地面或失效句柄。 |
| `graphicsSettings.test.ts`、`stackPass.test.ts`、`lookEase.test.ts` | 检查帧耗时波动、降档与回升、像素网格、30–144 Hz 输入守恒、快甩阈值以及失焦清空。 |
| `zone06EnemyVisualRegistry.test.mjs` | 检查撤销、重复替换、共享材质隔离与状态色恢复，保留攻击提示、物理轴心及占位身份。 |

`scripts/sweep-m0.ts` 先同步遍历全图，再用正式预算调度器和角色控制器通过 9 段区间道路。道路从各锚点外 90 米处起止，只核对区间通行，城内门、楼梯和任务交互另有测试。2026-12-30 共检查 7,549 步、2,061.75 米，最大采样与射线高差约 0.00000003 米，终点无待装配任务。全图近景、简模、碰撞分别为 268,946、68,276、224,610 个三角面。统计不含地标和植被。

## 复验入口

```sh
npm test -- --pool=threads --maxWorkers=2 --minWorkers=1 --testTimeout=30000 --retry=2
npm run build
npm run build:offline
node_modules/.bin/vite-node scripts/sweep-m0.ts
python3 scripts/review-m0.py .review/m0
python3 scripts/check-m0-offline.py .review/offline
python3 docs/v2-openworld-plan/narrative/check_v2.py
```

浏览器脚本使用 Python Playwright，可用环境变量 `CHROMIUM` 指定浏览器。需要单独检查跨区步行、飞行和地图点选时，执行 `python3 scripts/review-m0.py .review/crossing --crossing-only`。在软件 WebGL 环境中建议两种浏览器检查串行运行。

离线测试以断网环境打开 `dist/WildArk.html`，通过受控帧时间戳检查画布与画质面板。本轮在 1024 × 576 视口中，Auto 从 1.00× 降到 0.95×，实际渲染尺寸为 972 × 547，CSS 尺寸保持不变。12 个固定视角中最高为 191 次绘制调用（观测高地）和 629,019 个三角面（白汀湾）。这些是画面复杂度数据。持续帧率、加载时的帧耗时分布以及台地受光效果仍需在目标集显上验收。
