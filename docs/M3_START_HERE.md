# WildArk M3 · 持续优化接手入口

当前可玩基线在 [dev/v2-m3](https://github.com/AkinoToki/WildArk/tree/dev/v2-m3)，游戏代码提交为 `e61829fd6976a3f4bc318fe1b77604a5923c1648`，包含从 R47 到 M3 的累计开发内容。本分支同时收录 [完整开工提示词](WildArk-M3-Continuous-Prompt.md) 和 [M3 试玩与验收说明](ACCEPTANCE_M3.md)。

## 新会话从这里开始

请以持续模式接手 WildArk。先检查工作树和分支，保护本地修改。从远端 dev/v2-m3 取得完整开发基线，确认包含 e61829f。阅读同目录的 WildArk-M3-Continuous-Prompt.md 全文及 ACCEPTANCE_M3.md，按完整提示词执行。指令中提到的未推送状态描述的是 e61829f 刚完成时的情况。现在优先使用 Git 分支，已有此分支时无需开发包或补丁。

首次接手可从仓库根目录运行以下命令。若本地或远端已有 dev/v2-m3-polish，先核对其提交历史并续接最新进度，跳过新建分支的步骤。若当前工作树有改动，改用独立工作树。

```bash
git status --short --branch
git fetch origin refs/heads/dev/v2-m3:refs/remotes/origin/dev/v2-m3
git merge-base --is-ancestor e61829fd6976a3f4bc318fe1b77604a5923c1648 origin/dev/v2-m3
git switch --no-track -c dev/v2-m3-polish origin/dev/v2-m3
git fetch origin docs/v2-openworld-plan
```

若浅克隆缺少祖先，先补齐分支历史。核对最新 02、06 号规划与 11 号参考图。先用真实输入和固定机位复测当前版本，再直接开发第一轮。沿田埂走到谷仓、风力磨坊和河湾高架，将收麦、加工、居民交付和回访连起来。同时重做这条路线的建筑尺度与场景层次。《明日方舟》和《明日方舟：终末地》主导建筑设计与整体美术。《尼尔》仅供参考废墟规模、自然侵蚀和光影氛围。保留 SD 角色，消除环境的卡通玩具感。

持续执行开发、契约测试、实机试玩、同机位对比和修正，记录可恢复的进度。阶段完成后自动推进。保持 Three.js WebGL、单文件离线、本机存档兼容以及 Zone 06 独立模型注册口。每个交付版本运行 `npm test`、`npm run build` 和 `npm run build:offline`，并在禁网浏览器中打开 `dist/WildArk.html` 验收。后续优化默认只在本地独立分支提交，未经新授权不推送、不合并主干、不部署。
