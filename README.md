# OfficeSkill

OfficeSkill 是一个集中维护的 **AI Agent 技能库**。你可以让 Agent 把代码变更整理成验收用例、把项目数据做成看板，或把技术方案输出为可编辑的 PPT 和架构图。

每个 Skill 都有自己的说明、脚本和配套资源，统一放在 [`.agents/skills/`](.agents/skills/)。可以只安装一个，也可以使用 [GitHub Releases 统一包](https://github.com/baiqiqingshu/OfficeSkill/releases/latest)。不需要先构建整个仓库。

## 安装与试用

1. **选技能**：从下表打开 `SKILL.md`，检查平台、依赖和调用方式。部分桌面工具需要 Windows x64。
2. **安装**：下载 Release 中的 `office-skills-vX.Y.Z.zip`，核对同版本 `SHA256SUMS.txt` 后解压到项目根目录。只装一个时，从解压目录或本仓库复制完整的 `<名称>/`，最终路径应为 `.agents/skills/<名称>/SKILL.md`。更新时保留自己的配置和数据。
3. **使用**：让 Agent 重新加载项目技能。若客户端只扫描 `.claude/skills/` 等目录，可将所需技能目录链接到该位置，不必在 Git 中维护副本。

例如，安装 `case-map` 后，在有代码改动的项目里告诉 Agent：

> 用 case-map 检查暂存区的改动，按业务功能列出正常流程和异常分支，生成一份 Markdown 验收用例树。

## 按任务选技能

仓库收录 **18 个技能**。下表中的 14 个技能随统一包发布；另外 4 个可从仓库单独安装。

| 场景 | Skill | 可以交给它的任务 |
| --- | --- | --- |
| 文档 | [docx](.agents/skills/docx/SKILL.md) | 读取、生成和修改 Word、Excel、PowerPoint 文件 |
| 演示 | [pptx-builder](.agents/skills/pptx-builder/SKILL.md) | 离线制作并检查可编辑的 PowerPoint 演示文稿 |
| 绘图 | [uml-studio](.agents/skills/uml-studio/SKILL.md) | 从结构化数据生成 UML、架构图、鱼骨图和里程碑图，导出 HTML 或图片 |
| 图标 | [icon-library](.agents/skills/icon-library/SKILL.md) | 双击 `启动图标库.cmd` 浏览离线图库，按场景和画法筛选 56 枚原创应用图标、对比线性与扁平方案、管理品牌资产并导出 Windows / Wails 图标包 |
| 海报 | [tech-poster](.agents/skills/tech-poster/SKILL.md) | 把技术分享排成离线长图，导出 PNG 和分段卡片 |
| 原型 | [ucd-studio](.agents/skills/ucd-studio/SKILL.md) | 设计半导体工厂交互原型，走查岗位任务，审查可用性及交互断点 |
| 看板 | [project-board](.agents/skills/project-board/SKILL.md) | 用 Excel 或数据库数据创建项目看板和工业大屏 |
| 代码 | [code-intelligence](.agents/skills/code-intelligence/SKILL.md) | 在本地建立代码索引，追踪调用链和变更影响 |
| 验收 | [case-map](.agents/skills/case-map/SKILL.md) | 根据代码差异生成可编辑的功能用例脑图 |
| 测试 | [webapp-testing](.agents/skills/webapp-testing/SKILL.md) | 编写 Spring Boot、Vue 测试，验证接口和数据库结果 |
| 运维 | [ssh-configuration](.agents/skills/ssh-configuration/SKILL.md) | 配置 SSH 客户端、服务端、密钥和隧道 |
| 学习 | [ai-study](.agents/skills/ai-study/SKILL.md) | 按专题整理本地知识库、笔记和学习总结 |
| 协作 | [task-handoff](.agents/skills/task-handoff/SKILL.md) | 手动调用 `/task-handoff`，生成本地交接文档 |
| 协作 | [task-resume](.agents/skills/task-resume/SKILL.md) | 在新会话中用 `/task-resume` 读取交接文档，核对现场后继续任务 |

### 仅从仓库安装

| Skill | 适用场景 |
| --- | --- |
| [dashi-ppt](.agents/skills/dashi-ppt/SKILL.md) | 套用视觉主题，制作可在浏览器中编辑的 HTML 演示 |
| [diagram-design](.agents/skills/diagram-design/SKILL.md) | 绘制流程图、架构图和数据可视化图表 |
| [impeccable](.agents/skills/impeccable/SKILL.md) | 评审和改进前端界面的布局、文案、动效与可用性 |
| [ui-ux-pro-max](.agents/skills/ui-ux-pro-max/SKILL.md) | 检索配色、字体、风格和交互设计参考 |

## 开发与发布

| 目录 | 维护内容 |
| --- | --- |
| [`.agents/skills/`](.agents/skills/) | 唯一的技能目录。使用说明放在各自的 `SKILL.md`，示例、运行程序和依赖随技能维护 |
| [`ai-study-src/`](ai-study-src/)、[`case-map-src/`](case-map-src/)、[`project-board-src/`](project-board-src/) | 三个独立程序的源码。构建入口分别为 `build.mjs`、`build.mjs`、`scripts/build.mjs`；AI 伴学更新遵循 [AGENTS.md](AGENTS.md) |
| [`.agents/skills/uml-studio/`](.agents/skills/uml-studio/) | 绘图组件源码与[离线演示](.agents/skills/uml-studio/demo-dist/index.html)。根目录 `npm run dev`、`npm run build` 和 `npm test` 仅针对该组件 |
| [`release/`](release/) 和 [`scripts/release/`](scripts/release/) | 统一包清单和打包工具。`scripts/` 下的 Windows 辅助工具不随包分发 |

新增技能时，在 `.agents/skills/<名称>/` 下创建 `SKILL.md`，同步更新首页。临时方案、截图、测试输出放到 `temp/`，不要放入技能目录。

需要随包分发时，同步更新[统一包清单](release/office-skills-bundle.json)和[发布工作流](.github/workflows/release-office-skills.yml)的路径过滤器。推送到 `master` 并命中过滤器时自动发布完整快照，也可手动指定版本。

在仓库根目录运行 `node scripts/release/build-office-skills-bundle.mjs --version 1.0.0` 可本地试打包。脚本读取 **HEAD 已提交的技能文件**，将 ZIP、文件清单和 SHA256 校验文件写入 `temp/release/`。

## 许可

- 各技能、第三方资源和随附程序的许可范围可能不同。再分发前请核对对应的 `LICENSE`、`THIRD_PARTY_NOTICES.txt` 和上游授权。
