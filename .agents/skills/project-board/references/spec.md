# 看板工程格式（spec.md）

看板工程是一个普通目录，agent 直接编辑其中的 JSON/CSV/JS 文件。`bin\project_board.exe validate --dir <目录>` 进行校验。

## 目录结构

```
my-board/
  board.json                          # 必需，看板全局定义
  datasets/<datasetId>.json           # 必需，每个数据集一个文件
  pages/<pageId>.json                 # 必需，每个页面一个文件
  seed/<datasetId>.csv | .json | .xlsx  # 可选，种子数据（脱敏）
  components/<name>.js                # 可选，自定义控件（ES Module）
  assets/                             # 可选，图片/图标素材，单个 ≤2MB，仅载荷内引用
```

命名约定：

- `boardId`：kebab-case 或下划线（`plant-a-daily`、`my_board` 均可），`^[a-z][a-z0-9_-]{0,39}$`。
- `datasetId` / `pageId` / 列 `key`：ASCII 小写下划线，`^[a-z][a-z0-9_]{0,39}$`。
- 所有标题字段使用中文。

## board.json

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `boardId` | string | 是 | 看板唯一标识，见命名约定。数据目录与之绑定 |
| `title` | string | 是 | 看板标题（中文） |
| `specVersion` | int | 是 | 定义版本号，升级包用它比较新旧 |
| `theme` | string | 否 | `steel`（浅色，办公）/ `graphite`（深色，大屏）；运行时会兼容并把旧值 `light/dark` 归一为 `steel/graphite` |
| `tokens` | object | 否 | 覆盖 design.md 中的 CSS 变量，如 `{"--fb-accent":"#3A6EA5"}` |
| `settings` | object | 否 | 见下 |
| `distribution` | object | 否 | 打包分发配置，见下；只影响 `pack` 产物，不影响运行期数据口径 |
| `pages` | string[] | 是 | 页面 id 列表，决定顺序与首页 |

`settings` 字段：

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `port` | int | 28379 | 监听端口，占用时自动 +1…+20 |
| `refreshSeconds` | int | 60 | 浏览端自动刷新间隔（秒） |
| `shifts` | array | — | 班次定义：`[{"name":"白班","start":"08:00","end":"20:00"},{"name":"夜班","start":"20:00","end":"08:00"}]`，跨零点班次归开始日期；查询 `bucket:"shift"` 依赖它 |
| `lan` | bool | false | 局域网访问开关（也可运行后在设置页改） |
| `agentReadRows` | bool | false | 是否允许 agent 接口读取明细行 |

`distribution` 字段（打包分发配置）：

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `processName` | string | `board_<boardId>` | 默认输出 exe 文件名（不含 `.exe`），Windows 进程镜像名跟随最终 exe 文件名。不能含路径与 Windows 文件名保留字符；CLI `--process-name` 优先 |
| `icon` | string | 内置默认图标 | 自定义 exe 图标，工程内相对路径，推荐 `.ico`，也支持 `.png` / `.jpg`；CLI `--icon` 优先。打包时离线写入 PE 资源，使用者无需 Go 或其他工具 |

distribution 示例：

```json
"distribution": {
  "processName": "mes-board",
  "icon": "assets/icon.ico"
}
```

若 `pack --out` 指定了完整输出路径，最终进程名以 `--out` 文件名为准；`processName` 只在未指定 `--out` 时生成默认文件名。打包后手工重命名 exe 也会改变进程名，但默认数据目录会同步改用新文件名。

完整 board.json 示例：

```json
{
  "boardId": "plant-a-line-daily",
  "title": "A厂产线日报看板",
  "specVersion": 1,
  "theme": "graphite",
  "tokens": {},
  "settings": {
    "port": 28379,
    "refreshSeconds": 60,
    "shifts": [
      { "name": "白班", "start": "08:00", "end": "20:00" },
      { "name": "夜班", "start": "20:00", "end": "08:00" }
    ]
  },
  "distribution": {
    "processName": "mes-board",
    "icon": "assets/icon.ico"
  },
  "pages": ["overview", "quality"]
}
```

## datasets/<id>.json

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | string | 是 | 数据集 id，与文件名一致 |
| `title` | string | 是 | 中文标题 |
| `description` | string | 否 | 说明文字 |
| `primaryKey` | string[] | 否 | 业务主键列（建唯一索引，upsert/delete 默认匹配列） |
| `columns` | array | 是 | 列定义，见下 |
| `excel` | object | 否 | 当前实现使用 `{"protectHeader":false}`；`protectHeader:true` 时模板仅锁表头。工作表名固定为 `数据` |
| `options` | object | 否 | 其他选项（默认排序等） |

### 列定义 columns[i]

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `key` | string | 是 | 小写下划线 ASCII |
| `title` | string | 是 | 中文列名（Excel 表头也用此） |
| `type` | string | 是 | `string` / `int` / `number` / `date` / `datetime` / `bool` / `enum` |
| `rules` | object | 否 | 校验规则，见下 |
| `display` | object | 否 | 显示设置，见下 |
| `indexed` | bool | 否 | 是否建索引（`date`/`datetime` 自动建索引） |

`rules`：`required`（bool）、`unique`（bool）、`enum`（string[]，`enum` 类型必填此项）、`min`、`max`、`pattern`（正则）、`maxLength`、`default`。

