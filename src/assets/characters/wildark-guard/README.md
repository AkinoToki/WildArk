# 重装游击盾卫

项目方提供盾卫和盾牌的 FBX 以及两张 sRGB WebP。正常构建只使用本地的 `Web/WildArk-Guard-Web.glb`。进入场景或观景时载入一次，加载或校验失败时保留程序化敌人和原有战锤。

| 网格 | 三角面 | 贴图 | 坐标 |
| --- | ---: | --- | --- |
| Warden | 48,097 | 1024 × 1024 | 身高 2 m，脚底 y = 0 |
| Shield | 3,832 | 512 × 512 | 高 1.43 m，原点在背面上握把 |

坐标以米为单位，+Y 向上，+Z 向前。网页模型保留 28 个蒙皮关节，每个顶点保留权重最高的四个影响并归一化。原动作轨道只有两帧相同姿势，导出时略去。模型查看器中显示绑定姿势，运行时由 `GuardRig` 按战斗进度解算双臂、步态和重心，左手持盾，右手沿用项目战锤。伤害、碰撞和防御角度仍由原战斗系统计算。

## 重建网页模型

将以下四个原件放在同一目录，保留文件名。贴图按字节嵌入，无需依赖 FBX 里的外部绝对路径。

- 盾卫角色.fbx
- be52d50a_a165_4a03_b5d5_38d7fa2efc4a_base_color.webp
- 盾牌.fbx
- tripo_image_6f1bcc54-3fa6-40c1-b73d-3acbd418e1bf_0_0.webp

安装项目依赖后，在仓库根目录运行以下命令。制作脚本使用项目自带的 Three.js 和 Meshopt，在 Node.js 24 下验证。

```sh
node scripts/guard-asset.mjs /path/to/guard-sources
npm test -- tests/guardRig.test.mjs tests/enemyModels.test.ts tests/fieldEnemies.test.ts
```

在“自由沙盒”中前往 Z-05 演练区（x = −24，z = 34），在召唤 Astra 前接近盾卫。可检查正面举盾、蓄力预警、砸地后露出正面以及冻结着色。

## 四视图修整 R2

修复肩甲、背包和腰挂随错误关节拉伸，更新红目镜和装甲槽线。上文的 FBX 转换流程只重建初始版。详见 [R2 修整记录与复现方法](../../../../docs/CHARACTER_R2.md)。
