# 内置控件清单（widgets.md）

> 运行时以 `bin\project_board.exe widgets`（清单）与 `bin\project_board.exe widgets <type>`（props 说明 + 最小示例）为准。本文描述当前已实现版本；查询字段（`dimensions/measures/filters` 等）见 `query.md`，props 中引用的字段是查询输出的维度/度量 `as` 或 rows 模式列 key。

## 控件总表

| 分类 | type | 名称 | 要点 |
|---|---|---|---|
| 指标 | `kpi` | 指标卡 | 数值、单位、固定/查询目标、环比、迷你趋势线、阈值着色 |
| 指标 | `kpi-group` | 指标组 | 多指标横排 |
| 指标 | `gauge` | 仪表盘 | 比率/量程类指标，阈值底环 |
| 指标 | `progress` | 进度条 | 多行进度、目标、阈值着色 |
| 图表 | `line` | 折线/面积图 | 多系列、面积、堆叠、目标线 |
| 图表 | `bar` | 柱状/条形图 | 多系列、堆叠、横向、系列类型覆盖、目标线 |
| 图表 | `combo` | 柱线组合图 | 柱左轴、线右轴，适合数量+比率 |
| 图表 | `pie` | 饼图/环形图 | 默认环形，超出扇区合并“其他” |
| 图表 | `pareto` | 柏拉图 | 自动降序、累计占比、80% 线 |
| 图表 | `spc` | SPC 控制图 | 均值与 UCL/LCL/CL，超限点报警色 |
| 图表 | `heatmap` | 热力图 | 两个维度交叉的强度分布 |
| 图表 | `radar` | 雷达图 | 维度轴 + 多系列轮廓 |
| 图表 | `gantt` | 甘特图 | 计划/实际条、进度、今日线、延期标红、分组折叠 |
| 表格 | `table` | 数据表 | 排序、分页、条件格式/状态胶囊、合计行 |
| 表格 | `multi-table` | 多维表格 | 多表切换、全量读取、前端分页、双击编辑、行列拖排、个人视图与树形折叠 |
| 表格 | `rank-list` | 排行榜 | TopN + 内嵌条形 |
| 面板 | `panel` | 面板容器 | 内嵌子控件 |
| 面板 | `text` | 文本说明 | 受限 Markdown，禁止 HTML/外链 |
| 面板 | `header-info` | 班次信息条 | 当前班次、时钟、更新时间 |
| 面板 | `filter-bar` | 筛选栏 | 把页面筛选器放进控件区域 |

`histogram/scatter/status-timeline/pivot/andon-grid/image` 尚未实现；不要写入工程。

## props 速查

### kpi

| prop | 说明 |
|---|---|
| `value` | 数值度量 as（必填） |
| `unit` / `format` / `decimals` | 单位；`number/int/percent`；小数位 |
| `target` / `targetField` | 固定目标值；或 `queries.target` 结果中的目标字段 |
| `compare` / `lowerIsBetter` | 上期值（数字），显示环比；越低越好时反转颜色语义 |
| `trend` | 查询多行时用于迷你趋势线的列名 |
| `thresholds` | 状态阈值，`status` 取 `run/warn/alarm/stop/info` |

```json
{"id":"kpi_today","type":"kpi","title":"今日产量","grid":{"x":0,"y":0,"w":3,"h":3},"query":{"dataset":"daily_output","measures":[{"field":"qty","agg":"sum","as":"v"}],"filters":[{"field":"date","op":"eq","value":"$today"}]},"props":{"value":"v","unit":"件"}}
```

### kpi-group / gauge / progress

- `kpi-group.items`：`[{"value":"output","label":"产量","unit":"件","format":"number","thresholds":[...]}]`。
- `gauge`：`value` 必填；`min/max/format/unit/decimals/thresholds`。比率类通常 `min:0,max:1,format:"percent"`。
- `progress`：查询模式用 `label/value/target`；固定数据可写 `items:[{"label":"A","value":0.6,"target":1}]`；另有 `format/unit/thresholds`。

### line / bar / combo

| 控件 | props |
|---|---|
| `line` | `x`（必填）、`series[]`（必填）、`area`、`smooth`、`stack`、`targetLine:{value,label}` |
| `bar` | `x`（必填）、`series[]`（必填）、`horizontal`、`stack`、`seriesTypes`（如 `{"rate":"line"}`）、`targetLine` |
| `combo` | `x`（必填）、`bars[]`（左轴）、`lines[]`（右轴）、`rightAxisFormat:"percent"/"number"` |

```json
{"id":"trend","type":"combo","title":"产量与良率","grid":{"x":0,"y":0,"w":12,"h":6},"query":{"dataset":"daily_output","dimensions":[{"field":"date","bucket":"day"}],"measures":[{"field":"qty","agg":"sum","as":"output","title":"产量"},{"expr":"sum(good_qty)/nullif(sum(qty),0)","as":"yield","title":"良率","format":"percent"}]},"props":{"x":"date","bars":["output"],"lines":["yield"],"rightAxisFormat":"percent"}}
```

