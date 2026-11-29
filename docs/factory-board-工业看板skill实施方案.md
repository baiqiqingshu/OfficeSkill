# Factory Board 工业看板 Skill 实施方案

> 状态：实施前方案（2026-11-29），供实施 agent 按本文落地。
> 技能名：`factory-board`，目录 `.agents/skills/factory-board/`。
> 本文所有"默认假设"在第 2 节列出，实施前如用户另有答复，以用户答复为准并回写本文。

## 1. 背景与目标

面向工业制造领域、30 岁以上非技术用户，提供一个在**企业内网**中由 agent 创建数据看板的 skill。产物是**单个 Windows exe**：双击即运行，不需要安装任何运行时；浏览器访问看板，本机进入管理端修改数据与视图；支持 Excel 模板导入导出，提供接口让 agent 更新数据。

### 1.1 硬性约束

| # | 约束 | 落地方式 |
|---|---|---|
| C1 | 运行期间不得有任何数据上传外网 | 零外链资源、CSP、无遥测/无更新检查、构建期外链扫描、验收期出站连接检测 |
| C2 | 交付为单文件 exe，用户机无需 Go/Python/Node/WebView2 | 预编译 Go 运行时 + 尾部追加载荷；系统浏览器打开 |
| C3 | agent 生成看板时也不需要编译环境 | skill 内置预编译 `bin/fb.exe`，"打包"=复制+追加载荷 |
| C4 | 目标系统 Win10（1809+）/ Win11 x64 | Go ≥1.21 支持 Win10；前端目标 Chromium Edge 79+ |
| C5 | 原始数据存本地 SQLite | `modernc.org/sqlite`（纯 Go、无 CGO） |
| C6 | 克制工业风 | 参考 ISA-101 高性能 HMI：灰阶为主，颜色只表达状态/异常 |

### 1.2 非目标（本期不做）

- 用户体系、角色权限、密码登录（仅做"本机/令牌"访问控制，见 6.4）。
- 连接外部数据库/MES/PLC 实时采集（数据只通过管理端、Excel、agent 接口写入）。
- 自由画布拖拽（采用栅格布局）、移动端适配、多语言。
- WebView2 桌面窗口模式（预留为后续可选项）。

## 2. 决策记录

### 2.1 已确定

| 决策 | 结论 | 理由 |
|---|---|---|
| 后端 | Go 单二进制，标准库 `net/http`（Go 1.22+ 路由模式） | 启动毫秒级、体积小、杀毒误报少于 PyInstaller；无运行时依赖 |
| 为何不选 Python+PyInstaller | 否决 | onefile 每次启动解压到 %TEMP%（2–8s）、误报多、每次打包需 PyInstaller 和离线 wheel |
| 为何不依赖 WebView2 | 否决为必选 | Win10 不保证自带；Fixed 版 150MB+ 破坏单文件；Web 访问本来就需要浏览器 |
| 前端 | Vue 3（**含运行时模板编译器的完整版**）+ ECharts + Vite 预构建，`go:embed` 内嵌 | agent 自定义控件无需构建即可运行 |
| SQLite | `modernc.org/sqlite` | 无 CGO，交叉编译简单，支持 `DROP COLUMN`、`VACUUM INTO` |
| Excel | `github.com/xuri/excelize/v2` | 数据验证、样式、隐藏表、批注齐全 |
| 托盘 | `fyne.io/systray`（Windows 实现无 CGO） | 非技术用户需要"打开/退出"入口 |
| 打包方式 | 复制运行时 → 修补 PE 子系统为 GUI → 尾部追加 ZIP 载荷 | 无需编译；单二进制同时承担 CLI 与运行时 |
| 数据位置 | 数据库不放在 exe 内，首次运行释放到 exe 旁 | 数据需可写；升级只换 exe |

### 2.2 默认假设（用户尚未答复，按此实施，可调整）

| 问题 | 默认值 | 影响范围 |
|---|---|---|
| 一个 exe 对应一个还是多个看板 | **一个 exe = 一个看板**，一个看板含多个页面（视图） | 数据目录、boardId |
| agent 是否为云端模型 | **按可能是云端处理**：agent 接口默认不返回明细行，只返回 schema 与统计 | 7.4 读取权限开关 |
| 局域网用户能否进管理端 | 默认仅本机；可在设置里开启"访问令牌"后远程管理 | 6.4 |
| Office 还是 WPS | **两者都要兼容**，验收需双测 | 8 节 |
| 大屏分辨率 | 设计基准 1920×1080，兼容 3840×2160 | 5.6 |
| 单数据集规模 | 设计上限 100 万行；单次导入上限 10 万行 | 查询/导入性能指标 |

## 3. 总体架构

```
┌───────────────────────── 产线看板.exe（单文件）──────────────────────────┐
│ Go 运行时                                                                  │
│  ├─ launcher   单实例 / 端口 / 数据目录 / 托盘 / 打开浏览器                │
│  ├─ payload    读取 exe 尾部 ZIP（spec、种子数据、自定义控件、素材）       │
│  ├─ store      SQLite：元数据表 + 数据表 + 审计 + 快照                     │
│  ├─ schema     列定义、类型转换、统一校验器（管理端/Excel/agent 共用）     │
│  ├─ query      声明式查询 DSL → 参数化 SQL → 后处理（占比/累计/SPC/帕累托）│
│  ├─ excel      模板生成 / 导出 / 导入解析 / 错误标注 / 本地编辑会话         │
│  ├─ api        viewer / admin / agent 三组路由 + 访问控制                  │
│  └─ cli        new / validate / preview / pack / unpack / widgets ...      │
│ 内嵌前端（go:embed）                                                       │
│  └─ Vue3 完整版 + ECharts + 内置控件库 + 工业主题 token + 管理端            │
│ 尾部载荷（ZIP）                                                            │
│  └─ board.json / datasets/*.json / pages/*.json / seed/* / components/* / assets/* │
└────────────────────────────────────────────────────────────────────────────┘
          │ 首次运行释放种子库
          ▼
  产线看板.data\  board.db   backups\   exports\   logs\   lock.json
```

路由总览：

| 路由 | 用途 | 默认访问范围 |
|---|---|---|
| `/` `/p/:pageId` | 看板浏览 | 本机；开启局域网后 LAN 只读 |
| `/play` | 演示轮播 | 同上 |
| `/admin/*` | 管理端 | 仅本机；开启令牌后可远程 |
| `/api/board/*` | 看板只读数据 | 同看板 |
| `/api/admin/*` | 管理写操作 | 同管理端 |
| `/api/agent/*` | agent 指引与写接口 | 仅本机；开启令牌后可远程 |
| `/custom/*` `/assets/*` | 自定义控件与素材 | 同看板 |
| `/api/health` | 单实例探测 | 本机 |

## 4. 目录结构

### 4.1 Skill 目录

```
.agents/skills/factory-board/
  SKILL.md                      # agent 入口说明（≤200 行，细节放 references）
  references/
    spec.md                     # 看板工程格式（board/datasets/pages）
    widgets.md                  # 内置控件清单（详情用 `fb widgets <type>` 查询）
    query.md                    # 查询 DSL
    custom-widget.md            # 自定义控件协议
    excel.md                    # Excel 模板与导入规则
    agent-api.md                # agent 接口
    design.md                   # 工业风视觉规范与 token
    troubleshooting.md          # 杀毒拦截、防火墙、端口、WPS 等
  bin/
    fb.exe                      # 预编译单二进制（CLI + 运行时）
    VERSION
    SHA256SUMS
  templates/
    production/                 # 生产日报：产量、达成率、良率、停机
    quality/                    # 质量：不良柏拉图、SPC、批次合格率
    equipment/                  # 设备：OEE、状态时间线、安灯矩阵
    blank/
  examples/                     # 完整示例工程（含种子数据，脱敏）
  source/                       # 仅 skill 开发者使用，agent 无需读取
    runtime/                    # Go module
    web/                        # Vue + Vite 工程
    scripts/build.mjs           # 一键构建：web → embed → go build → bin/
  THIRD_PARTY_NOTICES.txt
```

