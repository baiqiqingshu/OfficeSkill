# Factory Board 实施方案与架构

> 本文合并原《factory-board-原型实施计划》《factory-board-工业看板skill实施方案》《factory-board-v2-桌面端与研发交付看板实施方案》。旧文偏计划/设计口径，本文按 **v2 当前实现** 重写；代码仍是唯一事实。Skill 路径为 `.agents/skills/factory-board/`，仓库路径用正斜杠书写。

## 1. 目标与范围

Factory Board 面向企业内网/离线环境，把数据看板交付成单文件 Windows exe。agent 只需要用 `bin/asina_fb.exe` 操作看板工程目录，不需要安装 Go、Node 或其他编译环境。

核心目标：

1. **双击即用**：打包产物默认打开 WebView2 原生桌面窗口；关闭窗口即退出服务。
2. **本地数据**：SQLite 存于 exe 旁 `<文件名>.data` 或不可写时 `%LOCALAPPDATA%/AsinaFactoryBoard/<boardId>/`；运行时不做更新检查、遥测或任何出站请求。
3. **非技术用户可维护**：管理端提供数据行编辑、Excel 导入导出、Excel 快速编辑、界面编辑模式、快照/审计、agent 协作提示词。
4. **可选局域网网页访问**：默认只监听 `127.0.0.1`；开启局域网后 viewer 只读，admin/agent 仍需访问令牌。
5. **agent 可创建/校验/打包工程**：CLI 提供 `new/validate/preview/pack/unpack/serve/version/widgets` 等命令。

非目标：多用户在线协同、权限角色体系、外网数据源直连、地图/在线字体/在线图标库、复杂报表设计器。

## 2. 当前形态

### 2.1 Skill 目录

```
.agents/skills/factory-board/
  SKILL.md
  references/          # spec/query/widgets/custom-widget/excel/agent-api/design/troubleshooting
  bin/asina_fb.exe     # console 子系统 CLI + 运行时
  bin/VERSION
  bin/SHA256SUMS
  templates/           # production / quality / equipment / rd-delivery / blank
  examples/rd-delivery/
  demo/asina_研发交付看板示例.exe
  source/
    runtime/           # Go module（含 vendor）
    web/               # Vue3 + Vite 前端
    scripts/build.mjs  # npm ci/build → webdist → go build → validate/pack smoke
```

### 2.2 看板工程格式

```
my-board/
  board.json
  datasets/<datasetId>.json
  pages/<pageId>.json
  seed/<datasetId>.csv|json|xlsx
  components/<name>.js
  assets/
```

完整字段见 `references/spec.md`。`boardId` 支持小写字母开头的字母数字、下划线或连字符；数据集、页面、列 key 使用小写下划线。内置主题只有 `steel`（浅色）与 `graphite`（深色），旧输入 `light/dark` 会被前端兼容归一。

## 3. 总体架构

```
asina_<board>.exe（单文件）
  Go 运行时
    launcher  数据目录/单实例/端口/窗口或浏览器/锁文件
    payload   读取 exe 尾部 ZIP 载荷；pack 时写入载荷并修补 PE 子系统
    spec      JSON Schema、命名、引用、外链扫描
    store     SQLite 元数据 + 数据表 + 快照 + 审计
    schema    统一类型解析与规则校验
    query     声明式查询 DSL → 参数化 SQL → 后处理
    excel     模板/导出/上传导入/错误标注/快速编辑工作簿
    api       viewer/admin/agent 路由、访问控制、统一响应
  go:embed 前端
    Vue3 完整版 + ECharts + 内置控件库 + 管理端 + 编辑模式
  文件尾 ZIP 载荷
    board.json / datasets / pages / seed / components / assets
```

首次运行：若 `board.db` 不存在，则根据载荷 schema 建表、导入 seed、写入页面控件元数据。之后数据库是运行事实来源；管理端修改不会回写 exe 内载荷。`export-project` 可导出当前工程。

单实例：`lock.json` 记录 pid/port/boardId/启动时间。新实例发现同 boardId 的健康服务时，只打开窗口连接已有端口，不再启动第二个服务。

端口：默认取 `settings.port`，被占用时依次尝试 +1…+20；实际端口写入 lock 并在启动输出/设置页可见。

## 4. CLI 与构建

- `bin/asina_fb.exe` 是 console 子系统，供 agent 在 PowerShell/cmd/bash 调用。直接执行与 `--json` 输出 UTF-8；stdout 被管道/重定向时写一次 UTF-8 BOM，以兼容 Windows PowerShell 5.1 的解码。
- `pack` 产物是 GUI 子系统：双击无黑色控制台。GUI 程序在 PowerShell 管道中的输出读取不稳定；脚本中建议使用 `bin/asina_fb.exe`，或 `& .\asina_xxx.exe version | Out-String`。
- 载荷格式为 ZIP + 32 字节尾：`FBPAYLD1` magic、offset/length little-endian u64、CRC32。pack 后回读自检。
- pack 会把产物 PE Optional Header Subsystem 改为 GUI(2)，并把 PE checksum 置 0；载荷在文件尾，不影响运行时读取。
- 开发机构建：`node source/scripts/build.mjs`。流程为 `npm ci` → vite 构建 → 外链扫描 → 拷贝到 `runtime/webdist`（保留 embed.go）→ `go build -mod=vendor -trimpath -ldflags "-s -w -X main.version=<ver>"` → 写 VERSION/SHA256SUMS → validate 与 pack smoke。
- `preview` 使用临时数据库，适合截图检查；它**不监听工程文件变化**，修改后需重启 preview。

