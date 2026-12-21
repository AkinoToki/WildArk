# 管理员 · Field Guide

Source/WildArk-Admin.blend 为 Blender 4.3 可编辑绑定，贴图已打包。Web/WildArk-Admin-Web.glb 面向 +Z，Y 向上，脚底原点，高 1 单位，游戏缩放 1.65。50,470 三角形，87 关节，内嵌 WebP，KHR_materials_unlit 和 EXT_meshopt_compression。Three.js 使用 GLTFLoader 配合 MeshoptDecoder，遍历 WA_Admin 子网格获取共享骨架。

根据提供的 FBX、贴图与四视图适配。保留 Astra 的 Mixamo 主骨层级，重定位四肢，去掉晶翼，增加 WA_Pin_R 发卡、Pauldron 肩甲、Tape 双黄带及 Belt 前束带。L/R 为人物自身左右。头发采用无旧发饰侧的镜像发片。动作由游戏 OperatorMotion 程序驱动，未内置 Astra 技能动画。

## 四视图修整 R2

已同步调整可编辑源与 Web 版的十字发夹。整理发束反光、肩灯和黄带。三角面和 87 关节保持不变。详见 [R2 修整记录与复现方法](../../../../docs/CHARACTER_R2.md)。
