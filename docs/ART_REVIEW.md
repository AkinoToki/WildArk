# WildArk 实机画面对照

使用项目的 Vite 开发环境、Python 3、Pillow 与 Playwright。预先安装 Playwright 的 Chromium，也可用环境变量 `CHROMIUM` 指向已有的浏览器。游戏发布包、离线构建和单元测试均无需 Python 或 Blender。

```sh
npm run review -- --out .review/base --views 4,4f,5,5f,6,6f,7,7f,8,8f,window,desk,roof --walk
npm run review -- --out .review/next --views 4,4f,5,5f,6,6f,7,7f,8,8f,window,desk,roof --walk --compare .review/base --album window,4,5,6,7
npm run review -- --out .review/night --time night --weather rain --gi --views 4,4f,window,7
```

- 每个输出目录独立保存无界面 PNG 和 `metrics.json`。用 `--views 1,2,3,4,5,6,7,8,9` 复查全地图，数字后加 f 使用第二机位。剧照使用观景系统，`--walk` 在实机场景中按固定位置、朝向和 60 Hz 步长重放门口转弯，保留实时碰撞和相机跟随。实际通行另由 eastCamera、whaleTravel 等场景测试验证。
- 添加 `--album window,4,5,6,7`，在对照通过后生成 `compare.html`，将所选机位的两版原始 PNG 和绘制统计内嵌到同一份离线文件。拖动分界线或使用方向键检查细节。新增机位、更换浏览器或修改镜头后，先用同一套相机重新采集基准图。
- 先以 960×540 检查轮廓与主次，再用 `--width 1920 --height 1080` 检查局部。可选 `--time day|dusk|night`、`--weather clear|rain|mist|wind`、`--gi`。比较时保持同机、同浏览器、同参数和机位顺序。软件渲染可加 `--software`。
- 统计从帧开始清零，覆盖阴影、场景、反射和合成。三角面是本帧累计提交量。像素变化率记录任一 RGB 通道差超过 3 的面积。硬件差异、时间相关的着色器和随机序列变化都会影响像素，需检查图片判断原因。
- 可在目标显卡上添加 `--samples 60`，采集预热后逐帧同步的帧耗时和 P95。这包含 CPU 和 GPU 等待时间。软件渲染耗时不可当作玩家设备帧率。
- 脚本只在 review 开发模式启用控制器。空白帧、加载错误、相机位置、朝向、视角、分辨率或对照配置不匹配会终止检查。视觉变化和绘制量增幅留给审图时判断。长时间录制、批量离线渲染和云端服务均不需要。

## 复查顺序

1. 看缩略图，确认主角、目的地、天际线和明暗分区。回到原比例，检查接触阴影、轮廓穿插与贴图。
2. 看进门、转身和室内外衔接的连续画面。在游戏内绕行，避免为单个机位改坏可探索空间。
3. 对照同一时段的上一版，区分有意的风格变化与回归。保留能改善画面的修改，复查默认档、GI+、雨夜与重置。

## 可编辑样板

一楼育种台由 Blender 4.3.2 离线制作。运行下列命令将重建运行模型并在临时目录另存九个部件可分别编辑的工程。可用 `--output` 另存测试 GLB，`--preview` 另存预览图。先关闭占用显存的其他渲染任务，避免并行启动多个重任务。

```sh
blender --factory-startup -b -t 3 --python-exit-code 1 -P scripts/blender/garden_station.py -- --source /tmp/GardenStation.blend
```

模型约定米制，导出后 Y 向上、正面朝 +Z，桌面正下方的地板为原点。保留材质、法线与顶点颜色。按每个顶点 40 条短射线烘焙近处遮蔽，实时日照、灯罩光斑和地面投影由运行时负责。普通构建直接读取已提交的 GLB，独立打包使用顶点颜色的环境模型与带贴图的角色。检查入口 `tests/gardenModel.test.mjs`、`tests/characterAssets.test.mjs`。构建后在断网模式重新进入东线以验证模型已嵌入。

`4f` 对应玩家可选的育种台构图，`window` 靠近椅子，`lobby` 保留旧的入门广角，`desk` 朝前台，`roof` 看向屋顶老树。

## 东线旧城

两轮比较都使用同一组固定机位。公开观景 07 的第二机位现对准驾驶舱，旧版的远景保留为 `dockWide`。拍摄白汀湾与新版 07 时可以使用以下命令。

```sh
npm run review -- --out .review/port --views balcony,avenue,district,5,5f,viaduct,7,wheel,dockWide,4,4f,6,gulf
npm run review -- --out .review/next-port --views balcony,avenue,district,5,5f,viaduct,7,wheel,dockWide,4,4f,6,gulf --compare .review/port --album district,avenue,balcony,5,viaduct,7,wheel
```