## 5. 桌面窗口与浏览器兜底

默认启动流程：初始化数据目录与 HTTP 服务 → 创建 WebView2 窗口加载 `http://127.0.0.1:<port>/` → 关闭窗口后优雅退出。

- WebView2 窗口 DPI aware，默认约 1440×900，且不超过屏幕工作区的约 92%；窗口标题为看板标题。
- 窗口内下载可用；外链或 `window.open` 交给系统默认浏览器。
- WebView2 缺失/创建失败时，自动寻找 Edge/Chrome，用 `--app=<url> --user-data-dir=<dataDir>/browser` 打开独立应用窗口并等待其退出。
- Edge/Chrome 也不可用时退回系统默认浏览器；Windows 下仍失败会弹出提示框。
- 参数：`--no-window` 只起服务不开窗口（兼容旧 `--no-browser`），`--browser` 强制走浏览器。`FB_WINDOW_MODE=app` 可跳过 WebView2 直接测试浏览器 app 模式。
- 当前版本没有实现系统托盘与浏览器 kiosk 启动菜单；大屏轮播仍通过 `/play` 页面实现。

## 6. HTTP 与安全模型

路由分组：

| 路由 | 用途 | 默认访问 |
|---|---|---|
| `/`、`/p/:pageId`、`/play` | 看板浏览/轮播 | 本机；开启局域网后 LAN 只读 |
| `/admin/*`、`/api/admin/*` | 管理端与管理写操作 | 本机；远程需令牌 |
| `/api/agent/*` | agent guide/schema/stats/rows | 本机；远程需令牌 |
| `/api/board/*` | 浏览端只读接口 | 同 viewer |
| `/api/health` | 单实例探测 | 仅本机 |
| `/custom/*`、`/assets/*` | 自定义控件与素材 | 同 viewer |

统一响应：`{ok:true,data:...}` / `{ok:false,error:{code,message,details}}`。

安全要点：

- 零外链：工程、自定义控件和前端产物禁止外部 URL（w3.org XML 命名空间除外）；运行时不发起出站 HTTP。
- CSP 限制 `default-src 'self'`；Vue 模板编译需要保留 `script-src 'unsafe-eval'`，但外部来源仍被 `'self'` 阻断。
- 本机判定同时检查 `RemoteAddr` 为回环地址以及 `Host` 为 localhost/回环/本机网卡 IP，防 DNS 重绑定。
- 非 GET/HEAD 必须带 `X-FB-Request: 1`；浏览器携带的 Origin host 必须与 Host 相同，`Origin:null` 或跨站 Origin 返回 403 `CROSS_ORIGIN`。不开启 CORS。
- 一般请求体 ≤20MB，Excel 上传 ≤50MB；JSON 禁止未知字段。
- SQL 全部参数化；表名/列名只来自元数据并经标识符正则校验后加双引号。
- 访问令牌为设置页生成的随机值，可重置。远程 admin/agent 可用 `X-FB-Token` 或 `/admin?token=...` 后写入的 `HttpOnly; SameSite=Strict` Cookie。
- 日志不记录数据行内容，只记录操作类型、数据集、行数、耗时和错误码。

## 7. 数据、查询与接口

SQLite 使用 WAL；每个数据集对应一张 `ds_<id>` 数据表，另有一个内部 `_rid` 自增列用于行定位。列变更只允许安全演进；危险删除/重建类操作必须经管理端确认，并在写入前快照。快照/审计数据存于同一数据目录。

查询 DSL 见 `references/query.md`。核心约束：

- 控件查询后端编译为参数化 SQL，不接受原始 SQL。
- 时间 bucket：`hour/shift/day/week/month/quarter/year`；`shift` 依赖 `settings.shifts`。
- 聚合：`sum/avg/count/count_distinct/min/max`；表达式白名单只允许列、数字、四则、括号和 `nullif/coalesce/round/abs` 等。
- 后处理：`percentOfTotal/cumulative/rank/mom/yoy/pareto/topN/spc`。
- 聚合最多 5000 行；rows 模式 `pageSize <= 500`；浏览端 `/api/board/query` 只接受 `{widgetId,filters}`，不能接受任意 DSL。

管理端接口覆盖数据集/列/行、查询预览、页面与控件 CRUD、设置、Excel、快照、审计、导出工程、spec upgrade 等。`/api/admin/pages`、`/api/admin/widgets` 支持列表/详情/创建/修改/删除；保存控件前会校验控件类型与查询可编译，保存后统一持久化项目定义。

