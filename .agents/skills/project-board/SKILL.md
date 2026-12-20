---
name: project-board
description: 创建企业内网项目看板、工业看板、生产看板、车间大屏和 Excel 看板。支持 Windows 单文件 exe、内网 Docker、MySQL 与 PostgreSQL 数据同步、Agent 脚本、多维表格与树形视图。
---

# Project Board 项目看板

## 适用场景

用户提到以下需求时使用本技能：**项目看板、工业看板、生产看板、数据大屏、车间看板、内网看板、Excel 看板**，以及产量/良率/OEE/停机/安灯、研发交付等数据的可视化展示。桌面交付双击即用，服务器交付浏览器访问，不上传业务数据到外网。

## 按需求选择工作流

以下相对路径从本 skill 目录起算。桌面打包仍是默认；部署、同步和表格可组合使用。

### 数据库和 Agent 自编同步

1. 先读 [同步说明](sync/同步说明.md)。这是**只读源库 → Python 同步 → 看板数据集**，不是每次打开页面都直查源库。先启动看板，复制配置到独立作业目录，填实际端口、boardId、数据集和只读连接。密码只引用环境变量。
2. 单库按 `sync/direct.json` 写参数化 SQL；跨库复制 `sync/multi.json` 和 `sync/weekly.py`，由 Agent 按字段和业务键编写 `build(fetch)`，清洗、关联并返回行字典。核对空值、单位、重复键和增量范围，不执行未经审阅的脚本。同步作业不要放入看板工程。
3. 用 Python 3.12 运行 `python sync/sync.py <配置> --schema` 核对目标；去掉 `--schema` 预演。用户批准后加 `--apply` 并核对本次摘要。定时任务需另行明确授权。不要直接修改看板数据库。

### 多维表格

在任意页面添加 `multi-table`，可单独占一页或与关联指标并排。先看 [树形与指标联动示例](examples/tree-board/pages/tasks.json) 和 [控件说明](references/widgets.md)，用 `bin\project_board.exe widgets multi-table` 查看参数。

- **表格样式**：浅色模式下使用白底和细网格。`enum` 字段自动显示为彩色标签，显式配置的 `statusMap` 优先。标签仅用于展示，不改变原值。
- **新增枚举选项**：在可编辑的 `enum` 单元格下拉菜单底部点击「＋ 新增选项」，输入名称后点击「添加并选中」。看板会去重并持久保存选项，所有引用同一数据集同一列的视图共享这些选项，不修改源文件。布尔列不支持新增选项。
- **全量查询、分页展示**：单表用 `query: {"dataset":"tasks","rows":{}}`，返回查询和页面筛选范围内的全部明细，不按旧 `rows.pageSize` 截断。指定 `rows.fields` 时，包含用户需要切换的候选列。隐藏列不是访问控制，敏感字段应从查询中排除。
- **翻页与滚动**：用 `props.pageSize` 设置初始每页条数（默认 50，支持 10、20、50、100、200，`0` 表示全部）。底栏可以翻页、输入页码或切换每页条数。视图筛选、排序对全量匹配数据生效，树形表按展开后的可见行分页。滚轮优先滚动表格，滚到边界后继续滚动页面。
- **切换展示表**：多表改用 `queries`，每个名称对应一条明细查询，主表命名为 `main`。在 `props.tableNames` 配置中文表名。树形表用 `props.tree`，确保节点键唯一，查询含父节点字段。
- **排序与筛选**：点击列头打开菜单，选择「升序」「降序」「取消本列排序」或「本列筛选」。可在多个列头分别设置，组合多列排序和筛选。
- **个人视图**：展示页即可切换表、新建视图、显隐列。拖动列头右边界调整列宽，双击右边界恢复该列默认宽度。拖动列头正文仍可调整列顺序，拖动行号调整行顺序。树形表仅调整同级顺序。列宽等设置按个人视图保存在当前浏览器，不改变其他人的布局。
- **直接编辑**：有管理写权限的用户可双击单元格任意位置（包括空白处）原位修改，树形展开按钮除外。按 Enter 或点击格外保存，按 Esc 取消。编辑枚举时，下拉选项与表格中的对应标签同色，当前值带勾。用 ↑/↓ 切换选项，按 Enter 确认或直接点击选项即可保存，按 Esc 取消。数据写入当前看板数据集，触发关联指标、图表和其他已打开页面刷新。匿名局域网访客和 Docker 外部展示端仍为只读。不会回写 MySQL 或 PostgreSQL；下次同步可能覆盖本地修改。

