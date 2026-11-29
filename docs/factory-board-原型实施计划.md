# Factory Board 原型实施计划（执行稿）

> 依据 `docs/factory-board-工业看板skill实施方案.md` 实施。本文记录原型期范围裁剪、命名决议与分工。
> 日期：2026-11-29。

## 1. 范围：原型（M0–M2 + CLI/Skill 可用闭环）优先

按仓库约定"快速出原型、后续迭代"，本轮目标：**agent 能按 SKILL.md 从需求到交付可双击运行的单文件 exe**，浏览端/管理端/Excel/agent 接口主链路可用。完整里程碑 M3–M9 中的重项列入下一轮。

### 本轮实现

- CLI：`new / validate / preview / pack / unpack / inspect / widgets / serve / version / excel-template`（全部，excel-template 做基础版）。
- 载荷：尾部 ZIP + magic/CRC 自检；`pack` 复制自身、修补 PE 子系统为 GUI、回读校验 sha256。
- 数据：`board.db`（modernc sqlite，WAL）、`<exe名>.data\` 数据目录、`lock.json` 单实例、端口 18080+20 回退、首次运行建库导种子。
- schema：列类型/规则统一校验器（管理端/Excel/agent 共用）。
- 查询 DSL：dimension bucket（hour/shift/day/week/month/quarter/year）、agg（sum/avg/count/count_distinct/min/max）、expr 白名单 Pratt 解析器、filters 全 op、变量 `$today`/`$today-Nd`/`$filter.*`、post（percentOfTotal/cumulative/rank/mom/yoy/pareto/topN/spc-xbar-r）、明细模式、上限与超时。
- HTTP：viewer / admin / agent 三组 API（按方案 7.3/7.4 全量路由；管理能力取基础可用版）、`X-FB-Request` 写保护、CSP、本机判定（含 Host 校验）、LAN 开关 + 访问令牌。
- Excel：模板生成（含隐藏 `_lists`/`_meta`/`_rid`、数据验证、批注）、导出、导入校验流水线（8.3 容错规则）、错误标注下载、commit 两段式。
- agent 接口：guide（md/json，PowerShell+curl 示例）、datasets、schema、stats、rows 写（dryRun + confirmToken 强制）。
- 前端：Vite + Vue3 完整版 + ECharts（全量包）+ vue-router；浏览页 `/` `/p/:id`、`/play` 轮播（缩放/键盘/进度条）、`/admin` 管理端（数据编辑、数据集/列管理、页面控件编辑基础版、Excel 向导、Agent 协作、审计快照、设置）；P1 控件全部 + panel/text/header-info/filter-bar；钢灰/石墨双主题 token；自定义控件协议（/custom 加载 + FB 注入）。
- 模板 4 套（production/quality/equipment/blank）+ 1 个完整示例工程（脱敏种子数据 + 1 个自定义控件）。
- `source/scripts/build.mjs` 一键构建；`go mod vendor` 提交；bin 产物 + VERSION + SHA256SUMS。
- SKILL.md + references/ 全套中文文档。

### 本轮裁剪（下一轮迭代）

- 系统托盘（`fyne.io/systray`）与 Edge kiosk 启动：本轮用"打开浏览器"菜单文案替代，托盘代码留 stub。
- P2 控件：histogram/scatter/status-timeline/pivot/andon-grid/image（spc/heatmap 后端 post 保留）。
- Excel 本地编辑会话（8.4）：接口留路由占位，管理端隐藏按钮。
- spec 升级差异确认 UI：检测到更高 specVersion 时管理端提示条 + 一键应用（不做逐字段勾选）。
- go-winres 图标/版本资源：下一轮接入；`build.mjs` 预留步骤位。
- 验收 A1–A14：原型自验 fb validate/pack/serve/浏览/导入/agent 闭环，其余列入验收清单待测。

## 2. 命名决议（asina_）

- 预编译二进制：`bin/asina_fb.exe`（进程名 `asina_fb.exe`）。
- `pack` 输出默认名：`asina_<boardId>.exe`；用户 `-o` 可覆盖但仍建议 asina_ 前缀。
- 单实例/服务标识：`asina-factory-board`（lock.json、`/api/health` 中 `service:"asina-factory-board"`）。
- 数据目录回退：`%LOCALAPPDATA%\AsinaFactoryBoard\<boardId>\`；托盘/日志同。
- 载荷 magic 保持 `FBPAYLD1`（内部格式，与进程名无关）。

## 3. 模型路由说明

任务要求"强制路由到 claude opus5.5"：当前执行体为 Devin CLI，子代理无法指定外部模型。本轮由 Devin 子代理并行实施，记录为偏离项。

## 4. 分工

| 子代理 | 范围 | 输出 |
|---|---|---|
| A 后端 | `source/runtime/**`（Go module，含 webdist embed 占位）、`source/scripts/build.mjs` | 可 `go build` 的 fb CLI |
| B 前端 | `source/web/**`（Vite+Vue3+ECharts） | `npm run build` 产出 dist |
| C 资产 | `templates/`、`examples/`、`SKILL.md`、`references/`、`THIRD_PARTY_NOTICES.txt`、`.gitignore` | skill 文档与工程模板 |

契约冻结：以方案 7.2/7.3/7.4/11 节为准（查询 DSL、API 路由、工程格式）。三方不得更改契约字段。

集成（主 agent）：build.mjs → `asina_fb validate/pack/serve` 冒烟 → 修复 → 提交。

## 5. 实施结果（2026-11-29）

三子代理并行完成，主 agent 集成修复：示例/模板控件 id 全局唯一化；build.mjs 外链白名单放宽为 w3.org 前缀。`build.mjs` 全量通过，产出 `bin/asina_fb.exe`（15MB）。

冒烟通过：validate → pack（尾部载荷+sha256 自检）→ serve（health、/api/board、widgetId 查询、/custom 自定义控件）→ agent dryRun→confirmToken→commit（upsert 生效）→ X-FB-Request 拒绝 → 单实例复用 → 数据目录 board.db/backups/exports/logs。详细偏离与裁剪见实施方案第 19 节完成记录。
