# WildArk · Astra | 首领角色资产

Astra 是这份资产的临时代号。先用支持 WebGL 2 的浏览器打开 `Preview/WildArk-Astra-Viewer.html`，可离线旋转、缩放、查看骨架和线框，拖动滑条可逐段查看动作。网页 Demo 优先加载 `Web/WildArk-Astra-Web.glb`。角色网格、贴图、骨架和六段动画都在这一个文件里。

## 选择版本

| 文件 | 建议用途 | 三角面 | 颜色贴图 |
| --- | --- | ---: | --- |
| Web/WildArk-Astra-Web.glb | 网页实机与常规距离 | 31,499 | 2048 × 2048 |
| Game/WildArk-Astra.glb | 近景和展示 | 50,235 | 4096 × 4096 |
| Game/WildArk-Astra.fbx | DCC 或游戏引擎导入 | 50,235 | 4096 × 4096 |
| Source/WildArk-Astra.blend | 可编辑网格、权重和动作 | 50,235 等价 | 4096 × 4096 |

- 两版 GLB 的运行时顶点数分别为 21,955 和 34,196。每版含一个蒙皮网格、一个材质、一个 UV 通道。采用双面 KHR_materials_unlit 材质，保留贴图中的手绘明暗。未启用 Draco 或 KTX2。
- 模型在绑定姿态下从鞋底到呆毛顶端高 1 米。地面高度为 0。GLB 使用 Y 向上、角色面向 +Z，Blender 用 Z 向上、角色面向 −Y。缩放、旋转和位置请施加在整个场景根组上，让网格和骨架一同移动。
- 仓库中的 Blender 工程和 FBX 均通过相对路径引用 [Textures/WA_BaseColor.png](Textures/WA_BaseColor.png)。请保留 Source、Game、Textures 的目录关系。Blender 4.3.2 源工程默认播放待机。选中 WA_Rig，在动作编辑器中切换动作，时间范围按下表帧数设置。检查原始姿态时切到骨架数据属性的 Rest Position。FBX 导入后若颜色或背面显示有误，可将 Textures 中的 4K 贴图设为 sRGB，配双面 Unlit 或项目卡通材质。骨架按通用骨骼动画导出，尚未测试 Unity Humanoid 重定向。
- 不同精度的 GLB 共用 UV 布局，Textures 另附两种分辨率的独立 PNG。请避免直接套用原始图集。

## 动作与时序

所有动作按 30 fps 采样，首末姿态闭合。GLB 名称见下表，部分 FBX 导入器会添加骨架名称前缀。基础移动已移除水平累计位移，保留身体重心起伏，平移与转向由游戏控制器驱动。

| GLB 动作 | 采样帧 | 时长 | 建议 |
| --- | ---: | ---: | --- |
| Idle | 250 | 8.300 s | 默认循环待机 |
| Walk | 30 | 0.967 s | 前行，起始速度约 0.558 m/s |
| Run | 22 | 0.700 s | 奔跑，起始速度约 1.256 m/s |
| Strafe_L | 21 | 0.667 s | 向角色左侧横移，约 1.205 m/s |
| Strafe_R | 21 | 0.667 s | 向角色右侧横移，约 1.205 m/s |
| Boss_Flare | 85 | 2.800 s | 由待机姿势抬臂，四枚水晶展开后回落。建议单次播放 |

移动速度按参考动作的位移估算，角色整体放大时可按比例调整，并结合脚步接触复核。Boss_Flare 的双臂和水晶在约 1.5–1.85 秒展开，可在此区间挂接视觉效果。文件只包含角色动画，未写入命中事件、伤害判定、粒子、AI 或场景逻辑。

从压缩包内 12 份基础动作中取用了 idle、walking、running、left strafe 和 right strafe。另两份慢速侧移、四份转向和跳跃仅做参考。未把参考文件的模型或原始 FBX 加入交付包。Boss_Flare 使用调整后的待机作为基础，另行制作了双臂、头部和挂饰关键帧。

### Three.js 接入

以下示例从 WildArk 的 `src/main.ts` 加载角色。请在逐帧更新中调用 `mixer.update(deltaSeconds)`。动作时长和参考移动速度列在 [asset.json](asset.json) 中。

```ts
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import bossUrl from './assets/characters/wildark-astra/Web/WildArk-Astra-Web.glb?url'

export async function loadAstra(parent: THREE.Object3D) {
  const { scene, animations } = await new GLTFLoader().loadAsync(bossUrl)
  parent.add(scene)
  const mixer = new THREE.AnimationMixer(scene)
  const clips = new Map(animations.map(clip => [clip.name, mixer.clipAction(clip)] as const))
  const idle = clips.get('Idle')!
  const flare = clips.get('Boss_Flare')!
  flare.setLoop(THREE.LoopOnce, 1)
  flare.clampWhenFinished = true
  idle.play()
  return { scene, mixer, clips }
}
```

切换动作时建议短暂交叉淡化。播放一次 Boss_Flare 后，按状态机切回待机或移动。左右以角色自身方向为准。角色整体移动与基础动作速度分开控制。复制多个蒙皮实例时可使用 SkeletonUtils.clone，每个实例单独维护 AnimationMixer。

## 绑定

保留 tripo 角色的 33 根 mixamorig 骨骼和层级，新增 60 根，共 93 根。84 根实际参与蒙皮，所有顶点权重已归一化，每顶点最多 4 个影响。原角色手部只有单条指骨链，当前以手掌为主、少量手指跟随，未扩建十指独立控制或面部表情系统。