快速体验：双击 `demo\项目看板示例.exe`，在「任务总览」将一条受阻记录改为进行中，检查受阻统计和“受阻跟进”视图。仅调试多维表格时可执行 `bin\project_board.exe preview --dir examples\tree-board --port 28380`，预览使用临时库。

### Docker 内网交付

按 [部署说明](deploy/部署说明.md) 执行。Agent 准备并校验工程，使用或按现场需要改写 `deploy/deploy.py`；服务器为 Linux amd64，有 SSH 和可运行 Docker 的账户。由用户提供服务器 IPv4 和账户，在 OpenSSH 提示中核对指纹并输入密码，不在聊天中收集密码。

```bat
python deploy\deploy.py --dir examples\tree-board --ip 192.168.1.20 --user deploy --include-seed
```

此命令仅为脱敏示例。正式部署默认不带种子；核对清单、端口、已有容器和数据卷后再确认。部署后检查首页与实际数据。已有卷保留原配置与数据，重新部署不会强制覆盖。容器内同步使用部署说明中的共享网络方式，不对局域网开放管理或 Agent 接口。

## 一句话原理

`bin\project_board.exe` 是预编译好的看板程序：你编写看板工程目录（JSON + 种子数据）→ `validate` 校验 → `preview` 截图自查 → `pack` 生成单个 `board_<boardId>.exe`（或自定义文件名）交付。**使用 skill 和运行产物都不需要 Go、Node 或任何编译环境**；维护者源码不在 skill 内（仓库中位于 `project-board-src/`，与本 skill 无关的交付场景可忽略）。

> `demo\项目看板示例.exe` 是唯一的桌面示例，包含多维任务树、风险台账以及研发交付、需求、问题单、排期甘特和团队雷达等页面。对应工程在 `examples\rd-delivery\`。首次启动创建独立的 `项目看板示例.data`，不迁移或覆盖旧示例的数据目录。需要保留旧数据时请从旧版本导出后按数据集核对导入，不要直接替换数据库。

## 内网透明加密环境（DLP）

企业内网部署透明加密时，未加白进程（`project_board.exe` 与打包后的看板 exe）直接读文本/Office 文件只能得到密文，而本机 Python 脚本读取正常。因此 exe 内置了文件读取桥：需要读取工程文件内容（`board.json`、`datasets\`、`pages\`、`seed\` 的 csv/json/xlsx、`components\`、`assets\`、自定义图标、快速编辑 xlsx 等）时，转交给本机 Python 3 子进程读取，Go 侧只接收结果。

- **Python 依赖**：内网透明加密机器需能执行 `python --version`（Python 3）；脚本内嵌在 exe 中，打包后的看板 exe 同样可用，不依赖 skill 目录或外部脚本文件。`bin\fb_file_bridge.py` 是同一份脚本的副本，便于排查或覆盖。
- **指定 Python**：`set FB_PYTHON=D:\Python312\python.exe`（默认按 `python`、`python3`、`py -3` 顺序探测）。
- **关闭转接层**：`set FB_FILE_BRIDGE=off`（或 `0`/`false`），全部由 exe 直读，仅用于非加密环境排障。
- **覆盖脚本**：`set FB_FILE_BRIDGE_SCRIPT=D:\path\fb_file_bridge.py`。
- **降级行为**：找不到可用 Python 或桥启动失败时自动回退直读，非透明加密环境行为不变；透明加密环境缺少 Python 3 时会表现为 JSON 格式错误、Excel 无法解析或自定义控件源码异常，排障见 `references\troubleshooting.md`。
- exe 自己写出的数据目录文件（`board.db`、备份、`lock.json`、日志、`seed.db` 等）仍保持直读，不经过 Python 桥。

## 标准流程

### 1. 需求澄清

与用户确认以下信息，然后再动手：

- **数据集与字段**：有几类数据，每类有哪些列、类型、单位；数据来源（Excel、人工、MySQL、PostgreSQL 或脚本）、业务主键和大约行数。
- **页面与指标**：看板要展示什么（KPI、趋势、柏拉图、甘特、明细表），几个页面。
- **使用形态**：桌面窗口、本机浏览器、Docker 内网服务还是大屏轮播（轮播设置 `play`）；是否需要局域网访问。
- **交付约束**：公司内网是否要求特定进程名/文件名、是否需要自定义 exe 图标。
- **刷新频率**与班次定义（无班次口径的工程可以不定义 `settings.shifts`）。

### 2. 创建工程

```bat
bin\project_board.exe new --out D:\Work\my-board --title "A厂产线日报看板" --template production
```

模板：`production`（产量/良率/停机）、`quality`（不良/SPC/合格率）、`equipment`（OEE/状态/工时）、`rd-delivery`（研发交付：需求/问题/项目排期）、`blank`（最小骨架）。模板细节见 `templates\` 各目录，字段格式见 `references/spec.md`。

### 3. 修改工程

- `board.json`：boardId（kebab 或下划线）、标题、主题（`steel` 浅色 / `graphite` 深色）、端口、班次、页面顺序；也可配置 `distribution.processName` 与 `distribution.icon`。
- `datasets\<id>.json`：列定义（key 为 ASCII 小写下划线，标题中文，类型/规则/显示）。
- `pages\<id>.json`：控件数组，每个控件 `{id,type,title,grid:{x,y,w,h},query,props,style}`；12 列栅格，控件不得越界（`x+w ≤ 12`）。
- `seed\<datasetId>.csv`：可选种子数据，**必须脱敏**（不得含真实人名、客户名、供应商名）。
- `components\<name>.js`：可选自定义控件，协议见 `references/custom-widget.md`。
- `assets\`：可选图片/图标素材；自定义 exe 图标建议放这里，例如 `assets\icon.ico`。
- 控件类型与 props 用命令查最新：`bin\project_board.exe widgets`（清单）和 `bin\project_board.exe widgets <type>`（props 说明 + 最小示例）。只允许使用查到的控件或自定义控件。
- 查询写法见 `references/query.md`。

### 4. 校验

```bat
bin\project_board.exe validate --dir D:\Work\my-board
```

退出码 2 表示校验失败。错误信息会直接指出文件、控件与问题字段，按提示修复后重新校验，直到通过。若配置了 `distribution.processName` 或 `distribution.icon`，此处也会一并校验文件名合法性与图标文件有效性。

### 5. 预览与自查

```bat
bin\project_board.exe preview --dir D:\Work\my-board --port 28379
```

在浏览器打开 `http://127.0.0.1:28379` 逐页截图检查：数据是否正确、控件有无报错占位、布局有无溢出、空数据/加载/错误状态是否正常。preview 使用临时数据库，**不监听工程文件变化**；改工程后终止进程并重新 preview。检查完终止进程。