`display`：`unit`（单位文字）、`decimals`（小数位）、`format`（如 `percent`）、`width`（表格列宽/Excel 列宽）、`hidden`（管理端表格默认隐藏）。

类型与存储：`string`(TEXT)、`int`(INTEGER)、`number`(REAL)、`date`(TEXT `YYYY-MM-DD`)、`datetime`(TEXT `YYYY-MM-DD HH:MM:SS` 本地时间)、`bool`(0/1)、`enum`(TEXT)。百分比/货币只是 `display.format`，不设独立类型。

示例：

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
  "excel": { "protectHeader": false }
}
```

## pages/<id>.json

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | string | 是 | 页面 id，与文件名一致，须出现在 `board.json.pages` |
| `title` | string | 是 | 中文标题（页面切换标签） |
| `play` | object | 否 | `{"include":true,"duration":30}`：是否进入演示、开始自动轮播后的停留秒数；进入 `/play` 默认手动，显式 `auto=1` 且省略 duration 时按 30 秒 |
| `filters` | array | 否 | 页面级筛选器，见下 |
| `widgets` | array | 是 | 控件数组，见下 |

### filters[i]（页面筛选器）

| 字段 | 说明 |
|---|---|
| `key` | 筛选器 key，查询中用 `$filter.<key>` 引用 |
| `type` | `enum`（多选）/ `date-range` 等 |
| `title` | 中文标签 |
| `dataset` / `field` | enum 类型取值来源数据集与列 |
| `multiple` | enum 是否多选 |

示例：`{"key":"line","type":"enum","title":"产线","dataset":"daily_output","field":"line","multiple":true}`

### widgets[i]（控件）

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | string | 是 | 页面内唯一 |
| `type` | string | 是 | 控件类型，`project_board widgets` 可查全部类型 |
| `title` | string | 否 | 控件标题 |
| `grid` | object | 是 | `{"x":0,"y":0,"w":3,"h":3}`，12 列栅格，行高 40px，必须 `x≥0, w≥1, x+w≤12` |
| `query` / `queries` | object | 图表/表格必填 | 查询 DSL（见 query.md）。多查询用 `{"main":{...},"target":{...}}` |
| `props` | object | 否 | 控件专属属性，`project_board widgets <type>` 可查 |
| `style` | object | 否 | 样式覆盖：`background/border/titleAlign/padding/fontScale/accent/palette`，图表控件可加 `echartsPatch` |

阈值着色统一语法（kpi/gauge/progress/table 条件格式通用）：

```json
"thresholds": [
  { "lt": 0.95, "status": "alarm" },
  { "lt": 0.98, "status": "warn" },
  { "status": "run" }
]
```

按顺序匹配，第一个满足条件的生效；`status` ∈ `run | warn | alarm | stop | info`。

完整控件示例：

```json
{
  "id": "trend", "type": "combo", "title": "近30天产量与良率",
  "grid": { "x": 3, "y": 0, "w": 9, "h": 6 },
  "query": {
    "dataset": "daily_output",
    "dimensions": [{ "field": "date", "bucket": "day" }],
    "measures": [
      { "field": "qty", "agg": "sum", "as": "output", "title": "产量" },
      { "expr": "sum(good_qty)/nullif(sum(qty),0)", "as": "yield", "title": "良率", "format": "percent" }
    ],
    "filters": [{ "field": "date", "op": "between", "value": ["$today-29d", "$today"] }]
  },
  "props": { "x": "date", "bars": ["output"], "lines": ["yield"], "rightAxisFormat": "percent" }
}
```

## seed/ 种子数据

- 文件名必须与数据集 id 一致：`seed/daily_output.csv` → `daily_output`。
- CSV：UTF-8（可带 BOM），第一行为**列 key**（不是中文标题），逗号分隔；日期用 ISO 格式。
- JSON：`{"rows":[{...}, ...]}` 或纯数组 `[{...}, ...]`。
- xlsx：与 Excel 模板相同的"数据"表结构。
- 校验：种子数据在 `validate` 时按数据集 schema 全量校验，含枚举、必填、主键唯一。
- **必须脱敏**：禁止真实人名、客户、供应商、产品型号。单文件建议 ≤200 行（示例用途）。

## components/ 自定义控件

`components/<name>.js`，ES Module，`name` 与文件名一致、kebab-case。完整协议见 `custom-widget.md`。控件 `type` 直接写组件名即可使用。

## assets/ 素材

放图片素材（png/jpg/svg/webp）或 exe 图标素材（ico/png/jpg），单个 ≤2MB。自定义控件可通过 `/assets/<文件名>` 引用图片；`distribution.icon` 可引用图标文件。禁止外链图片（当前内置控件清单未包含图片控件）。

## validate 检查项汇总

- JSON Schema 合法性、命名规则；
- 引用完整性：控件 query 引用的数据集/列存在；页面 filters 引用的数据集/列存在；`pages` 列表与 `pages/*.json` 一致；
- 查询可编译（表达式白名单、聚合合法）；
- 种子数据 schema 校验；
- 外链扫描（白名单仅 `http://www.w3.org/...` 命名空间）；
- `distribution.processName` 文件名合法性与 `distribution.icon` 图标格式/路径；
- 素材大小（单个 ≤2MB）与文件体积上限；栅格 `x/y/w/h` 的结构合法性由 JSON Schema 校验，排版时仍需自行保证 `x+w ≤ 12`。