| 部件 | 骨骼前缀 | 新增数量 | 分配方式 |
| --- | --- | ---: | --- |
| 呆毛、侧发、后发 | WA_Tuft、WA_Fringe、WA_Bob | 13 | 呆毛三节，左右侧发各两节，后发三区各两节。发顶和星形发饰跟随头部 |
| 白裙 | WA_Skirt | 16 | 八个方向，每组两节。纵向过渡并混合相邻扇区 |
| 外摆、兜帽 | WA_Coat、WA_Hood | 17 | 外摆独立八组双节，帽子随上背轻摆 |
| 四枚水晶 | WA_Crystal | 8 | 每枚两节。悬链和晶体分开，晶体整体随末节，避免拉伸 |
| 领结、飘带、星坠 | WA_Bow、WA_Ribbon、WA_Pendant | 6 | 领结与星坠各一节，两侧飘带各两节 |

跟随和摆动由动画关键帧驱动。若接入运行时物理，请明确分配接管的骨链，避免两种驱动叠加。此包未配置实时布料、刚体或碰撞器。

## 拓扑和贴图

- 只对带 tripo 的角色网格做编辑。原始 51,477 等价三角面，85 条多面共边。保留脸、头发、服装标识、发饰和水晶主体。分离多面共边和错误相连的面扇，按有效对角线拆分局部扭曲面。
- 白裙重建为 10 褶，80 边一环，共 2,320 个四边面。裙边向内折返至内衬。蓝色外摆为两片独立面板共 572 个四边面，保留前开襟、后分叉和侧面银色图案。重制这些部位的布面明暗、褶线与描边，调整星坠、腰链与下摆的间距。
- 双膝和袜口以每环 16 边衔接，重排为 288 个连续四边面。膝前和膝后权重过渡宽度不同。源工程的 LOOP_ 顶点组用于检查环线，RG_ 顶点组对应工作区。
- 其余表面基于 原始 tripo FBX 内嵌的 8192 × 8192 颜色贴图在线性空间重采样，按新 UV0 烘焙、扩边。共 342 个图块，UV 面积利用率 73.36%，4K 岛间距预留约 12.8 像素，2K 约 6.4 像素。两版 GLB 中检测到的重叠、翻转、退化 UV 三角面均为 0。
- Web 版相对主版减少约 37.3% 的三角面。保住面部、关键裙褶、水晶和双膝，绑定姿态八个水平角度的剪影交并比均高于 99.8%。

## 仓库版本

网页模型与离线查看页沿用交付包原文件。高清 GLB 对内嵌 PNG 进行了无损压缩，4K 像素、网格、骨骼和动作数据保持一致。Blender 与 FBX 改用共享贴图后，已在新目录重新打开并验证六段动作，共 429 个采样帧的蒙皮顶点坐标与原包一致。可在本目录执行 `sha256sum -c SHA256SUMS.txt` 校验全部 25 项内容。

## 验收范围和限制

1. **编辑网格**包含 25,973 个顶点，22,401 个四边面和 5,433 个三角面。15 条指定闭环全部通过。非流形边和点、方向不一致边、重复面、孤立点、退化面均为 0。整体保留独立衣片、发饰和开放边界。默认全身几何检查仍有 12 项未达阈值，涉及 261 个同位置顶点、部分细长面、局部边流、密度变化和极点集中。并非整身全四边面细分模型。避免全局按距离合并顶点。
2. **动作检查**覆盖两版网格各 429 个采样帧和 423 个相邻帧中点。检查了腿与裙装、手和袖与裙装及水晶、白裙与外摆、腿与水晶、衣摆与水晶、各水晶之间和两层裙装分别自交。所测组合未检出穿插。双腿另做了逐帧检查，鞋内原有鞋扣、鞋面等接合面互相重叠。没有逐一测试所有微小饰件与相邻表面。
3. **接地**按平地和 1 米绑定高度校准。30 fps 采样时未发现显著陷地，帧间插值抽查中跑步时鞋底最多低于地面约 3.1 毫米。斜坡、急停、混合动画和其他动作还需结合游戏控制器或足部 IK 验证。
4. **导出**两版 GLB 均通过 Khronos glTF Validator，错误和警告均为 0。用 Blender 重新导入 FBX 与两版 GLB，每段抽 13 帧对照蒙皮顶点，最大位置偏差小于 0.004 毫米。离线查看页在 Chromium 的桌面和手机尺寸下检查了六段动画。资产尚未在 WildArk 的实际关卡中测试。

QA 目录中 loops 和 metrics 分别记录闭环与全身几何检查，game-all、web-all 和 midpoints 记录动作检测，roundtrip 记录导入偏差。LOD 和 glTF 校验见同目录的 JSON。Preview 目录含绑定姿态、布线及 UV 对照、离线查看页和动作短片。

## 2026-12-21 角色局部完善

参考 [角色结构与贴图完善](../../../../docs/CHARACTER_POLISH.md)。Web 与 Game 已按真实发束 UV 区域轻微整理原色，保留白发主轮廓、明暗、星饰、眼睛及晶翼。网格、骨骼、动作与法线数据保持原样。Source 和 FBX 引用同名新版 4K 色图，离线查看页内嵌了新版 Web GLB；旧视频/原图/拓扑 QA 保留历史参照。[四视图对比](QA/Polish-Comparison.jpg) · [后发对照](QA/Polish-Hair-Detail.jpg)。

## 四视图修整 R2

两版同步重绘双星发卡、兜帽和袖口的星纹，保留原网格与绑定。详见 [R2 修整记录与复现方法](../../../../docs/CHARACTER_R2.md)。