### 6. 打包交付

```bat
bin\project_board.exe pack --dir D:\Work\my-board --out D:\Work\board_my-board.exe
```

`pack` 内部会先 validate、失败即中止，成功后回读自检。把生成的 exe 与下节“交付说明”一起发给用户。

#### 自定义进程名与 exe 图标（无需 Go）

```bat
bin\project_board.exe pack --dir D:\Work\my-board --process-name "mes-board" --icon assets\icon.ico
```

- **进程名**：Windows 任务管理器中的进程镜像名跟随最终 exe 文件名。`--process-name` 在未提供 `--out` 时决定输出文件名；若提供了 `--out`，以 `--out` 的文件名为准。例如 `--process-name "mes-board"` 默认生成 `mes-board.exe`。
- **工程内默认配置**：可在 `board.json` 写：
  ```json
  "distribution": { "processName": "mes-board", "icon": "assets/icon.ico" }
  ```
  CLI 参数优先于工程配置。`icon` 在工程内必须写相对路径；`--icon` 的相对路径也按工程目录解析，绝对路径可用于临时测试。
- **图标格式**：推荐 `.ico`；也支持 `.png` / `.jpg`，打包时离线转换为多尺寸 Windows 图标。不提供自定义图标时使用内置默认图标。整个过程由 exe 内部完成，最终用户和 agent 都不需要 Go、Resource Hacker 或其他工具。
- 打包后手工重命名 exe 也会改变进程名，但默认数据目录名同样跟随 exe 文件名；已有数据时要一并备份/重命名对应 `<旧文件名>.data`。

### 7. 交付说明（发送给最终用户的模板）