`.gitignore` 增加 `source/web/node_modules/`、`source/web/dist/`（构建产物经 embed 进入 exe，不单独提交）。`bin/fb.exe` 需提交（参照 `webapp-testing/bin` 先例）。

### 4.2 Go 源码模块划分

```
source/runtime/
  cmd/fb/main.go                # 子命令分发；无参数 = serve
  internal/launcher/            # 单实例、端口、托盘、浏览器、数据目录
  internal/payload/             # 载荷读写、PE 子系统修补
  internal/spec/                # 工程 JSON 结构体、JSON Schema 校验、引用检查
  internal/store/               # SQLite 连接、元数据 CRUD、数据表 DDL、迁移、快照、审计
  internal/schema/              # 列类型、值解析、校验器（唯一实现）
  internal/query/               # DSL 解析、表达式白名单解析器、SQL 生成、后处理
  internal/excel/               # 模板、导出、导入、错误标注、本地编辑会话
  internal/api/                 # HTTP 处理、访问控制中间件、统一响应
  internal/widgets/             # 内置控件 props JSON Schema（供 validate 与管理端表单）
  webdist/                      # 构建时由 web 产物拷入，go:embed
```

## 5. 运行时设计

### 5.1 二进制与子系统

- 只构建一个二进制 `fb.exe`，PE 子系统为 **CONSOLE**，供 agent 在命令行调用并获取输出。
- `fb pack` 生成交付 exe 时，将副本的 PE Optional Header `Subsystem` 字段从 `3`（CONSOLE）改为 `2`（WINDOWS_GUI），双击不会弹黑框。实现：读 `e_lfanew` → PE 头 → Optional Header 偏移 68 字节处 2 字节。
- 交付 exe 若以命令行参数运行（如 `产线看板.exe unpack ...`），GUI 子系统下无控制台输出：此时调用 `AttachConsole(ATTACH_PARENT_PROCESS)` 输出，但官方文档仍要求 agent 使用 `bin/fb.exe` 执行 CLI。
- 构建参数：`CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "-s -w -X main.version=<ver>"`；用 `go-winres`（仅开发机构建期使用）写入图标与版本信息，降低杀毒误报。
- 如后续发现 PE 修补引发杀毒告警，退路为构建两个二进制（`fb.exe` console、`fb-runtime.exe` GUI），`pack` 以后者为底。

### 5.2 载荷格式

```
[ 原始 PE 字节 ][ ZIP 字节 ][ 尾部 32 字节 ]
尾部 = magic "FBPAYLD1"(8) + zipOffset uint64 LE(8) + zipLength uint64 LE(8) + crc32(4) + reserved(4)
```

- 读取：`os.Executable()` → 读最后 32 字节 → 校验 magic 与 CRC → `io.NewSectionReader` 交给 `archive/zip`。
- ZIP 内含 `manifest.json`：`{boardId, title, specVersion, fbVersion, createdAt, files:[{path,sha256}]}`。
- `fb.exe` 本身无载荷时，`serve` 进入"无看板"提示页，`preview --dir` 直接读目录。
- 代码签名（如有）必须在 `pack` 之后执行；文档中写明。
- `pack` 完成后必须回读自检：重新解析尾部、校验全部文件 sha256。

### 5.3 数据目录