普通构建直接使用仓库中的地块与两份 GLB。需要再制作时，使用 Blender 4.3.2 逐个执行以下命令。可给两个建模脚本传入 `--output` 另存 GLB，默认会更新游戏资产。

```sh
blender -b -t 2 --factory-startup --disable-autoexec /path/to/城市节点.blend --python-exit-code 1 -P scripts/blender/east_city.py -- src/east/CityLots.json
blender --factory-startup -b -t 2 --python-exit-code 1 -P scripts/blender/ferry.py -- --source /tmp/Ferry.blend
blender --factory-startup -b -t 2 --python-exit-code 1 -P scripts/blender/viaduct.py -- --source /tmp/Viaduct.blend
```

原始布局由半径 5、10、15 的三层节点生成，转换时使用求值后的变换。每行地块为 `[x,z,宽,深,楼层,楼型,来源层]`，长度使用游戏米制，保留房屋间距、北侧悬环视廊及现有通行区。远处整座城区用一个实例批次，近街住宅沿用现有 3.38 米层高和街谷碰撞。墙面日照跟随场景，居室亮度由当地日照与雨量共同控制。

船桥以甲板为原点，高架以倾斜桥面为原点。导出时保留本地坐标、顶点色和材质名称。跑 `npm test` 可复查地块间距、几何数量、净空、走廊、加载失败回退及重置。渲染验收时再检查低角度的窗框、桥底和驾驶舱，确保雨夜没有发白的整片窗墙。

## 巨构与街谷的分层对照

用同一组固定镜头检查从体量到笔触的变化。正式版始终绘制完整城市。开发审图模式提供三档，`mass` 检查楼体、负空间和天际线，`grid` 恢复立面、露板和密集窗列，`paint` 再叠加墙面破损、垂藤与积灰。三档都保留地形、近景道路和天气。树庭、白环和出生坡可以作为对照机位。

`district` 是调镜前的白汀湾构图。游戏内观景 08 对应 `8`，用于检查新构图。基准图在旧版采集，沿用同一份机位表。先在旧版设置下方的 `views` 变量，用 `npm run review -- --out .review/previous --views "$views" --width 1440 --height 810` 记录旧版，再在目标版运行下面的命令。软件渲染环境每轮都使用 `--software`。

```sh
views=district,arcade,8f,5,5f,skywalk,spine,high,brink,6,4,1
for pass in mass grid paint
do
  npm run review -- --city "$pass" --out ".review/$pass" --views "$views" --width 1440 --height 810 --compare .review/previous || exit 1
done
python scripts/city-study.py .review/previous .review/mass .review/grid .review/paint .review/city.html \
  'district=白汀湾' 'arcade=高架下的光' '8f=旧住宅转角' '5=倒悬街谷' '5f=断环高架' 'skywalk=上层空廊' 'spine=沿街仰望' 'high=新旧楼层'
```

生成的单文件可断网浏览。数字 1–4 单独查看四个阶段，S 恢复对照，F 放大，左右键切换机位。页面使用内嵌 WebP 预览，像素检查以原始 PNG 为准。

- `CityVolumes.ts` 中的地标使用同一立方体原型，在局部坐标系里搭建。保留原节点地块，运行时为巨构留出占地。调整倾角或外挑构件后检查旋转包围盒、悬环视廊和两侧残桥间的天空。
- `CityFacade.glsl` 以米为单位按楼体方向划分窗列。墙面干刷跟随建筑，雨痕沿世界重力方向。只有少数露板边缘需要额外的悬垂植物。近街的窗玻璃和墙面共用 `TenementWeather.glsl` 的风化遮罩。
- `streetCrowns` 同时控制高层实例和两栋旧楼的整体碰撞高度。沿街测试从实际地面或倒塌路板开始攀爬，跨过旧楼顶并翻上新屋顶。海湾外围大楼保留远景用途。

### 白汀湾断面与旧楼转角

对比起点为 `33e9ec4`。在基准工作树只同步新版 `src/review/ArtReview.ts` 的取景表，保留旧场景。两边用相同的 `views` 顺序和上面的三档命令，避免鸟群、云影或曝光更新时刻不同。

```sh
views=8,skywalk,brink,arcade,8f,5,5f,spine,high,court,crest,rampart,overlap,gulfwide,downstreet,ridge,6,4,1,2
python scripts/city-study.py .review/previous .review/mass .review/grid .review/paint .review/ruins.html \
  '8=白汀湾' 'crest=草坡远眺' 'brink=倾斜楼群' 'skywalk=空中断廊' \
  '8f=旧楼转角' '5=倒悬街谷' 'arcade=高架余光' 'spine=沿街仰望'
```

