# R37–R40 试玩与验收

2026-12-25。正式世界沿用原存档。临时抢修场景不会给正式世界写入探险进度。想从零开始时，请先在 07 检修台导出原存档，或换一个浏览器配置。

## 一条从湖边到南坡的路线

1. 按 J 追踪「冰岸回电」。去寒湖北岸找转接箱，走近按 F。可以正面处理巡逻虫和盾卫，也可以结冰贴岸或绕北坡。先合闸时会提示井下尚未复位。
2. 沿 07 北坡进入白晶洞，向东下到 04 井。按 5 查看联锁，完成 A、C、E 任意两站后到 H 复位，乘 D 货梯返回。井图内 F 可切换追踪，O 踏勘和 J 共用目标。也可先复位井下再合北岸。双端通电后北岸航灯亮起。已有井下供电的旧档可直接走北岸。
3. 按 J 选「熔燃信标 · 借一阵南风」，去南坡。用熔燃点着橙环内的草，用凝霜冻结蓝环内的草，先后不限。草烧光可用生息复绿。完成冰岸回电并招募管理员后，也可点着橙环，按 U 切换管理员，在塔下接入井下冷却回路。
4. 到塔心按 F 启动。站进上升气流，起跳后按空格滑翔。重新载入检查已亮的信标、航灯和风场。南风塔是第四座可选信标，原三座的强化条件不变，采矿与首领战没有新增前置。
5. 地表按 O 进入家事簿，预演炉边小屋，打开「图纸分享」。逐层看平面图，试左右镜像、雾松或晚麦。可复制、下载 JSON，也能导入分享的图纸。导入后检查选址、材料与通路，确认建造才扣料。建成的住宅可导出到新预演，原宅不会被覆盖。

图纸格式为 wildark.home.1，只分享单栋工坊住宅设计。整院、自由拼装组合、角色、库存和运转中的设备状态不随图纸复制。无剪贴板权限时用本地文件。遇到无法保留门窗、挂件或通路的镜像会保留原稿。

## 回归记录

- npm test 通过 331 个文件、1737 项。覆盖两端顺序、追踪恢复、地形与交互、管理员替代路径、存档校验、图纸边界和材料。npm run build 通过，发布清单含 53 个文件。npm run build:offline 通过。入口压缩前约 1485 kB，Vite 仍提示大块。
- Chromium 新档实走北岸绕行按 F，另起新档在井图追踪、踏勘取消、J 重选。南风塔实放两种四相，F 启动，角色高度从约 3.14 米升到 13.17 米并进入滑翔。三条脚本使用 review 时钟与浏览器输入，未写入任务状态。井下与北岸完整顺序、管理员替代解法由自动化逻辑测试覆盖。
- 单文件在禁网浏览器中实测图纸下载、拒绝坏文件、读回、镜像、撤销重做、扣料建造和建成后分享。启动故障回归覆盖脚本、图形与物理异常。
- R38 用开局高地、湖岸、07 院落、旧城、04 联锁板五个机位检查晴昼通电与雨夜断电，在 720p 和 1080p 共留 20 张对照。软件渲染用于检查画面和交互，尚需真实集显、独显与首次试玩者复测。
- 15200 株植被、24 轮地板改建的本地 CPU 微基准中位数由 68.68 ms 降至 6.94 ms，前后结果摘要一致。30 轮院落重建前后均为 112 节点、52 刚体、52 碰撞体。微基准不能推算整机帧率。

## 复现

在独立工作目录使用 Node 22、Python 3.12 和 Playwright Chromium。两个构建共用 dist，先保留 Web 版。浏览器截图建议安装中文字体。

~~~sh
npm ci
npm test -- --testTimeout=30000
npm run build
node scripts/release-check.mjs dist
mv dist web-build
npm run build:offline
python -m pip install playwright==1.56.0
python -m playwright install --with-deps chromium
python -B scripts/startup-smoke.py web-build
for route in shore pin tower
do
  python -B scripts/expedition-play.py "$route" --out .review/expedition
done
python -B scripts/blueprint-play.py dist/WildArk.html
python -B scripts/art-review.py --tour off --time night --weather rain --software --width 1280 --height 720 --out .review/rain720
~~~

线上以 Pages 工作流的最终比对结果为准。它使用部署前保留的清单，逐项比较站点根页面、分包、模型和贴图。若本地码与线上不同，先比对 release-manifest.json 的 commit，再检查缓存。