- 优先：`<exe 所在目录>\<exe 文件名去扩展名>.data\`。
- 不可写（如 Program Files、只读网盘）时回退：`%LOCALAPPDATA%\FactoryBoard\<boardId>\`。
- 启动参数 `--data-dir` 可覆盖。管理端"设置"页显示当前数据目录并提供"打开所在文件夹"。
- 子目录：`board.db`（WAL 模式）、`backups\`（快照）、`exports\`、`logs\`（滚动，单文件 5MB×5）、`lock.json`。
- **日志不得记录数据行内容**，只记录操作类型、数据集、行数、耗时、错误码。

### 5.4 首次运行与升级

1. `board.db` 不存在 → 由载荷 `datasets/*.json` 建表、导入 `seed/*`、写入页面与控件元数据，记录 `appliedSpecVersion`。
2. `board.db` 存在且 `boardId` 不同 → 拒绝启动并提示"数据目录属于另一个看板"。
3. `board.db` 存在且载荷 `specVersion` 更高（升级包）→ 正常启动，管理端顶部提示"检测到新版看板定义"，用户点击后展示差异（新增/修改的数据集、列、页面、控件），确认后应用。**永不自动删除列或数据**；删除类变更需单独勾选，且执行前自动快照。
4. 之后数据库为唯一事实来源；管理端修改不回写载荷。可通过管理端"导出看板工程"或 `fb unpack --with-data` 取回最新工程。

### 5.5 单实例、端口、浏览器、托盘

- `lock.json` 记录 `{pid, port, boardId, startedAt}`。启动时若 lock 存在，请求 `http://127.0.0.1:<port>/api/health`，返回的 boardId 一致则直接打开浏览器后退出。
- 端口：`board.json.settings.port`（默认 18080），被占用时依次尝试 +1…+20；实际端口写入 lock 并显示在托盘提示中。
- 打开浏览器：`rundll32 url.dll,FileProtocolHandler <url>`。
- 托盘菜单：打开看板、打开管理端、大屏演示、复制局域网地址（开启时）、打开数据文件夹、退出。
- "大屏演示"：如检测到 `msedge.exe`，以 `--kiosk <url>/play --edge-kiosk-type=fullscreen --no-first-run` 启动（浏览器全屏 API 必须由用户手势触发，kiosk 模式可绕开这一限制，适合大屏开机自启）；否则打开普通 `/play`。
- 托盘图标在 `serve` 模式启动；`preview` 模式不启用托盘。

### 5.6 网络监听与浏览器兼容

- 默认监听 `127.0.0.1`。管理端开启"局域网访问"后重启监听 `0.0.0.0`，并在设置页列出本机所有 IPv4 地址。
- 开启时提示：Windows 防火墙首次会弹窗，普通用户无管理员权限时需 IT 放行该端口；`troubleshooting.md` 给出 `netsh advfirewall` 命令供 IT 使用。
- 浏览器最低版本：Chromium Edge 79+ / Chrome 80+ / Firefox 78+。Vite `build.target` 设为 `['chrome80','edge79','firefox78']`。旧版 EdgeHTML / IE 打开时显示静态 HTML 提示页（不依赖 JS 特性）。

## 6. 安全设计

### 6.1 零外链

- 前端产物、内置控件、模板、示例中禁止出现可请求的外部 URL。字体只用系统字体，地图数据不内置也不在线拉取。
- 响应头统一：
  ```
  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  ```
  `'unsafe-eval'` 是 Vue 运行时模板编译所必需，属已知取舍；外部来源仍全部被 `'self'` 阻断。
- 运行时不发起任何出站 HTTP 请求（无更新检查、无遥测）。Go 代码中禁止引入 `net/http` Client 的出站调用；`validate` 与构建脚本扫描。
- 外链扫描规则：在 `webdist`、工程目录、自定义控件中查找 `https?://`，白名单仅含 XML 命名空间（`http://www.w3.org/2000/svg`、`http://www.w3.org/1999/xlink`、`http://www.w3.org/XML/1998/namespace`）以及 OOXML 命名空间（仅 Go 侧 excelize 内部）。发现即构建或 `validate` 失败。

### 6.2 agent 数据边界

- `/api/agent/guide` 只返回结构与方法，不含数据样本。
- 明细行读取接口由设置项 `agentReadRows` 控制，默认 `false`；仅开放统计接口（行数、日期范围、最近更新时间）。
- 文档中明确：若 agent 使用云端模型，经接口提交或读取的数据会进入模型上下文，由用户自行判断。

### 6.3 Web 安全

- 本机判定：`RemoteAddr` 为回环地址，**且** `Host` 头为 `127.0.0.1:<port>` / `localhost:<port>` / 已列出的本机 IP（防 DNS 重绑定）。
- 所有写接口（`POST/PUT/PATCH/DELETE`）要求请求头 `X-FB-Request: 1`；不开启 CORS。跨站页面无法在不经预检的情况下携带自定义头，以此防 CSRF。
- 请求体上限 20MB；上传文件上限 50MB；JSON 行数上限见 7.3。
- 所有 SQL 使用参数化；表名、列名只来自元数据并经 `^[a-z][a-z0-9_]{0,39}$` 校验后加双引号。

### 6.4 访问控制

| 组 | 本机 | 局域网（已开启局域网访问） |
|---|---|---|
| viewer | 允许 | 允许（只读） |
| admin | 允许 | 需开启"访问令牌"且携带令牌 |
| agent | 允许 | 需开启"访问令牌"且携带令牌 |

- 令牌：设置页生成 32 字节随机值，可重置。携带方式：请求头 `X-FB-Token` 或首次访问 `/admin?token=…` 后写入 `HttpOnly; SameSite=Strict` Cookie。
- 无令牌远程访问 admin 页面时返回 403 友好页："管理端仅允许在运行看板的电脑上打开"。

## 7. 数据与接口设计

### 7.1 SQLite 元数据表

```sql
CREATE TABLE _meta_board   (key TEXT PRIMARY KEY, value TEXT NOT NULL);           -- boardId,title,appliedSpecVersion,settings(JSON)
CREATE TABLE _meta_dataset (id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT,
                            primary_key TEXT,          -- JSON 数组，业务主键列；可空
                            options TEXT,              -- JSON：excel 模板选项、默认排序等
                            sort INTEGER, created_at TEXT, updated_at TEXT);
CREATE TABLE _meta_column  (dataset_id TEXT, key TEXT, title TEXT NOT NULL, type TEXT NOT NULL,
                            rules TEXT,                -- JSON：required/unique/enum/min/max/pattern/maxLength/default
                            display TEXT,              -- JSON：unit/decimals/format/width/hidden
                            indexed INTEGER DEFAULT 0, sort INTEGER,
                            PRIMARY KEY (dataset_id, key));
CREATE TABLE _meta_page    (id TEXT PRIMARY KEY, title TEXT NOT NULL, sort INTEGER,
                            layout TEXT,               -- JSON：栅格参数、页面级筛选器
                            play TEXT);                -- JSON：{include:true,duration:30}
CREATE TABLE _meta_widget  (id TEXT PRIMARY KEY, page_id TEXT NOT NULL, type TEXT NOT NULL, title TEXT,
                            grid TEXT NOT NULL,        -- JSON：{x,y,w,h}
                            query TEXT,                -- JSON：查询 DSL（可多个，见 7.2）
                            props TEXT, style TEXT, sort INTEGER);
CREATE TABLE _meta_component (name TEXT PRIMARY KEY, source TEXT NOT NULL, css TEXT, updated_at TEXT);
CREATE TABLE _audit_log    (id INTEGER PRIMARY KEY, ts TEXT, actor TEXT,   -- local / token / agent
                            channel TEXT,               -- admin / excel / agent / system
                            action TEXT, target TEXT, summary TEXT, detail TEXT, snapshot_id INTEGER);
CREATE TABLE _snapshot     (id INTEGER PRIMARY KEY, ts TEXT, reason TEXT, file TEXT, size INTEGER);
```

数据表：每个数据集一张 `ds_<datasetId>`：

```sql
CREATE TABLE "ds_daily_output" (
  _rid INTEGER PRIMARY KEY,          -- 内部行号，Excel 隐藏列与编辑定位用
  _updated_at TEXT NOT NULL,
  _updated_by TEXT NOT NULL,         -- admin / excel / agent
  "date" TEXT, "line" TEXT, "qty" INTEGER, ...
);
```

- 列类型与存储：`string`(TEXT)、`int`(INTEGER)、`number`(REAL)、`date`(TEXT `YYYY-MM-DD`)、`datetime`(TEXT `YYYY-MM-DD HH:MM:SS`，本地时间，不带时区)、`bool`(INTEGER 0/1)、`enum`(TEXT，取值受 `rules.enum` 约束)。百分比、货币等只是 `display.format`，不另设类型。
- 列 key 为 ASCII 小写下划线，标题为中文；`date`/`datetime` 列及 `indexed:true` 列自动建索引；业务主键建唯一索引。
- 快照：`VACUUM INTO 'backups/<ts>_<reason>.db'`；保留最近 20 份且总大小 ≤2GB（设置可调），超出删最旧。
- 写操作统一走 `store.Tx`：开始前按需快照 → 校验 → 写入 → 记审计 → 提交；失败整体回滚。

列变更规则：

| 操作 | 实现 | 前置检查 |
|---|---|---|
| 新增列 | `ALTER TABLE ADD COLUMN` | key 合法且不重复；必填列需提供默认值 |
| 改标题/显示/规则 | 仅改元数据 | 收紧规则时扫描现有数据，列出不合规行，确认后才生效 |
| 改 key | `ALTER TABLE RENAME COLUMN` + **重写所有控件查询中的引用** | 新 key 合法 |
| 删除列 | `ALTER TABLE DROP COLUMN` | 列出引用该列的控件，被引用时拒绝，除非用户确认一并移除引用 |
| 改类型 | 新建表 → 逐行转换拷贝 → 换名，单事务 | 先预览：可转换行数、失败行样例；失败行可选"置空"或"取消" |
| 调整顺序 | 仅改 `sort` | — |

### 7.2 查询 DSL

控件通过声明式查询取数，后端编译为参数化 SQL；前端与 agent 均不能提交原始 SQL。

```json
{
  "dataset": "daily_output",
  "dimensions": [
    { "field": "date", "bucket": "day" },
    { "field": "line" }
  ],
  "measures": [
    { "field": "qty", "agg": "sum", "as": "output", "title": "产量" },
    { "expr": "sum(good_qty) / nullif(sum(qty), 0)", "as": "yield", "title": "良率", "format": "percent" }
  ],
  "filters": [
    { "field": "date", "op": "between", "value": ["$today-29d", "$today"] },
    { "field": "line", "op": "in", "value": "$filter.line" }
  ],
  "sort": [{ "by": "date", "dir": "asc" }],
  "limit": 1000,
  "post": [{ "type": "cumulative", "measure": "output" }]
}
```

- `bucket`：`hour | shift | day | week | month | quarter | year`。`shift` 依据 `board.json.settings.shifts`（如白班 08:00–20:00、夜班 20:00–次日 08:00），跨零点的班次归属开始日期。周以周一为起点。
- `agg`：`sum | avg | count | count_distinct | min | max`；`count` 可不带 `field`。
- `expr` 白名单表达式：数值字面量、列引用、`+ - * /`、括号、上述聚合函数、`nullif`、`coalesce`、`round`、`abs`。使用小型 Pratt 解析器生成 SQL，任何其他标识符直接报错。
- `filters.op`：`eq ne gt gte lt lte in nin between like isnull notnull`。
- 变量：`$today`、`$today-Nd`、`$weekStart`、`$monthStart`、`$yearStart`、`$filter.<key>`（绑定页面筛选器；筛选器为空时该条件自动忽略）。
- `post` 后处理（Go 实现）：`percentOfTotal`、`cumulative`、`rank`、`mom`（环比）、`yoy`（同比）、`pareto`（降序 + 累计占比）、`spc`（见下）、`topN`（其余合并为"其他"）。
- `spc`：`{type:"spc", chart:"xbar-r", field:"value", subgroupSize:5, usl, lsl}` → 返回各子组均值/极差、CL/UCL/LCL（A2、D3、D4 常量表 n=2..10）、Cp/Cpk、超限点标记。
- 明细模式：`{"dataset":"…","rows":{"fields":["date","line","qty"],"page":1,"pageSize":50}, "filters":[…], "sort":[…]}`。
- 限制：聚合结果最多 5000 行；明细模式 `pageSize ≤ 500`；单查询超时 5 秒。
- 一个控件可声明 `queries: {main: {...}, target: {...}}` 多个查询（如实际值与目标值）；单查询时可简写为 `query`。

### 7.3 HTTP 接口

统一响应：`{"ok":true,"data":…}` / `{"ok":false,"error":{"code":"VALIDATION_FAILED","message":"中文可执行的说明","details":[…]}}`。

**viewer（只读）**

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/board` | 看板信息、页面列表、主题、设置中对浏览端公开的部分 |
| GET | `/api/board/pages/:id` | 页面布局与控件配置 |
| POST | `/api/board/query` | 执行查询 DSL（仅读；body 为 `{widgetId}` 或 `{widgetId, filters}`，**不接受任意 DSL**，防止越权读取明细） |
| POST | `/api/board/widgets/:id/export` | 导出该控件当前数据为 xlsx |
| GET | `/api/health` | `{boardId, version}` |

**admin**

| 方法 | 路径 | 说明 |
|---|---|---|
| GET/POST/PATCH/DELETE | `/api/admin/datasets[/:id]` | 数据集 CRUD（删除需二次确认参数 `confirm=<datasetId>`） |
| POST/PATCH/DELETE | `/api/admin/datasets/:id/columns[/:key]` | 列变更；`?preview=1` 返回影响预览 |
| GET | `/api/admin/datasets/:id/rows` | 明细分页、搜索、筛选、排序 |
| POST | `/api/admin/datasets/:id/rows/batch` | 增删改批量提交 `{inserts,updates,deletes}` |
| POST | `/api/admin/query` | 任意 DSL 预览（控件编辑器使用） |
| GET/POST/PATCH/DELETE | `/api/admin/pages[/:id]`、`/api/admin/widgets[/:id]` | 页面与控件 |
| GET | `/api/admin/widget-types` | 内置 + 自定义控件清单及 props JSON Schema |
| GET/PATCH | `/api/admin/settings` | 设置 |
| GET | `/api/admin/excel/:datasetId/template` | 下载空模板 |
| GET | `/api/admin/excel/:datasetId/export` | 导出现有数据（可带筛选） |
| POST | `/api/admin/excel/:datasetId/import` | 上传并校验，返回 `importId` + 差异/错误 |
| POST | `/api/admin/excel/imports/:importId/commit` | 确认导入 |
| GET | `/api/admin/excel/imports/:importId/report` | 下载错误标注版 xlsx |
| POST | `/api/admin/excel/:datasetId/local-edit` | 本地编辑会话（仅本机） |
| GET/POST/DELETE | `/api/admin/excel/sessions/:id[/apply]` | 会话状态 / 应用 / 放弃 |
| GET | `/api/admin/audit`、`/api/admin/snapshots` | 审计与快照 |
| POST | `/api/admin/snapshots/:id/restore` | 恢复快照（恢复前再快照当前状态） |
| GET | `/api/admin/export-project` | 导出看板工程 ZIP（可选含数据） |
| POST | `/api/admin/apply-spec-upgrade` | 应用升级包定义 |

**agent**：见 7.4。

### 7.4 Agent 协作接口

工作流：用户在管理端点击"复制更新提示词" → 粘贴给 agent → agent 读取 guide → 按 guide 先 `dryRun` 再提交。

复制出的提示词模板（全局与每个数据集各一个按钮）：

```
请访问 {guideUrl} 获取「{boardTitle}」的数据更新方法，并按其中步骤更新「{datasetTitle}」数据。
数据来源：{请在此补充，例如某个 Excel 路径或口头描述}
要求：提交前先执行 dryRun，把新增/修改/删除的条数和样例给我确认后再正式提交。
```

`{guideUrl}` 默认为 `http://127.0.0.1:<port>/api/agent/guide?dataset=<id>`；开启局域网与令牌时，额外提供一个"远程 agent 版本"（局域网地址 + 令牌说明）。

接口：

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/agent/guide[?dataset=&format=md|json]` | 默认返回 Markdown：看板信息、数据集与字段表（key/标题/类型/必填/枚举/范围/主键）、接口清单、**PowerShell `Invoke-RestMethod` 与 curl 双示例**、步骤、限制、错误码说明 |
| GET | `/api/agent/datasets` | 数据集清单 |
| GET | `/api/agent/datasets/:id/schema` | 字段 schema（JSON Schema 形式，便于 agent 校验） |
| GET | `/api/agent/datasets/:id/stats` | 行数、日期列范围、最近更新时间与来源（无明细） |
| GET | `/api/agent/datasets/:id/rows` | 明细读取，默认关闭（`agentReadRows`） |
| POST | `/api/agent/datasets/:id/rows` | 写入，见下 |

写入请求：

```json
{
  "mode": "upsert",            // insert | upsert | replace | delete
  "matchBy": ["date", "line"], // upsert/delete 匹配列；缺省用业务主键，无主键时必须提供
  "rows": [ { "date": "2026-11-28", "line": "L1", "qty": 1200, "good_qty": 1180 } ],
  "dryRun": true,
  "confirmToken": null
}
```

- `dryRun:true` 返回 `{summary:{insert,update,delete,unchanged}, samples:{…前 5 条…}, errors:[{row,field,value,reason}], confirmToken}`；`confirmToken` 为请求体哈希，10 分钟有效。
- 正式提交必须 `dryRun:false` 且附带与请求体匹配的 `confirmToken`，否则返回 `DRY_RUN_REQUIRED`。强制"先预演后提交"。
- 单次 `rows ≤ 50000`；`replace` 为整表替换（提交前自动快照）。
- 字段值容错与 Excel 导入共用 `schema` 校验器（见 8.3）。
- 审计中 `channel=agent`，保存 summary 而非数据本身。
- 二期：`/api/agent/pages`、`/api/agent/widgets`、`/api/agent/components` 让 agent 修改视图与自定义控件，同样走 dryRun/confirmToken。

前端复制兼容：`navigator.clipboard` 仅在安全上下文（localhost）可用；通过 `http://局域网IP` 访问时降级为隐藏 `textarea` + `document.execCommand('copy')`，仍失败则弹出可全选文本框。

## 8. Excel 设计

### 8.1 模板生成（由数据集 schema 自动生成，`datasets/*.json` 中的 `excel` 选项可微调）

- 工作表 `数据`：第 1 行为中文标题；冻结首行；按 `display.width` 设列宽；数值/日期设数字格式；必填列表头底色为浅琥珀色并在批注中写明规则（类型、必填、范围、枚举）。
- 隐藏列 A `_rid`（导出时填内部行号，用于更新定位；新行留空）。
- 隐藏工作表 `_lists`：存放枚举值，数据验证引用其区域（规避内联列表 255 字符限制）。
- 隐藏工作表 `_meta`：`boardId`、`datasetId`、`schemaHash`、`列序号→key` 映射、`exportedAt`、`fbVersion`。
- 数据验证：枚举 → 下拉；`int` → 整数范围；`number` → 小数范围；`date` → 日期；`string.maxLength` → 文本长度。
- 不默认启用工作表保护（WPS 与 Office 行为差异大）；`excel.protectHeader:true` 时仅锁定表头，允许插入/删除行、排序、筛选。

### 8.2 导出

- "下载模板"：空模板。"导出数据"：带现有数据（可按当前筛选），格式与模板一致，可直接改后导入。
- 控件导出：导出控件当前查询结果，表头为度量/维度标题，单独格式，不用于回导。

### 8.3 导入校验流水线（管理端上传、本地编辑回写共用）

1. 文件：仅 `.xlsx`，≤50MB；能打开；存在 `数据` 表。
2. 身份：读取 `_meta`。`datasetId` 不符则拒绝；缺失 `_meta`（用户自建文件）或 `schemaHash` 不符时，按表头中文标题映射列并给出警告。
3. 表头：缺少必填列 → 错误；未知列 → 警告并忽略；重复列 → 错误。
4. 单元格解析：
   - 数字：去千分位、去首尾空格、全角数字与符号转半角；文本型数字可接受；`int` 列出现小数为错误。
   - 日期：Excel 序列值、`2026/11/28`、`2026-11-28`、`2026年11月28日`、`2026.11.28` 均接受，统一为 ISO 格式。
   - 公式：读缓存值；无缓存值（非 Excel 生成的文件）报错。
   - 合并单元格：错误（指出区域）。
   - 布尔：`是/否/true/false/1/0/Y/N`。
5. 规则：必填、枚举（忽略首尾空格，大小写敏感可配置）、范围、正则、长度。
6. 唯一性：文件内重复主键、与库内冲突（insert 模式）。
7. 差异：按 `_rid` 或业务主键计算 新增/修改/删除/不变；导入模式由用户选择 **"追加/更新"**（不删除）或 **"整表同步"**（库中有、文件中无的行删除）。
8. 输出：错误阻断提交；界面展示前 1000 条错误（行号、列名、原值、原因），提供"下载错误标注版"：原文件副本中错误单元格标红 + 批注，并新增 `错误清单` 表。
9. 提交：单事务，提交前自动快照，记审计。

性能指标：5 万行 × 20 列校验 ≤10 秒。

### 8.4 本地编辑会话（仅本机访问时显示该按钮）

1. 用户点"在 Excel 中编辑" → 后端导出当前数据到 `%TEMP%\FactoryBoard\<boardId>\<dataset>_<yyyyMMddHHmmss>.xlsx`，记录会话 `{id, path, baseHash, baseMtime, createdAt}`，用系统默认程序打开（Excel 或 WPS）。
2. 管理端显示"编辑中"卡片：文件路径、"已检测到保存（HH:mm:ss）"（后端每 2 秒对比 mtime）、按钮"我已保存，更新数据"/"放弃"。
3. 点击更新：先把文件**复制**到暂存路径（以共享只读方式读取；若被独占锁定则提示"请先在 Excel 中保存"），再走 8.3 流水线 → 预览差异 → 确认提交。
4. 校验失败：直接在原临时文件上标注错误（写入前确认文件未被占用，否则生成同目录 `_错误标注.xlsx` 并打开），用户修改后可再次点击更新。
5. 会话在提交成功、放弃或 24 小时后清理；进程退出时清理当日已结束的会话。
6. 提示文案明确告知："编辑期间他人对该数据的修改会在更新时被检测到"：提交时若库中数据自 `baseHash` 后已变更，显示冲突行并让用户选择以文件为准或取消。

## 9. 前端设计

### 9.1 工程

- `source/web/`：Vite + Vue 3 + vue-router（history 模式，后端对非 API 路径回退 `index.html`）+ ECharts（完整包，以便自定义控件使用任意图表类型）。
- Vue 别名指向 `vue/dist/vue.esm-bundler.js`，并定义 `__VUE_OPTIONS_API__`、`__VUE_PROD_DEVTOOLS__=false`。
- 不引入大型 UI 组件库，组件自研以控制风格与体积；如需栅格拖拽，可评估 `grid-layout-plus`（MIT），需确认版本发布超过 7 天、许可合规，否则自研。
- 依赖版本锁定（`package-lock.json`）；新增依赖遵循"发布满 7 天"原则。
- 产物体积预算：JS+CSS gzip 前 ≤3MB。

### 9.2 视觉规范（写入 `references/design.md`，前端以 CSS 变量实现）

原则：灰阶承载结构，颜色只表达**状态与异常**；无渐变、无发光、无 3D、无装饰性动画；动效 ≤200ms；圆角 2px；用 1px 边框而不是阴影。

| Token | 浅色"钢灰"（办公） | 深色"石墨"（大屏默认） |
|---|---|---|
| `--fb-bg` | `#EEF0F2` | `#16191D` |
| `--fb-surface` | `#FFFFFF` | `#1E2227` |
| `--fb-border` | `#D5D9DE` | `#2E343B` |
| `--fb-text` | `#1F2328` | `#E6E8EB` |
| `--fb-text-2` | `#59636E` | `#9AA3AD` |
| `--fb-grid` | `#E3E6EA` | `#2A2F35` |
| `--fb-accent` | `#2F5D8A` 钢蓝 | `#5B8DB8` |

状态色（两套主题共用，**只用于状态语义**）：运行 `#2E9E5B`、预警/待机 `#D9A21B`、报警 `#D0453B`、停机 `#8A9099`、信息 `#3E7CB1`。

数据系列色板（低饱和，避开纯红绿以免与状态混淆）：`#4A6A8A #7A8B99 #8C9A6E #B08D57 #6E7F80 #9A7B8C #5F7A6B #A3906F`。

字体：正文 `"Microsoft YaHei", "PingFang SC", sans-serif`；KPI 数字 `"Bahnschrift", "Segoe UI", sans-serif`（Bahnschrift 为 Win10 1709+ 自带的 DIN 风格字体）；所有数字 `font-variant-numeric: tabular-nums`。字号：办公模式最小 12px；演示模式最小 16px、KPI 数值 ≥48px。

数字格式：千分位；大数可选"万"；百分比默认 1 位小数；单位以较小字号跟随数值。

ECharts 统一主题：坐标轴与网格线用 `--fb-grid`、无背景、tooltip 边框风格统一、关闭图例滚动动画；饼图/环形图最多 6 类，其余合并"其他"。

### 9.3 看板浏览页

- 页头：看板标题、当前班次、时钟、"数据更新于 HH:mm:ss"、页面切换标签、主题切换、演示按钮。
- 页面筛选栏（可选）：日期区间、枚举多选，绑定 `$filter.<key>`；筛选状态写入 URL，便于分享。
- 栅格：12 列，行高 40px 单位，间距 12px；控件按 `{x,y,w,h}` 定位；窄屏（<1280px）自动单列堆叠。
- 控件通用操作（悬停显示）：放大查看、导出 Excel、查看明细（打开明细表格抽屉，带当前筛选条件）、切换维度（控件声明了 `switchableDimensions` 时）。
- 自动刷新：`settings.refreshSeconds`（默认 60）；服务不可达时保留旧数据，并以预警色显示"连接中断"。
- 空数据、加载中、查询错误三种状态均有统一样式，不出现空白控件。

### 9.4 演示模式 `/play`

- URL 参数：`pages=a,b,c`（缺省为所有 `play.include` 页面）、`interval=30`（缺省用各页 `play.duration`）、`loop=1`、`refresh=60`、`theme=dark`。
- 以 1920×1080 为设计稿，`transform: scale` 等比缩放并居中留边（letterbox），4K 下清晰（SVG/Canvas 按 `devicePixelRatio` 渲染）。
- 键盘：`←/→/PageUp/PageDown/空格` 翻页，`P` 暂停/继续，`F` 全屏，`Esc` 退出；鼠标静止 3 秒隐藏控制条与光标。
- 底部细进度条显示当前页剩余时间与页码；页面切换淡入淡出 300ms。
- 进入页面时刷新数据；离开的页面暂停刷新。
- 防息屏：安全上下文（localhost）下使用 Wake Lock API；局域网 http 访问不可用时在控制条提示"请关闭电脑自动睡眠"。

### 9.5 管理端 `/admin`

左侧导航：数据、页面与控件、Excel、Agent 协作、审计与快照、设置。

1. **数据**：数据集列表（行数、最近更新）；表格编辑器（虚拟滚动、搜索、按列筛选与排序、行内编辑、新增行、批量删除、未保存修改高亮，统一提交走 `rows/batch`，前端即时按 schema 校验，后端再次校验）；"新增数据集"向导（标题 → 列定义 → 主键 → 生成）。
2. **列管理**：列表拖动排序；新增/编辑抽屉（key、标题、类型、规则、显示、索引）；改类型与删除显示 7.1 的预览与引用；每列显示"被 N 个控件使用"。
3. **页面与控件**：页面增删、改名、排序、演示设置；页面画布所见即所得，支持拖动与缩放（栅格吸附），控件从控件面板拖入；选中控件后右侧属性面板由 props JSON Schema 自动生成表单：数据集 → 维度（选列）→ 度量（选列 + 聚合）→ 筛选 → 样式；实时预览；"高级"标签可直接编辑 JSON（保存前校验）。
4. **Excel**：每个数据集"下载模板 / 导出数据 / 上传导入 / 在 Excel 中编辑"，导入向导三步：上传 → 校验结果与差异 → 确认。
5. **Agent 协作**：全局与各数据集"复制更新提示词"按钮；显示 guide 地址；"在浏览器中预览 guide"；`agentReadRows` 开关（附风险说明）。
6. **审计与快照**：按时间、渠道筛选；快照列表与恢复。
7. **设置**：标题、主题、端口、局域网访问、访问令牌、班次定义、刷新间隔、快照保留策略、数据目录、导出看板工程、整库备份下载、应用升级包定义。

所有破坏性操作（删数据集、删列、整表同步、恢复快照）使用确认对话框，要求输入名称确认。

## 10. 控件体系

### 10.1 内置控件清单

每个控件提供：props JSON Schema、默认值、最小示例（`fb widgets <type>` 输出）、对应查询形态说明。P1 为首批必做，P2 为第二批。

| 分类 | type | 名称 | 优先级 | 要点 |
|---|---|---|---|---|
| 指标 | `kpi` | 指标卡 | P1 | 数值、单位、对比目标/上期、迷你趋势线、阈值着色 |
| 指标 | `kpi-group` | 指标组 | P1 | 多指标横排 |
| 指标 | `gauge` | 仪表盘 | P1 | OEE、达成率；分段阈值 |
| 指标 | `progress` | 进度条 | P1 | 计划达成；多行 |
| 图表 | `line` | 折线/面积 | P1 | 多系列、目标线、标记点 |
| 图表 | `bar` | 柱状/条形 | P1 | 分组、堆叠、横向、目标线 |
| 图表 | `combo` | 柱线组合 | P1 | 双轴（产量 + 良率） |
| 图表 | `pie` | 饼图/环形 | P1 | ≤6 类 |
| 图表 | `pareto` | 柏拉图 | P1 | 不良/停机原因，80% 线 |
| 图表 | `spc` | SPC 控制图 | P2 | X̄-R；超限点报警色；Cp/Cpk 显示 |
| 图表 | `histogram` | 直方图 | P2 | 规格上下限线 |
| 图表 | `heatmap` | 热力图 | P2 | 班次 × 日期、工位 × 小时 |
| 图表 | `scatter` | 散点 | P2 | |
| 图表 | `status-timeline` | 设备状态时间线 | P2 | 运行/待机/停机/报警色带（甘特式） |
| 表格 | `table` | 数据表 | P1 | 排序、分页、条件格式（阈值着色）、合计行 |
| 表格 | `pivot` | 透视表 | P2 | 行/列/值可切换，小计 |
| 表格 | `rank-list` | 排行榜 | P1 | TopN + 内嵌条形 |
| 面板 | `panel` | 容器 | P1 | 标题栏、内嵌子控件（栅格） |
| 面板 | `text` | 文本说明 | P1 | 受限 Markdown（无 HTML、无外链） |
| 面板 | `header-info` | 班次信息条 | P1 | 当前班次、时钟、更新时间 |
| 面板 | `andon-grid` | 安灯矩阵 | P2 | 工位/设备状态方格，状态色 |
| 面板 | `filter-bar` | 筛选栏 | P1 | 页面级筛选器 |
| 面板 | `image` | 图片 | P2 | 仅载荷内素材 |

### 10.2 样式覆盖

- 全局：`board.json.theme` 选择 `steel`（浅色）/`graphite`（深色），并可用 `tokens` 覆盖 9.2 中的变量。
- 控件级：`style` 允许 `{background, border, titleAlign, padding, fontScale, accent, palette}` 等白名单字段；图表控件额外允许 `echartsPatch`（深度合并到最终 option，禁止函数字符串以外的代码注入——JSON 本身不含函数）。
- 阈值着色统一语法：`"thresholds": [{"lt": 0.95, "status": "alarm"}, {"lt": 0.98, "status": "warn"}, {"status": "run"}]`，映射到状态色。

### 10.3 自定义控件协议

agent 在工程 `components/<name>.js` 中编写 ES Module，构建期无需编译：

```js
export default {
  name: 'line-capacity',            // 与文件名一致，kebab-case
  title: '产线产能对比',
  propsSchema: { type: 'object', properties: { target: { type: 'number', title: '目标产能' } } },
  css: `.line-capacity .row { display:flex; gap:var(--fb-gap); }`,
  props: ['data', 'props', 'size', 'theme'],
  template: `
    <div class="line-capacity">
      <div v-for="r in data.rows" class="row">{{ r.line }}：{{ fb.format.number(r.output) }}</div>
    </div>`,
  setup(p) { return { fb: window.FB } }
}
```

- 运行时注入：`data`（查询结果 `{columns, rows, meta}`）、`props`、`size`（像素宽高）、`theme`（当前 token）。
- 全局 `window.FB`：`format`（number/percent/date）、`echarts`（用于自绘图表，已注册主题）、`status(value, thresholds)`、`theme`。不提供任意网络请求能力；数据只能来自控件声明的查询。
- 加载：服务端以 `/custom/<name>.js` 提供，前端 `import()` 后注册；加载失败或运行异常时控件显示错误占位，不影响其他控件。
- `css` 在注入前用控件根类名作用域前缀处理。
- 自定义控件同样出现在管理端控件面板中，属性表单由 `propsSchema` 生成。
- `validate` 检查：文件名与 `name` 一致、存在 `export default`、无外链、无 `fetch`/`XMLHttpRequest`/`WebSocket`/`import(` 外部地址等关键字（告警级）。

## 11. 看板工程格式（agent 编写的源）

```
my-board/
  board.json
  datasets/<id>.json
  pages/<id>.json
  seed/<datasetId>.csv | .json | .xlsx   # 可选
  components/<name>.js                    # 可选
  assets/                                 # 可选，图片 ≤2MB/个
```

`board.json`：

```json
{
  "boardId": "plant-a-line-daily",
  "title": "A 厂产线日报看板",
  "specVersion": 1,
  "theme": "graphite",
  "tokens": {},
  "settings": {
    "port": 18080,
    "refreshSeconds": 60,
    "shifts": [
      { "name": "白班", "start": "08:00", "end": "20:00" },
      { "name": "夜班", "start": "20:00", "end": "08:00" }
    ]
  },
  "pages": ["overview", "quality"]
}
```

`datasets/daily_output.json`：

```json
{
  "id": "daily_output",
  "title": "产线日产量",
  "primaryKey": ["date", "line", "shift"],
  "columns": [
    { "key": "date", "title": "日期", "type": "date", "rules": { "required": true } },
    { "key": "line", "title": "产线", "type": "enum", "rules": { "required": true, "enum": ["L1", "L2", "L3"] } },
    { "key": "shift", "title": "班次", "type": "enum", "rules": { "required": true, "enum": ["白班", "夜班"] } },
    { "key": "qty", "title": "产量", "type": "int", "rules": { "required": true, "min": 0 }, "display": { "unit": "件" } },
    { "key": "good_qty", "title": "良品数", "type": "int", "rules": { "min": 0 } },
    { "key": "plan_qty", "title": "计划产量", "type": "int", "rules": { "min": 0 } }
  ],
  "excel": { "sheetName": "数据", "protectHeader": false }
}
```

`pages/overview.json`：

```json
{
  "id": "overview",
  "title": "生产总览",
  "play": { "include": true, "duration": 30 },
  "filters": [
    { "key": "line", "type": "enum", "title": "产线", "dataset": "daily_output", "field": "line", "multiple": true }
  ],
  "widgets": [
    {
      "id": "kpi_output", "type": "kpi", "title": "今日产量", "grid": { "x": 0, "y": 0, "w": 3, "h": 3 },
      "query": { "dataset": "daily_output",
                 "measures": [{ "field": "qty", "agg": "sum", "as": "v" }],
                 "filters": [{ "field": "date", "op": "eq", "value": "$today" },
                             { "field": "line", "op": "in", "value": "$filter.line" }] },
      "props": { "value": "v", "unit": "件" }
    },
    {
      "id": "trend", "type": "combo", "title": "近 30 天产量与良率", "grid": { "x": 3, "y": 0, "w": 9, "h": 6 },
      "query": { "dataset": "daily_output",
                 "dimensions": [{ "field": "date", "bucket": "day" }],
                 "measures": [{ "field": "qty", "agg": "sum", "as": "output", "title": "产量" },
                              { "expr": "sum(good_qty)/nullif(sum(qty),0)", "as": "yield", "title": "良率", "format": "percent" }],
                 "filters": [{ "field": "date", "op": "between", "value": ["$today-29d", "$today"] }] },
      "props": { "x": "date", "bars": ["output"], "lines": ["yield"], "rightAxisFormat": "percent" }
    }
  ]
}
```

工程 JSON Schema 文件随运行时内置，`fb validate` 使用；`references/spec.md` 给出完整字段说明。

## 12. CLI（`bin/fb.exe`）

| 命令 | 说明 |
|---|---|
| `fb new --out <dir> --title <t> [--template production|quality|equipment|blank]` | 从模板创建工程 |
| `fb validate --dir <dir> [--json]` | Schema、引用（列/数据集/筛选器/控件类型）、查询编译、种子数据校验、外链扫描、体积预算 |
| `fb preview --dir <dir> [--port] [--no-browser]` | 直接从目录启动服务（临时数据目录，文件变更自动重载），供 agent 迭代与截图验证 |
| `fb pack --dir <dir> --out <xxx.exe>` | validate → 生成种子库 → 打 ZIP → 复制自身 → 修补子系统 → 追加载荷 → 回读自检 |
| `fb unpack --exe <xxx.exe> --out <dir> [--with-data <dataDir>]` | 恢复工程；`--with-data` 将当前库中的定义与数据导出为工程 + 种子 |
| `fb inspect --exe <xxx.exe>` | 输出 manifest |
| `fb widgets [type]` | 列出内置控件；带 type 时输出 props 说明与最小示例 |
| `fb excel-template --dir <dir> --dataset <id> --out <x.xlsx>` | 单独生成 Excel 模板 |
| `fb serve [--port] [--lan] [--no-browser] [--data-dir]` | 运行服务（交付 exe 无参数时即此命令） |
| `fb version` | 版本 |

- 退出码：0 成功；1 运行错误；2 校验失败。`--json` 输出机器可读结果，默认输出中文可读文本。
- 控制台输出前调用 `SetConsoleOutputCP(65001)`，确保中文路径与信息不乱码；所有路径处理支持中文与空格。
- `validate` 错误信息需能直接指导修改，例如：`pages/overview.json 控件 trend：度量 yield 引用了不存在的列 good_qtty（数据集 daily_output 的列：date, line, shift, qty, good_qty, plan_qty）`。

## 13. SKILL.md 大纲

1. 适用场景与触发词：工业看板、生产看板、数据大屏、车间看板、内网看板、Excel 看板。
2. 一句话原理：`bin/fb.exe` 是预编译的看板程序；写工程 → `validate` → `preview` 截图自查 → `pack` 出单文件 exe。
3. 标准流程：需求澄清（数据集与字段、页面与指标、是否大屏轮播）→ `fb new` → 改 `datasets/`、`pages/` → `fb validate` → `fb preview` + 截图检查 → `fb pack` → 告知用户使用说明（双击、管理端地址、数据目录、Excel、复制提示词）。
4. 约束：零外链；不改 `source/`；只用 `fb widgets` 查询到的控件类型或自定义控件；遵守 `references/design.md` 工业风；示例数据须脱敏。
5. 自定义控件：何时需要、协议链接。
6. 交付说明模板（给最终用户的中文说明，含杀毒拦截与防火墙处理指引）。
7. references 索引。

## 14. 构建流程（skill 开发者）

```
node source/scripts/build.mjs
  1. cd source/web && npm ci && npm run build          # 产出 dist
  2. 外链扫描 dist（规则见 6.1），失败即中止
  3. 拷贝 dist → source/runtime/webdist
  4. go-winres 生成资源（图标、版本信息）
  5. go build（参数见 5.1）→ .agents/skills/factory-board/bin/fb.exe
  6. 生成 bin/VERSION、bin/SHA256SUMS
  7. 用 examples/ 中示例执行 fb validate + fb pack 冒烟
```

- Go 依赖执行 `go mod vendor` 并提交 `vendor/`，保证内网无模块代理时也能重建。npm 依赖锁定版本；`node_modules` 不提交。
- Go 版本在 `go.mod` 中固定（`go 1.22` 及以上即可，开发机现有 1.26）。
- `THIRD_PARTY_NOTICES.txt` 汇总 Go 与 npm 依赖许可证（Vue MIT、ECharts Apache-2.0、excelize BSD-3、modernc sqlite BSD-3 等，以实际依赖为准）。

## 15. 里程碑与分工建议

| 里程碑 | 内容 | 产出 / 完成标志 | 建议执行方 |
|---|---|---|---|
| M0 骨架 | Go module、Vite 工程、embed、`build.mjs`、载荷读写、PE 修补、`pack/inspect` 最小可用 | 空看板 exe 可双击打开浏览器 | 后端 |
| M1 运行时核心 | 数据目录、元数据表、spec 导入、种子数据、单实例、端口、托盘、访问控制、CSP | `serve` 完整启动链路；局域网/令牌规则生效 | 后端 |
| M2 查询与浏览 | 查询 DSL、表达式解析器、后处理、viewer API；前端浏览页、主题、P1 控件 | 示例工程浏览页正确渲染 | 后端 + 前端 |
| M3 演示模式 | `/play` 全部能力、kiosk 启动 | 1080p/4K 轮播无溢出 | 前端 |
| M4 管理端 | 数据编辑、列管理（含迁移）、页面与控件编辑器、设置、审计、快照 | 管理端完成全部 9.5 功能 | 后端 + 前端 |
| M5 Excel | 模板、导出、导入流水线、错误标注、本地编辑会话 | Office 与 WPS 往返通过 | 后端 + 前端 |
| M6 Agent 接口 | guide、schema、stats、写接口 dryRun/confirmToken、复制提示词 | 新 agent 仅凭提示词完成一次更新 | 后端 + 前端 |
| M7 CLI 与 Skill | `new/validate/preview/unpack/widgets/excel-template`、4 套模板、示例、SKILL.md、references | 按 SKILL.md 从零生成看板 exe | 文档 + 后端 |
| M8 扩展控件 | P2 控件、自定义控件协议 | 示例工程含 1 个自定义控件 | 前端 |
| M9 验收 | 第 16 节全部条目 | 验收报告 | 独立验证 agent |

接口契约优先：M0 完成时先冻结 7.2 DSL、7.3 接口、11 节工程格式的 JSON Schema，前后端并行开发以此为准；契约变更需同步修改本文。

## 16. 验收标准

| # | 项目 | 标准 | 方法 |
|---|---|---|---|
| A1 | 无依赖运行 | 干净的 Win10 22H2 虚拟机（无 Go/Python/Node，断网）双击交付 exe 可用 | 虚拟机实测 |
| A2 | 体积与启动 | 交付 exe ≤30MB；双击到浏览器可交互 ≤2 秒（不含杀毒首次扫描） | 计时 |
| A3 | 零出站 | 全功能走查期间无出站连接；dist、示例、模板外链扫描通过 | `Get-NetTCPConnection -OwningProcess` 观察 + 防火墙出站全拦截下功能不受影响 |
| A4 | 访问控制 | 开启局域网后，另一台机器可浏览看板；访问 admin/agent 返回 403；携带令牌后可用；无 `X-FB-Request` 的写请求被拒 | 双机测试 |
| A5 | 查询性能 | 100 万行数据集按日 × 产线分组聚合 ≤1.5 秒 | 生成测试数据计时 |
| A6 | Excel 往返 | 模板/导出文件在 Office 2016+ 与 WPS 2019+ 中下拉、校验正常；修改后导入成功；故意制造 10 类错误均被准确定位并能下载标注文件 | 实测两套软件 |
| A7 | 本地编辑 | 本机可完成"打开 → 修改 → 保存 → 更新"；文件未保存/被锁定时提示正确；局域网访问时不显示该按钮 | 实测 |
| A8 | 列变更 | 新增、改名（控件引用随之更新）、改类型（含失败行预览）、删除（被引用时阻止）均正确，且有快照可恢复 | 实测 |
| A9 | 演示 | 1920×1080 与 3840×2160 下所有模板页面无溢出、无滚动条；键盘与自动轮播正常；kiosk 启动正常 | 截图检查 |
| A10 | Agent 闭环 | 一个未接触过本项目的 agent 仅凭复制的提示词完成 dryRun → 确认 → 提交；未先 dryRun 直接提交被拒 | 实测 |
| A11 | 复制兼容 | localhost 与局域网 http 两种访问下"复制提示词"都可用 | 实测 |
| A12 | 升级 | 用新 `specVersion` 重新打包，替换 exe 后数据保留，升级差异提示与应用正确 | 实测 |
| A13 | Skill 可用性 | 按 SKILL.md，agent 从需求到交付 exe 全流程无需读取 `source/` | 用新会话实测 |
| A14 | 视觉 | 符合 9.2 规范；与 impeccable / ui-ux-pro-max 评审无明显问题 | 截图评审 |

核心 Go 模块（`payload`、`schema`、`query`、`excel` 导入解析）建议保留单元测试于 `source/runtime`；如用户沿用仓库"不新增测试代码"惯例，则改为 `temp/factory-board-verification/` 下的临时验证脚本，并在验收报告中记录。

## 17. 风险与对策

| 风险 | 影响 | 对策 |
|---|---|---|
| 企业杀毒/终端管控拦截未签名 exe | 用户无法运行 | 写入版本信息与图标；文档提供 IT 加白指引；有条件时代码签名（pack 之后签）；PE 修补若触发告警则改用双二进制 |
| 防火墙阻止局域网访问 | 远程无法浏览 | 默认仅本机；设置页与文档给出 IT 放行命令 |
| WPS 对数据验证、隐藏表、批注兼容差异 | 模板体验不一致 | 只用基础验证类型；导入侧容错不依赖模板验证；A6 双测 |
| Vue 运行时编译需要 `unsafe-eval` | CSP 放宽 | 仅放宽 eval，外部来源仍全阻断；自定义控件由 validate 静态检查 |
| SQLite 改类型需重建表 | 大表耗时、失败风险 | 单事务 + 前置快照 + 预览；100 万行重建需显示进度 |
| Excel 日期与数字格式五花八门 | 导入误判 | 8.3 统一容错规则；无法判定时报错而非猜测 |
| 本地编辑期间他人改数据 | 覆盖冲突 | `baseHash` 冲突检测（8.4 第 6 条） |
| 云端模型经 agent 接口接触数据 | 数据外泄 | 默认不返回明细；guide 不含样本；文档明确边界 |
| 旧版 Win10 只有 EdgeHTML | 页面无法运行 | 提示页 + 文档说明需新版 Edge（IT 可离线部署） |
| 二进制提交导致仓库膨胀 | 仓库变大 | 仅提交 `bin/fb.exe` 当前版本（约 20MB），不提交历史构建产物 |

## 18. 仓库约定（实施 agent 必读）

- 临时文件、验证产物放 `temp/factory-board-*/`，不提交。丢弃输出重定向到 `/dev/null`，不要用 `> nul`。
- 回复用户使用中文；面向用户的文案、错误信息、文档使用中文。
- 不读取或修改与本技能无关的其他 skill；如需参照，ucd-studio 的"一组件一文件"协议与 uml-studio 的 Vue + Vite 工程布局可作为参考先例。
- 依赖新增遵循"发布满 7 天、锁定版本"原则；不修改仓库安全策略。
- 实施完成后在本文末尾追加"完成记录"（交付内容、偏离本文的决策及原因、验收结果），格式参照 `docs/ucd-studio-config-workspace.md`。

## 19. 完成记录（2026-11-29，原型 M0–M2 + CLI/Skill 闭环）

### 交付内容

- `.agents/skills/factory-board/` 全套：SKILL.md、references/ 8 份、templates/ 4 套、examples/daily-report（含自定义控件 line-capacity）、bin/asina_fb.exe（15MB）、source/runtime（Go，vendor 已提交）、source/web（Vue3+Vite，dist 经 embed 入 exe）、source/scripts/build.mjs、THIRD_PARTY_NOTICES.txt。
- `node source/scripts/build.mjs` 一键构建通过；示例工程 validate + pack + serve + agent dryRun→confirm 全链路冒烟通过。

### 偏离本文的决策

- **命名**：按用户要求进程/服务名 asina_ 前缀——bin 为 `asina_fb.exe`，pack 默认 `asina_<boardId>.exe`，service 标识 `asina-factory-board`，回退数据目录 `%LOCALAPPDATA%\AsinaFactoryBoard\`；载荷 magic 仍为 FBPAYLD1。
- **模型路由**：任务要求强制 claude opus5.5，当前执行体为 Devin CLI 无法指定外部模型，由 Devin 子代理并行实施（后端/前端/资产三个子代理 + 主 agent 集成）。
- **外链白名单**：构建扫描放宽为 `http://www.w3.org/` 前缀（MathML/xmlns 等命名空间均不可达）。
- **裁剪至下一轮**：托盘与 Edge kiosk（托盘代码 stub）、P2 控件（spc/heatmap 已做，histogram/scatter/status-timeline/pivot/andon-grid/image 占位）、Excel 本地编辑会话（路由 501）、spec 升级逐字段勾选 UI（一键应用+说明）、go-winres 资源、控件 props 逐字段 Schema（现为通用基础字段）、preview 文件热重载。
- **验收状态**：A1–A14 未做正式验收（虚拟机/双机/WPS/百万行待测）；已验证：中文空格路径 new→pack→unpack、PE GUI 子系统、单实例复用、X-FB-Request 写保护、CSP/Host 校验、agent dryRun→confirmToken→commit、Excel 导出→导入→commit、列变更与引用重写、LAN 重监听、快照恢复。