```text
【<看板标题> 使用说明】

1. 运行：双击 <最终exe文件名>.exe，会弹出看板桌面窗口；关闭窗口即退出看板。
   首次运行会在 exe 旁边生成“<文件名>.data”文件夹存放数据，请勿删除。
   若 exe 所在目录不可写（如 Program Files），数据会放到
   %LOCALAPPDATA%\ProjectBoard\<boardId>\。
2. 管理端：窗口右上角有“编辑”（就地编辑看板）和齿轮（管理端）入口；
   也可在运行看板的电脑访问 http://127.0.0.1:<端口>/admin。默认仅本机可进管理端。
3. Excel 快速编辑：管理端“数据”页点“快速编辑”，系统会用 Excel/WPS 打开临时文件；
   直接修改并保存（Ctrl+S），回到看板界面点“导入更新”。Excel 打开期间看板界面会锁定。
   若有错误会标明数据集/Sheet/行/列/原因，可下载错误标注版修正后重新导入。
4. 界面编辑模式：管理端可对看板页面就地编辑：修改明细数据、增删控件/页面、
   拖动调整控件位置与大小、编辑控件标题/查询/属性。调整后保存生效。
5. 让 AI 更新数据：管理端“Agent 协作（数据更新与配置协作提示词）”页点“复制更新提示词”，把数据来源补充
   进去后发给 AI 即可。
6. 杀毒拦截：首次运行若被安全软件拦截，选择“允许”；企业环境请联系 IT 将
   该 exe 加入白名单。需要指定进程名时，请使用交付方提供的最终文件名，不要自行改名。
7. 窗口与浏览器：优先使用 WebView2 原生窗口；若电脑缺少 WebView2，会自动改用
   Edge/Chrome 独立应用窗口；两者都没有时会尝试默认浏览器并提示。完全无可用
   浏览器环境时，可用 --no-window 只启动服务，再从其他电脑访问（需先开启局域网）。
8. 局域网/防火墙：默认只允许本机访问。如需其他电脑查看，在管理端“设置”
   开启局域网访问；若被防火墙阻止，请 IT 放行端口（命令见
   references/troubleshooting.md）。
```

## windowsgui / PowerShell 输出注意事项

- `bin\project_board.exe` 是 console 子系统，在 PowerShell/cmd/bash 直接执行时中文输出与退出码正常；管道/重定向时会先写 UTF-8 BOM，保证 Windows PowerShell 正确解码。
- `pack` 产物是 GUI 子系统。直接双击无黑框；在 PowerShell 中如需读取其 CLI 输出，使用 `& .\board_xxx.exe version | Out-String`（或改用 cmd / 使用 `bin\project_board.exe`）。
- 不要用 PowerShell 的 `>` 保存二进制输出；排障日志请复制文本或重定向到 UTF-8-capable 的工具。

## 硬性约束

- **零外链**：工程 JSON、自定义控件、种子数据中禁止出现任何 `http://`/`https://` 外部 URL（`http://www.w3.org` XML 命名空间除外），`validate` 会扫描并拒绝。
- skill 内不含运行时源码，**不要尝试编译或修复 `bin\project_board.exe`**；你只用它和工程目录工作。维护者构建见仓库 `project-board-src/`。
- **只用 `project_board widgets` 能查到的控件类型**，或按 `references/custom-widget.md` 编写自定义控件（同样零外链、无 fetch）。
- **视觉遵守 `references/design.md`**：现代克制的工业看板设计规范；纯色、边框承载层级、颜色只表达状态，不使用渐变/发光/3D/上浮动效。
- **示例与种子数据必须脱敏**：用 `L1/L2`、设备 A/B、团队 T1 等代号，不得含真实人名、客户、供应商、产品型号等敏感信息。
- 不提交 git；本 skill 产物（工程目录、exe）交还给用户的文件留在用户指定位置。

## 常见问题

预览、打包或运行中遇到问题（窗口/WebView2、端口占用、杀毒、防火墙、WPS 差异、旧浏览器、数据目录不可写），查 `references/troubleshooting.md`。

## references 索引

| 文件 | 内容 |
|---|---|
| `references/spec.md` | 看板工程格式完整字段说明（board.json / distribution / datasets / pages / seed / components / assets） |
| `references/widgets.md` | 内置控件清单、各控件 props 与最小示例 |
| `references/query.md` | 查询 DSL：维度/度量/筛选/变量/后处理/明细模式 |
| `references/custom-widget.md` | 自定义控件协议（window.FB、css 作用域、校验规则） |
| `references/excel.md` | Excel 模板、导入规则、快速编辑会话、错误码、Office/WPS 兼容 |
| `references/agent-api.md` | agent 接口全表、dryRun/confirmToken、PowerShell/curl 示例 |
| `references/design.md` | 现代工业看板视觉规范：token、状态色、组件、图表、界面编辑模式、反例 |
| `references/troubleshooting.md` | 窗口/WebView2/防火墙/端口/WPS/旧浏览器/数据目录排障 |


2026-11 更新：运行期配置和数据都走 HTTP 接口；不要让 agent 直接改数据目录、board.db、WAL 文件或 exe。Agent 协作页可复制数据更新提示词或配置协作提示词；配置接口入口为 `/api/agent/config/*`，指南为 `/api/agent/guide?topic=config`。
