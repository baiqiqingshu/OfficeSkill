# UCD 工作室半导体行业样式实施方案

## 实施前方案

以技能源码和示例配置为准。保留离线单文件、现有画板 ID、显式主题选择和 2K 紧凑布局。

- 管理、配置、审批和网站采用蓝白灰 `ocean`；监控、趋势和仪表盘采用紫白灰 `plum`。优先级为画板指定、工作区指定、模板默认。自由画布做监控时显式选择 `plum`。
- 从晶圆批次、机台、工艺配方、良率和异常处置出发，调整模板与可复用组件。移除指定示例姓名，重新生成 HTML、SVG 和预览图。
- 实施前技能目录递归计数为 44 个文件。上限为 100，按整个技能目录计数，发布时超限报错，不自动清理用户文件。
- 由独立代理抽查浏览器画面、操作、文件数量和姓名清理情况，不新增测试文件。完成后同步本文、提交、推送并核实统一发布包。

## 交付结果

| 主题 | 适用界面 | 离线示例 |
| --- | --- | --- |
| `ocean` 蓝白灰 `#1557BF` | 台账、配置、审批、网站 | [设备与物料采购](../.agents/skills/ucd-studio/demo/index.html) · [涂胶配方](../.agents/skills/ucd-studio/demo/form.html) · [工艺变更](../.agents/skills/ucd-studio/demo/detail.html) · [机台树](../.agents/skills/ucd-studio/demo/factory-tree.html) |
| `plum` 紫白灰 `#6941C6` | 当班生产、良率、厂务监控 | [生产监控纯演示](../.agents/skills/ucd-studio/demo/operations-demo.html) · [编辑版](../.agents/skills/ucd-studio/demo/operations.html) · [晶圆测试良率](../.agents/skills/ucd-studio/demo/dashboard.html) |
| 逐板切换 | 监控页用紫色，其余页面用蓝色 | [厂务监控与机台服务门户](../.agents/skills/ucd-studio/demo/engineering.html)：预览 → 查看机台 → 机台配置 → 下发配置 |

默认主题由模板类型决定，不从标题猜测。`dashboard` 用于普通网站时显式写 `"style":"ocean"`；自由画布用作监控时写 `"style":"plum"`。其余主题仍可显式指定。主色标识选中项、焦点和趋势，异常与告警保留独立状态文字和语义色。表格对齐带 `nm`、`μm`、`ppm`、`%` 等单位的数值列。

保留原有组件键，新增 `spc-monitor`，可用 `components --key spc-monitor` 精确检索。万行机台树生成器沿用 `scripts/factory_tree.py --out <新文件.json>`，示例输出放在技能目录之外。

## 核验与维护

- 编辑 HTML、纯演示 HTML 和 SVG 三种输出分别核对单页、多画板、全局主题与画板覆盖，共 24 项一致。
- 重建 8 个工作区、1 个纯演示 HTML 和采购工作台 SVG、PNG。指定示例姓名在技能目录内检索无匹配。
- 目录仍为 44 个文件。统一发布配置只对 `ucd-studio` 设置 `maxFiles: 100`，打包时按 Git 提交中该目录的文件数检查。超限时中止发布，不删除文件；本地未跟踪文件不会进入发布统计。