- 从 08 观察左右断桥之间的亮部，从 `skywalk` 反查斜楼下面的空隙。海湾地标的四组截面各自连通。用 `cityRupture.test.ts` 检查定向包围盒的连接关系、垂挂方向和能透视远楼的断口。视觉验收时还要确认倾斜构件没有突兀地穿出墙面。
- 远处每 10.6 米的结构段内绘制五层窗格。转角两层外墙露出斜板、残框和垂线，保留原始攀爬墙体。上层旧楼和海湾远楼没有新增可进入的房间。
- 比较日间、黄昏和 GI+ 雨夜的 `8`、`8f` 和 `arcade`。高架下暖光随雨势减弱，浅色岩壁仍需保留轮廓。几何数量和绘制调用可以在软件渲染中核对，帧率需在目标显卡上单独测量。

### 天际线与台地草甸

在上一版 `1a6d239` 与目标版分别执行以下命令。保留相同的天气、时间、镜头顺序和分辨率。GI+ 雨夜可另选 `--time night --weather rain --gi`。

```sh
for weather in clear mist rain
do
  npm run review -- --views 8,crest,brink,skywalk,arcade,6,5,1 --weather "$weather" \
    --width 1440 --height 810 --out ".review/horizon-$weather"
done
```

- 08 白汀湾的远楼、旧城贴片和低处封边在同一视线方向上逐渐融入实际天空。检查中央高楼的天线、楼顶右侧云层以及草坡上方的楼缝。薄雾时最远的楼顶应消失，两侧断桥仍有轮廓。近景保留独立材质受光。所有层共用天空参数与云时钟，在色调映射前混合。
- 06 逐云台地和 08 白汀湾使用与沙盒相同的草簇、花朵和叶片遮罩。走过坡道时留心脚下的植被贴地、风向与步道宽度。转到 04 树庭事务所再返回，检查远草批次是否恢复，主沙盒的共享网格应始终保留原绘制范围。
- `horizonFog.test.ts` 检查天气过渡、远景可见距离与天空参数共享。`cloudMeadow.test.ts` 用 Rapier 复核斜坡上的草根与法线，同时检查模型复用和三角面预算。

### 09 空中水庭

`9` 看坐姿、检修台和水渠的相对位置，`9f` 查看风机、窗框与水帘。用 `5` 确认街面没有新增雾墙。体块与完成效果可用相同机位生成离线对照页。

```sh
views=9,9f,5
npm run review -- --city mass --views "$views" --out .review/court-mass
npm run review -- --city paint --views "$views" --out .review/court-paint --compare .review/court-mass --album "$views"
npm run review -- --views 9,9f --time night --weather rain --gi --out .review/court-night
```

还可用 `chute` 仰看水帘、`garden` 俯看植被和 `bank` 贴近水渠。实机登台后切换干员，检查手杖、裙摆与水晶离地间隙、按键起身和镜头复位。

### 遗迹六景与实走

标题页按 P 选择第二册。审图用 `r1` 至 `r6`，后缀 `f` 切至纯景。按顺序是白汀水堤、雾海花园、灯下暗河、白晶洞深处、断晶天际和雨过电车道。雨雾沿用当前天气，室内灯光与室外天色分开。第 2 景站在新断梁上，对比没有断梁的版本时用原楼顶的 `balconyEast`。第 5、6 景分别复查薄雾和阵雨。若要查看开场实机机位，把 `vergeStart,rill,breach,seed,corner,counter` 放在序列末尾，这些点会让跟随镜头就位。审图模式会等外勤向导和附近的漫游干员完成加载。正常游玩仍异步加载。

```sh
npm run review -- --views r1,r1f,balconyEast,r2f,r3,r3f,r4,r4f,r5,r5f,r6,r6f --out .review/ruins
npm run review -- --views r5,r5f,r6,r6f --weather rain --out .review/tram
npm run review -- --views r1,r2,r3,r4,r5,r6 --width 390 --height 844 --out .review/tall
```

以下脚本在新浏览器档案中断网打开指定的离线 HTML。每条命令的第二个参数是 `.review` 下的新目录名。查看 PNG 和 `report.json`，尤其要看冰道和蒸汽实际出现的时机，以及下井转身时的栏杆遮挡。按键时长适配默认键位、灵敏度和 1280×720 窗口，机器负载会影响落点。脚本只通过游戏输入移动，地图读数取自 J 面板。

```sh
python scripts/field-play.py dist/WildArk.html check-book scenery
python scripts/field-play.py dist/WildArk.html check-beam overlook
python scripts/field-play.py dist/WildArk.html check-dam spillway
python scripts/field-play.py dist/WildArk.html check-mine shaft
```

`scenery` 切换新旧图册、天气、净屏与窄窗，回到标题再实走。其余三条分别检查上楼双向观景与返回、滩地凝霜与熔燃滑翔、检修院下矿和步行出井。对照暖窗可另跑 `carry`、`cargo` 和 `resume`，沿用同一脚本的独立档案。