百分比比率既可以是 0~1/0~3 的比例值，也可以是百分点值；前端按数据量级统一处理坐标轴、tooltip 与标签。

### pie / pareto / spc / heatmap / radar

| 控件 | props |
|---|---|
| `pie` | `name`、`value`、`donut`（默认 true）、`maxSlices`（默认 6） |
| `pareto` | `name`、`value`；控件自动降序并计算累计占比，无需 `lineFormat` |
| `spc` | `x/mean/ucl/lcl/cl`；若查询带 `post:{type:"spc"}` 可直接使用返回的 meta |
| `heatmap` | `x`、`y`、`value` |
| `radar` | `indicator`（雷达轴维度）、`series`（系列字段，单系列可省略）、`value`、`max` |

radar 示例：

```json
{"id":"tm_radar","type":"radar","title":"团队问题根因分布","grid":{"x":0,"y":0,"w":6,"h":8},"query":{"dataset":"issues","dimensions":[{"field":"team"},{"field":"root_cause"}],"measures":[{"agg":"count","as":"cnt","title":"问题数"}]},"props":{"indicator":"root_cause","series":"team","value":"cnt"}}
```

### gantt

查询使用**行模式**（`rows`），每行一个任务/里程碑；日期列格式 `YYYY-MM-DD`。

| prop | 说明 |
|---|---|
| `name` / `start` / `end` | 任务名称、计划开始/结束字段（必填） |
| `group` | 分组字段（如项目），可折叠 |
| `progress` | 进度字段，0~1 或 0~100 |
| `status` | 状态字段；含“延期/完成/进行中/风险”等词时自动着色 |
| `actualStart` / `actualEnd` | 实际起止；实际结束晚于计划结束判定延期（标红） |
| `showActual` | 是否绘制实际条，默认 true |

```json
{"id":"sc_gantt","type":"gantt","title":"项目里程碑排期","grid":{"x":0,"y":3,"w":12,"h":10},"query":{"dataset":"milestones","rows":{"fields":["phase","project_id","plan_start","plan_end","actual_start","actual_end","progress","status"],"pageSize":500}},"props":{"name":"phase","start":"plan_start","end":"plan_end","group":"project_id","progress":"progress","status":"status","actualStart":"actual_start","actualEnd":"actual_end"}}
```

### multi-table

在「添加控件 → 表格与排期 → 多维表格」选择主数据集、初始列和可选父子关系。选择「其他数据表」即可在同一控件中切换独立数据集。也可直接放入页面 `widgets` 或 `panel.props.widgets`（控件 ID 在工程中须唯一）。

**编辑源数据与调整视图不同。** 有管理权限时，双击明细格文字或空白处即可编辑，树形开关和拖动行号不触发编辑。按 Enter 或移开焦点保存，枚举选定即保存，Esc 取消。保存写回对应数据集，同页引用它的 KPI 随之更新。拖排、筛选和折叠只改变个人视图，不会改动源数据或 KPI 的统计口径。

**追加枚举选项。** 双击可编辑的 `enum` 单元格，在下拉菜单底部点击「＋ 新增选项」。输入名称后点击「添加并选中」，看板会将新选项追加到该列，并保存为当前单元格的值。已有同名选项不会重复添加。点击「取消」放弃新增。选项持久保存在看板中，所有引用同一数据集同一列的表格和视图共享，不会改动源文件。布尔列只能选择已有值。

连续单元格编辑逐笔校验、提交并记录审计，60 秒内共用首笔编辑前的整库快照。快照恢复会回到该批次之前，并不是单步撤销。

```json
{
  "id": "task_views", "type": "multi-table", "title": "任务清单",
  "grid": {"x":0,"y":3,"w":12,"h":9},
  "queries": {
    "main": {"dataset":"tasks","rows":{}},
    "risks": {"dataset":"risks","rows":{}}
  },
  "props": {
    "pageSize": 50,
    "tableNames": {"main":"项目任务分解","risks":"风险台账"},
    "columns": [{"field":"name","title":"任务","width":220},"owner",{"field":"status","pill":true},"plan_end"],
    "trees": {"main":{"idField":"id","parentField":"parent_id","labelField":"name"}},
    "defaultView": "all",
    "views": [
      {"id":"all","name":"全部任务"},
      {"id":"open","name":"未完成","columns":["name","plan_end","status"],
       "filters":[{"field":"status","op":"ne","value":"已完成"}],
       "sort":[{"field":"plan_end","dir":"asc"},{"field":"name","dir":"asc"}]}
    ]
  }
}
```

