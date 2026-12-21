# 巡逻活性源石虫

项目提供的 `20261218173623_46d952fc.fbx` 内嵌四张 2048 × 2048 贴图，原模型为静态网格。原件的 SHA-256 为 `f61c6751eeeb8315b0d7c3978f3486d3d5d07fca3faabd2a65b67ba8d775045c`。制作时请保留 FBX 原件，仓库只存放可直接加载的网页版本。

## Web 模型

`Web/WildArk-Slug-Web.glb` 包含一个名为 Crawler 的网格，8,722 个三角面，使用 Meshopt 和内嵌 WebP。保留原 UV 和切线空间法线。底色和法线各 1024 × 1024，粗糙度与金属度分别放在同一张 512 × 512 线性纹理的 G、B 通道。

模型以米为单位，朝向 +Z，Y 轴向上，腹足位于 y = 0。静止时高约 0.945 m、长约 1.13 m，横向尖刺计入视觉宽度。碰撞体、扑击范围和预警由原有战斗逻辑控制。

- WaveSin、WaveCos 是相差四分之一周期的腹足形变，由行进距离驱动。
- Fold 让甲壳后缩并压低重心。扑击的起落和俯仰由 SlugRig 控制。
- 三只巡逻单位共用几何和贴图，各自持有形变权重和材质。加载失败时沿用原有程序化模型。训练靶仍使用 RangeMarkers。

## 从 FBX 重新导出

在仓库根目录安装项目依赖，确保可以运行 Blender 4.3 和 ImageMagick 7。以下命令会重建网页模型，日常构建无需安装这两款制作工具。

```sh
node scripts/slug-asset.mjs /path/to/20261218173623_46d952fc.fbx
npm test -- tests/slugRig.test.mjs tests/enemyModels.test.ts tests/fieldEnemies.test.ts
```

## 四视图修整 R2

重新整理甲片明暗和琥珀色裂纹。保留三路形变及原始数据贴图。上文的 FBX 转换流程只重建初始版。详见 [R2 修整记录与复现方法](../../../../docs/CHARACTER_R2.md)。
