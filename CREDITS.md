# WildArk 高原表面材质

## 当前来源

`src/assets/textures/pbr/` 下的四套贴图均由本项目的 `scripts/pack-pbr-orm.mjs` 以周期性数学场生成。没有使用第三方照片、素材网站贴图或额外网络服务。

| 目录 | 绘制内容 |
| --- | --- |
| `concrete_weathered` | 混凝土表面的雨痕、微孔与浅色干刷 |
| `stone_steps` | 踏面磨光、浅色擦痕与不规则石片缺口 |
| `originium_cliff` | 冷灰岩层的倾斜节理与矿物亮边 |
| `rusted_steel` | 磨损拉丝与低金属度的局部锈蚀 |

## 离线重建

项目已提交生成的 WebP。仅重新制作贴图时需要 Node.js 和 ImageMagick 7 的 `magick` 命令。

```sh
node scripts/pack-pbr-orm.mjs
node scripts/pack-pbr-orm.mjs stone_steps
```

第一行重新生成全部材质，第二行只重建石阶。每套包含三张 512 × 512 贴图。基色使用 sRGB。切线空间法线为 OpenGL +Y，ORM 依次将环境遮蔽、干燥粗糙度和金属度写入 R、G、B。法线与 ORM 按线性数据读取。

## 替换为本地 CC0 素材

将同一套可平铺贴图整理到一个目录，文件名为 `albedo.png`、`normal.png`、`ao.png`、`roughness.png` 和 `metalness.png`。法线使用 OpenGL +Y，后三张取红通道。建议使用正方形、无透明度、已经对齐的输入。以下命令将替换指定目录下已生成的三张 WebP。

```sh
node scripts/pack-pbr-orm.mjs concrete_weathered ./local/concrete
```

合入替换图前，请在上表登记素材原始链接、作者和许可，并检查压缩后贴图的接缝和法线方向。再次运行无参数命令会恢复程序生成的四套材质。

## 术式与奇点遮罩

`src/assets/vfx/` 中的四张灰度遮罩均由本项目的数学函数生成，无外部素材。运行 `node scripts/bake-vfx-textures.mjs` 可用 Node.js 和 ImageMagick 7 离线重建。游戏直接读取已提交的 WebP，按线性数据采样红通道。

| 文件 | 尺寸 | 内容 |
| --- | --- | --- |
| `vfx_noise_fbm.webp` | 512 × 512 | 六层周期梯度噪声叠加的流纹，支持双向平铺 |
| `vfx_noise_voronoi.webp` | 512 × 512 | 周期性 Voronoi 细胞的亮色裂隙与窄光晕 |
| `vfx_particle_soft.webp` | 256 × 256 | 从中心向四周柔和衰减的圆形粒子 |
| `vfx_spark_streak.webp` | 256 × 256 | 竖向纺锤状火星，两端渐隐 |

## 东线建筑与船坞

- 白汀湾的空间分布参考项目提供的 `城市节点.blend`。使用 Blender 读取三组几何节点求值后的实例位置和比例，筛选并转换成游戏坐标。项目保留转换脚本和地块数据，原始工程单独保管。
- 住宅立面的分层方法参考 Kev Binge 的 [Almost Infinite Facades](https://www.youtube.com/watch?v=otoDfPJECh4&t=8s)。窗扇、空调、雨棚和晾晒物在本项目中重新绘制与建模，没有使用视频中的贴图或模型。
- 归港号船桥和倒悬高架残段由 `scripts/blender/ferry.py` 与 `scripts/blender/viaduct.py` 生成。游戏资源均为本地文件。
