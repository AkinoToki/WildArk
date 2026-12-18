# WildArk 离线单文件测试包（S1 首泵复苏 + 地下巨晶矿洞 + S2 自动化洗矿产线）

本分支仅用于通过 Git 传输可离线直接打开的打包成品，源码位于 `feature/recovery-s1` 分支（`main` 未改动）。

## 下载方式（二选一）

- **直接下载离线 HTML（10.52 MB）**：[WildArk-S1.html](https://github.com/AkinoToki/WildArk/raw/preview/recovery-s1-html/WildArk-S1.html)
- **下载 ZIP 压缩包（更小更快）**：[WildArk-S1.zip](https://github.com/AkinoToki/WildArk/raw/preview/recovery-s1-html/WildArk-S1.zip)

下载后双击 `WildArk-S1.html` 用浏览器直接打开即可运行（无需联网、无需本地服务器）。

## 本版更新（基于 `feature/recovery-s1@9a4e6d0`）

1. **修复检修台弹窗按钮需要双击的问题**：弹窗改为稳定 DOM 原地刷新并同步释放鼠标指针锁，所有 S1 + S2 按钮单击即时响应。
2. **地下暗河拱顶隧道 + 深层巨晶矿洞**：从 07 号站矿井入口沿 22 m 工业钢制斜坡步道直接步行下探 `y = -7.2 m` 地下巨晶矿洞（含青绿发光地下水道、暖色工矿灯牌与 27 根斜插半透明冰青巨晶柱），支持真实地下三路线破矿并步行返回地表。
3. **S2 自动化洗矿产线（12×12 工业地块）**：完成 S1 首泵 10.0 L 通水后解锁，支持一键部署借出洗矿产线、尾料满仓堵塞与压砖机疏通、24 kW / 14 kW 欠电优先级减载演练、矿带切换、成品领取及产线蓝图 JSON 导出。
