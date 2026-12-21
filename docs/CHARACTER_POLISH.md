# 角色结构与贴图完善 · 2026-12-21

当前版本请看 [R2 四视图修整与验收](CHARACTER_R2.md)。以下为 R1 历史记录。

基准：main `471b4d4dab79b6103f9dd0a34d8f235e62c65f5b`。
借鉴 [AhuangPhotography 人物工作流的整理](https://feishu.doubao.com/docx/A1ChdtOoAoX3aLxDmskc23ChnDh) 的分阶段收口与固定参照，不复制其角色或写实造型。WildArk 保持二次元/Q 版和原有手绘色板。

## 审查与此次实际改动

| 角色 | 观察 | 此轮处理 |
| --- | --- | --- |
| Rabbit | 耳内碎色斑较显眼；某些衣发 UV 接缝法线有细小不连续 | 耳内按实体蒙皮归属选择 UV 三角形，在岛内清理碎色；从现有暖色中采集纵向颜色过渡，保留深色线及浅色根部。两版局部法线统一。 |
| Astra | 后发/侧发有细微短线及碎色、需要保持白发的藏色和发束分界 | 在高权重发束的 UV 岛内部进行轻微色块整理。没有改变脸/五官、星饰或晶翼；法线检查没有足够符合安全条件的接缝，因此不改。 |
| Admin | 黑发与灰衣纹理有混浊感，当前 1K atlas、4 材质、压缩网格 | 仅做固定四视图审查；不在没有源立绘的情况下整体锐化或重绘。 |
| Guard / Slug | 独立 PBR、Meshopt/WebP 管线 | 保持当前版本；没有把人物的 Unlit 工作流套到敌人物料。 |

本轮是保守局部修复，不是整身重新建模/重拓扑。没有修改位置、索引、UV、JOINTS、WEIGHTS、节点、皮肤、动画和材质合同。源 Blender 和 FBX 继续引用同名 4K PNG。法线修正只属于导出资产，并没有修改编辑源网格拓扑。原 QA 中的全身四边面门槛不通过的条目仍有效；旧全身拓扑/动作文件及历史视频是先前版本的几何/动作记录。

## 可复现流程

在未修改的基准资产副本下执行：

```sh
node scripts/character-polish.mjs rabbit src/assets/characters/wildark-rabbit preview ../polish-work
node scripts/character-polish.mjs astra src/assets/characters/wildark-astra preview ../polish-work
```

工具使用真实 UV 三角覆盖和骨骼权重来生成遮罩，对区域做收缩，避免邻近图岛颜色漏入；仅对遮罩区域混色，脸、图案、未选区逐像素保留。脚本会在 preview 下写出候选 GLB、PNG、遮罩和统计；检查后可用 apply 写到工作副本（不可对已经处理的资产重复 apply）。建议由原始 4K 贴图重新制作 UV 小样，再检查 2K 图和 WebP mipmap。执行 `npm run textures` 更新实际打包使用的 atlas。

- [Rabbit 固定四视图对照](../src/assets/characters/wildark-rabbit/QA/Polish-Comparison.jpg)（上原版、下新版本）
- [Rabbit 耳部局部对照](../src/assets/characters/wildark-rabbit/QA/Polish-Ear-Detail.jpg)（左原版、右新版本）
- [Astra 固定四视图对照](../src/assets/characters/wildark-astra/QA/Polish-Comparison.jpg)（上原版、下新版本）
- [Astra 后发局部对照](../src/assets/characters/wildark-astra/QA/Polish-Hair-Detail.jpg)（左原版、右新版本）

源模型没有重新布线/改比例/加写实材质。进一步改善手绘乱线、脸部、发束剪影及衣装色块，需要原立绘或正侧背设计稿对位修复；若用户确认以当前资产为准，可按部件推进。

## 改动范围与验证

| 版本 | 修改的 atlas texel | 遮罩之外变化 | 法线记录 |
| --- | ---: | ---: | ---: |
| Rabbit Web 2K | 96,432 (2.299%) | 0 | 27 |
| Rabbit Game 4K | 403,431 (2.405%) | 0 | 51 |
| Astra Web 2K | 63,187 (1.506%) | 0 | 0 |
| Astra Game 4K | 261,426 (1.558%) | 0 | 0 |

二进制流级校验：Rabbit 两版除了颜色 PNG 和 NORMAL bufferView，其余 308 个 bufferView 逐字节不变；Astra 两版除颜色 PNG 外，其余 1,691 个 bufferView 逐字节不变。动画/骨骼/网格/UV 数据结构与源 JSON 契约一致。Rabbit 的修正法线最大旋转 8.301° / 10.510°。两版贴图尺寸保持不变。Blender 4.3.2 重新打开两套 Source 工程，确认共享贴图相对路径可访问且尺寸 4096×4096；重新导入两份 Web GLB 进行固定机位 A/B。此次未重新执行全部历史帧间穿插几何审查，也未把新纹理放到实机关卡中逐时段人工验收。

- 基线：198 个测试文件 / 1052 项测试通过。修改后：198 个文件 / 1054 项通过（新增两项双精度嵌入 PNG 一致性测试；WebP 解析接受合法 VP8 与 VP8X 两种封装，仍验证分辨率和内容）。
- `npm run build:offline` 通过，生成单文件试玩版。生产打包的 Rabbit 与 Astra GLB 分别约 1.396 MB 和 1.985 MB，均小于 2 MB；Vite 仍有既有大 chunk 提示。