Agent 接口见 `references/agent-api.md`。写入强制 dryRun → confirmToken；token 绑定请求体哈希，10 分钟有效且只能成功提交一次；单次 rows ≤50000；`replace` 前自动快照。明细读取由 `agentReadRows` 控制，默认关闭。

## 8. Excel 能力

单数据集模板/导入导出规则见 `references/excel.md`：模板包含“数据”表、隐藏 `_rid`、隐藏 `_lists`、隐藏 `_meta`；导入做格式、表头、类型、枚举、必填、范围、唯一性和公式缓存校验。错误可下载标红/批注的标注版。普通上传形成待提交 `importId`，30 分钟过期，最多同时保留 10 个待提交会话。

v2 的 **Excel 快速编辑** 替代了旧方案中的“单数据集本地编辑会话”：

- 服务端本机单例会话；临时目录前缀 `asina-quickedit-`；每个数据集一个 sheet，隐藏 `_lists`/`_meta`。
- 打开会话后自动调用 Excel/WPS；界面被遮罩锁定，2 秒轮询文件修改时间与 `~$`/`.~` 锁文件；页面刷新后可恢复。
- 校验比普通上传更严格：不允许增删/重命名 sheet 或列；schema 变化会使会话失效。
- commit 对所有涉及数据集使用整表 replace，并在一个事务中写入；除 `_rid` 外整行清空表示删除该行。成功后删除临时文件并解锁；失败可下载错误标注版。
- 进程退出清理当前会话临时目录，后台还会清理超过 72 小时的遗留快速编辑目录。

## 9. 前端与编辑模式

前端为 Vue3 + ECharts，全部静态资源嵌入 exe。视觉规范见 `references/design.md`：边框承载层级、纯色按钮、无渐变/发光/上浮动效、状态色只表达状态、中文文案、内联 SVG 图标。主题 `steel/graphite` 归一到 DOM `data-theme=light/dark`。

内置控件当前包括：`kpi/kpi-group/gauge/progress/line/bar/combo/pie/pareto/spc/heatmap/radar/gantt/table/rank-list/panel/text/header-info/filter-bar`。`histogram/scatter/status-timeline/pivot/andon-grid/image` 仍未实现。`gantt` 使用 rows 模式查询，props 为 `name/start/end/group?/progress?/status?/actualStart?/actualEnd?`；`radar` 按“系列字段 + 维度字段 + 度量”绘制。

管理端编辑模式复用浏览页渲染，进入编辑后才显示控件工具条；普通浏览页只显示运行操作（刷新、放大、导出、明细）。编辑能力包括拖动/调整控件、编辑标题/查询/props、增删控件和页面、明细表就地编辑、聚合控件通过“数据来源”抽屉编辑底层行。

## 10. 研发交付看板示例

当前唯一内置完整示例是 `examples/rd-delivery/`，模板副本在 `templates/rd-delivery/`，打包 demo 为 `demo/asina_研发交付看板示例.exe`。

- 场景：工业制造企业的软件/固件研发交付团队，数据全部脱敏。
- 数据集：`projects/requirements/issues/milestones/delivery_weekly`。
- 页面：交付总览、项目排期、需求分析、问题分析、团队与人员、明细数据。
- 覆盖需求数量、问题单数、交付风险、交付进度、项目排期甘特、问题根因、团队雷达、人员与时间维度。
- `boardId=rd-delivery-demo`，theme 为浅色 `steel`；该示例未定义 `settings.shifts`，前端必须容忍 `/api/board` 返回 `shifts:null`。

## 11. 已实现的 v2 验收口径

- `asina_fb.exe version/new/validate/preview/pack/unpack/widgets` 可用；pack 内部先 validate，失败即中止。
- demo exe 使用研发交付场景；旧产线日报 demo 已被替换。
- 双击 demo 出桌面窗口；无 WebView2 时按浏览器兜底链降级。
- 快速编辑可按“打开→修改→保存→导入更新”闭环；错误数据被拒绝并给出行列原因与标注版。
- 前端无渐变按钮、无 translateY 上浮，隐藏组件（下拉/弹层/对话框/Toast/表格编辑器）按 design.md 统一。
- ResizeObserver 必须通过统一 helper 安全挂接；ECharts、栅格、浮层、自定义控件和甘特图不得在 ref 缺失或卸载后继续 observe。

## 12. 历史合并说明

原型计划与初版实施方案中的以下内容已被 v2 实现或取代：单文件载荷、SQLite、本地管理端、Excel 模板与导入、agent dryRun、查询 DSL、零外链、安全中间件、桌面窗口、研发交付示例、界面编辑模式。以下内容属于旧设想，当前**未实现或不适用**：系统托盘、Edge kiosk 菜单、旧“本地编辑会话”冲突检测协议、P2 控件、agent 修改页面/控件/组件接口、自动 watch preview。后续若恢复这些能力，应先更新 references 与本文，再实施。


## 2026-11 配置协作补充

运行期配置修改通过受控 `/api/agent/config/*` 接口完成，底层复用 admin 校验、快照、审计与事务；不采用直接修改运行数据目录或 SQLite 的方案。