- 单表用 `query`，例如 `{"dataset":"tasks","rows":{}}`。多表改用 `queries`，不要同时保留 `query`。`queries.main` 是主表，`props.tableNames` 将**查询名**映射到页签标题，不按数据集 ID 匹配。`props.columns`、`views`、`defaultView` 和 `tree` 仅用于主表。`props.trees` 按查询名分别配置树，`trees.main` 优先于 `tree`，其他表未配置时平铺。
- 每张表用明细查询 `rows:{}`，展示页默认加载符合查询条件的全部明细，仍忽略旧的 `query.rows.pageSize` 和 `query.rows.page`；编辑器每张表最多预览 500 行。省略 `rows.fields` 可取全部业务列；指定时要包含所有候选列、视图筛选/排序字段及父子编号。隐藏列不等于权限控制。需要编辑时不要使用聚合、分组或后处理。
- `props.pageSize` 只控制前端显示，不限制读取量。默认每页 50 行，可选 `10`、`20`、`50`、`100`、`200` 或 `0`（全部）。前端先筛选、排序，再根据树的展开和折叠状态确定可见行，最后按可见行分页。用户可在表格页脚为每个个人视图单独调整每页行数。
- `columns` 指定初始可见列和顺序，可写字段名或 `{field,title,width,format,decimals,pill,statusMap,thresholds,hidden}`；不写时展示除 `_rid` 外的查询列。用户在「列设置」中勾选、上移或下移，至少保留一列。
- 浅色模式下表格采用白底和细网格。`enum` 字段自动显示为彩色标签，列上显式配置的 `statusMap` 优先于自动配色。标签仅用于展示，不改变字段值。
- `views` 可省略，默认生成「全部记录」。视图用唯一 `id`、`name`、有序 `columns` 字段名列表、`filters` 和 `sort` 定义；`defaultView` 为初始视图 ID。筛选按“且”组合，`op` 支持 `contains/notContains/eq/ne/gt/gte/lt/lte/empty/notEmpty`，空值判断无需 `value`。排序按数组优先级，`dir` 为 `asc/desc`。
- 点击列头打开菜单，选择「升序」「降序」「取消本列排序」或「本列筛选」。可在不同列上组合排序和筛选；取消本列排序不影响其他列的排序。
- 首次打开优先使用无筛选、无折叠的 `defaultView`，否则选取或创建全量视图。已有个人选择时恢复上次视图；「恢复全量」切回未筛选且展开的视图，保留原视图的筛选条件。工程查询条件与页面级筛选仍然生效。
- 拖动列头右边界调整列宽，双击右边界恢复该列默认宽度。列宽按个人视图分别保存在当前浏览器。拖动列头正文仍可调整列顺序。
- 拖动行号手动排行。树形表只能在同一父节点下拖排，不会改变父子关系；手动排行会清除当前视图的排序条件。
- 「新建视图」复制当前配置；下拉切换，「管理视图」可改名或删除。当前视图、列、条件、排序、手动行序和折叠状态自动保存至当前浏览器 `localStorage`，按看板、页面、控件、数据集和查询名隔离，不写回工程、不跨设备同步。浏览器无法保存时显示提示。
- 不配置 `tree` 即平铺。`idField` 应唯一且非空，`parentField` 为空表示根，`labelField` 隐藏或未指定时在首个可见列折叠。缺失/重复编号、父级缺失或有歧义、自引用均保留为顶层并标注，循环链断开一条边；父子列配置无效则提示并平铺。筛选保留命中项的祖先，排序只在同级间进行，筛选与未筛选时的折叠状态独立。

联动示例见 `examples/tree-board/pages/tasks.json`。受阻节点数统计 `tasks` 中所有 `status = 受阻` 的记录，包括阶段和任务，不含视图为显示层级而补出的非受阻祖先。将 `B-01-02` 从「受阻」改为「已完成」，受阻节点数从 2 降至 1，已完成节点数增加 1。切到「风险台账」将 `R01` 改为「已处理」，仅待处理风险数从 2 降至 1。

### table / rank-list

- `table`：`columns`（数组，元素用 `field` 指定列，支持 `title/format/width/pill/statusMap/thresholds`）、`pageSize`、`showTotal`、`sortable`。
- `rank-list`：`name`、`value`、`topN`（兼容别名 `top`）、`format`、`unit`。

```json
{"id":"tbl","type":"table","title":"停机明细","grid":{"x":0,"y":0,"w":12,"h":6},"query":{"dataset":"downtime","rows":{"fields":["date","line","reason","minutes"],"pageSize":50},"sort":[{"by":"minutes","dir":"desc"}]},"props":{"columns":[{"field":"date"},{"field":"line"},{"field":"reason"},{"field":"minutes","title":"停机分钟","thresholds":[{"gt":60,"status":"alarm"},{"gt":30,"status":"warn"},{"status":"run"}]}],"pageSize":10}}
```

### panel / text / header-info / filter-bar

- `panel`：`widgets` 为子控件数组（结构同普通控件）。
- `text`：`markdown` 支持受限 Markdown（标题、列表、加粗、表格、站内链接），不支持 HTML 与外链。
- `header-info`：`showClock/showShift/showUpdated`，默认均开启。
- `filter-bar`：无 props；配合页面 `filters` 使用。

## 通用 style 覆盖

```json
"style": {
  "background": "var(--fb-surface)",
  "border": "#CBD2DC",
  "titleAlign": "left",
  "padding": 12,
  "fontScale": 1.0,
  "echartsPatch": {"grid": {"left": 8}}
}
```

`background/border` 只接受颜色值（禁止 `url(...)`）；`echartsPatch` 深度合并进最终 ECharts option（JSON 值，不允许代码）。视觉基准见 `design.md`。
