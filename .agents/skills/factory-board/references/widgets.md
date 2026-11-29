# 内置控件清单（widgets.md）

> 运行时请以 `bin\asina_fb.exe widgets`（清单）与 `bin\asina_fb.exe widgets <type>`（props 说明 + 最小示例）输出为准，本文是设计基线，两者不一致时以命令输出为准。

## 控件总表

| 分类 | type | 名称 | 优先级 | 要点 |
|---|---|---|---|---|
| 指标 | `kpi` | 指标卡 | P1 | 数值、单位、对比目标/上期、迷你趋势线、阈值着色 |
| 指标 | `kpi-group` | 指标组 | P1 | 多指标横排 |
| 指标 | `gauge` | 仪表盘 | P1 | OEE、达成率；分段阈值 |
| 指标 | `progress` | 进度条 | P1 | 计划达成；多行 |
| 图表 | `line` | 折线/面积 | P1 | 多系列、目标线、标记点 |
| 图表 | `bar` | 柱状/条形 | P1 | 分组、堆叠、横向、目标线 |
| 图表 | `combo` | 柱线组合 | P1 | 双轴（产量 + 良率） |
| 图表 | `pie` | 饼图/环形 | P1 | ≤6 类，其余合并"其他" |
| 图表 | `pareto` | 柏拉图 | P1 | 不良/停机原因，80% 线 |
| 图表 | `spc` | SPC 控制图 | P1* | X̄-R；超限点报警色；Cp/Cpk |
| 图表 | `heatmap` | 热力图 | P1* | 工位×小时、班次×日期 |
| 图表 | `histogram` | 直方图 | P2 | 规格上下限线 |
| 图表 | `scatter` | 散点 | P2 | |
| 图表 | `status-timeline` | 设备状态时间线 | P2 | 运行/待机/停机/报警色带 |
| 表格 | `table` | 数据表 | P1 | 排序、分页、条件格式、合计行 |
| 表格 | `pivot` | 透视表 | P2 | 行/列/值可切换，小计 |
| 表格 | `rank-list` | 排行榜 | P1 | TopN + 内嵌条形 |
| 面板 | `panel` | 容器 | P1 | 标题栏、内嵌子控件 |
| 面板 | `text` | 文本说明 | P1 | 受限 Markdown（无 HTML、无外链） |
| 面板 | `header-info` | 班次信息条 | P1 | 当前班次、时钟、更新时间 |
| 面板 | `filter-bar` | 筛选栏 | P1 | 页面级筛选器展示 |
| 面板 | `andon-grid` | 安灯矩阵 | P2 | 工位/设备状态方格 |
| 面板 | `image` | 图片 | P2 | 仅载荷内素材 `/assets/...` |

\* spc/heatmap 在后端 post 处理与控件渲染上按 P1 实现；其余 P2 控件第二批交付。若 `widgets` 命令中不存在某类型，说明该版本未实现，请改用已实现的控件或自定义控件。

## P1 控件 props 说明与最小示例

查询字段（`dimensions/measures/filters` 等）见 `query.md`；下列 `measures`/`dimensions` 的 `as` 值即 props 中引用的列名。

### kpi 指标卡

| prop | 类型 | 默认 | 说明 |
|---|---|---|---|
| `value` | string | — | 度量 as 名（必填） |
| `unit` | string | "" | 单位文字 |
| `format` | string | auto | `number`/`percent` |
| `compare` | string | — | 对比度量 as 名（目标或上期） |
| `compareLabel` | string | "目标" | 对比项标签 |
| `trend` | string[] | — | 迷你趋势线数据列名（查询返回多行时） |
| `thresholds` | array | — | 阈值着色（见 spec.md） |

```json
{
  "id": "kpi_today", "type": "kpi", "title": "今日产量",
  "grid": {"x":0,"y":0,"w":3,"h":3},
  "query": {"dataset":"daily_output",
    "measures":[{"field":"qty","agg":"sum","as":"v"}],
    "filters":[{"field":"date","op":"eq","value":"$today"}]},
  "props": {"value":"v","unit":"件"}
}
```

### kpi-group 指标组

| prop | 类型 | 默认 | 说明 |
|---|---|---|---|
| `items` | array | — | `[{"value":"<as>","label":"产量","unit":"件","format":"number","thresholds":[...]}]` |

```json
{
  "id":"kpi_g","type":"kpi-group","title":"今日核心指标","grid":{"x":0,"y":0,"w":12,"h":3},
  "query":{"dataset":"daily_output",
    "measures":[{"field":"qty","agg":"sum","as":"output"},
                {"field":"plan_qty","agg":"sum","as":"plan"},
                {"expr":"sum(good_qty)/nullif(sum(qty),0)","as":"yield","format":"percent"}],
    "filters":[{"field":"date","op":"eq","value":"$today"}]},
  "props":{"items":[
    {"value":"output","label":"产量","unit":"件"},
    {"value":"plan","label":"计划","unit":"件"},
    {"value":"yield","label":"良率","format":"percent",
     "thresholds":[{"lt":0.95,"status":"alarm"},{"lt":0.98,"status":"warn"},{"status":"run"}]}
  ]}
}
```

### gauge 仪表盘

| prop | 类型 | 默认 | 说明 |
|---|---|---|---|
| `value` | string | — | 度量 as 名（0–1 或 0–100，见 `format`） |
| `min`/`max` | number | 0/1 | 量程 |
| `format` | string | percent | `percent`/`number` |
| `unit` | string | "" | |
| `thresholds` | array | — | 分段着色 |

```json
{
  "id":"oee","type":"gauge","title":"OEE","grid":{"x":0,"y":0,"w":4,"h":4},
  "query":{"dataset":"equip_oee",
    "measures":[{"expr":"avg(oee)","as":"oee"}],
    "filters":[{"field":"date","op":"eq","value":"$today"}]},
  "props":{"value":"oee","format":"percent",
    "thresholds":[{"lt":0.6,"status":"alarm"},{"lt":0.85,"status":"warn"},{"status":"run"}]}
}
```

### progress 进度条

| prop | 类型 | 默认 | 说明 |
|---|---|---|---|
| `label` | string | — | 行标签列（维度 as 名） |
| `value` | string | — | 数值列（已达成） |
| `target` | string | — | 目标列；达成率 = value/target |
| `thresholds` | array | — | 按达成率着色 |

```json
{
  "id":"plan_prog","type":"progress","title":"计划达成","grid":{"x":0,"y":0,"w":6,"h":4},
  "query":{"dataset":"daily_output","dimensions":[{"field":"line"}],
    "measures":[{"field":"qty","agg":"sum","as":"done"},{"field":"plan_qty","agg":"sum","as":"plan"}],
    "filters":[{"field":"date","op":"eq","value":"$today"}]},
  "props":{"label":"line","value":"done","target":"plan"}
}
```

### line 折线/面积

| prop | 类型 | 默认 | 说明 |
|---|---|---|---|
| `x` | string | — | x 轴维度 as 名 |
| `series` | string[] | — | 系列度量 as 名 |
| `area` | bool | false | 面积填充 |
| `target` | string | — | 目标线度量 as 名（用 `queries` 第二查询或常量） |

```json
{
  "id":"rate_trend","type":"line","title":"批次合格率","grid":{"x":0,"y":0,"w":8,"h":5},
  "query":{"dataset":"lot_quality","dimensions":[{"field":"date","bucket":"day"}],
    "measures":[{"expr":"sum(good_qty)/nullif(sum(qty),0)","as":"rate","title":"合格率","format":"percent"}]},
  "props":{"x":"date","series":["rate"]}
}
```

### bar 柱状/条形

| prop | 类型 | 默认 | 说明 |
|---|---|---|---|
| `x` | string | — | 维度 as 名 |
| `series` | string[] | — | 度量 as 名 |
| `stack` | bool | false | 堆叠 |
| `horizontal` | bool | false | 横向条形 |

```json
{
  "id":"shift_bar","type":"bar","title":"班次产量","grid":{"x":0,"y":0,"w":6,"h":5},
  "query":{"dataset":"daily_output","dimensions":[{"field":"shift"},{"field":"line"}],
    "measures":[{"field":"qty","agg":"sum","as":"output"}],
    "filters":[{"field":"date","op":"between","value":["$today-6d","$today"]}]},
  "props":{"x":"shift","series":["output"]}
}
```

### combo 柱线组合

| prop | 类型 | 默认 | 说明 |
|---|---|---|---|
| `x` | string | — | x 轴维度 as 名 |
| `bars` | string[] | — | 柱状系列 |
| `lines` | string[] | — | 折线系列（右轴） |
| `rightAxisFormat` | string | number | `percent`/`number` |

```json
{
  "id":"trend","type":"combo","title":"产量与良率","grid":{"x":0,"y":0,"w":12,"h":6},
  "query":{"dataset":"daily_output","dimensions":[{"field":"date","bucket":"day"}],
    "measures":[{"field":"qty","agg":"sum","as":"output","title":"产量"},
                {"expr":"sum(good_qty)/nullif(sum(qty),0)","as":"yield","title":"良率","format":"percent"}]},
  "props":{"x":"date","bars":["output"],"lines":["yield"],"rightAxisFormat":"percent"}
}
```

### pie 饼图

| prop | 类型 | 默认 | 说明 |
|---|---|---|---|
| `name` | string | — | 类别维度 as 名 |
| `value` | string | — | 度量 as 名 |
| `donut` | bool | true | 环形 |

### pareto 柏拉图

| prop | 类型 | 默认 | 说明 |
|---|---|---|---|
| `name` | string | — | 原因维度 as 名 |
| `value` | string | — | 频次/时长度量 as 名 |
| `lineFormat` | string | percent | 累计占比轴格式 |

查询可带 `post:[{"type":"pareto","measure":"<value as>"}]`（控件默认也会做降序+累计占比）。

```json
{
  "id":"defect_pareto","type":"pareto","title":"不良原因柏拉图","grid":{"x":0,"y":0,"w":7,"h":6},
  "query":{"dataset":"defects","dimensions":[{"field":"reason"}],
    "measures":[{"field":"qty","agg":"sum","as":"cnt"}],
    "post":[{"type":"pareto","measure":"cnt"}]},
  "props":{"name":"reason","value":"cnt"}
}
```

### spc SPC 控制图

查询中配 `post` `{type:"spc",chart:"xbar-r",field:"<测量列>",subgroupSize:5,usl,lsl}`，返回各子组均值/极差、CL/UCL/LCL、Cp/Cpk、超限点。

```json
{
  "id":"spc_xbarr","type":"spc","title":"关键尺寸 X̄-R","grid":{"x":0,"y":0,"w":12,"h":7},
  "query":{"dataset":"measurements","dimensions":[{"field":"subgroup"}],
    "measures":[{"field":"value","agg":"avg","as":"value"}],
    "post":[{"type":"spc","chart":"xbar-r","field":"value","subgroupSize":5,"usl":10.2,"lsl":9.8}]},
  "props":{"usl":10.2,"lsl":9.8}
}
```

### heatmap 热力图

| prop | 类型 | 默认 | 说明 |
|---|---|---|---|
| `x` / `y` | string | — | 两个维度 as 名 |
| `value` | string | — | 度量 as 名 |
| `colorFormat` | string | number | `number`/`percent` |

```json
{
  "id":"hm","type":"heatmap","title":"工位×小时产量","grid":{"x":0,"y":0,"w":8,"h":5},
  "query":{"dataset":"station_output","dimensions":[{"field":"hour"},{"field":"station"}],
    "measures":[{"field":"qty","agg":"sum","as":"qty"}]},
  "props":{"x":"hour","y":"station","value":"qty"}
}
```

### table 数据表

| prop | 类型 | 默认 | 说明 |
|---|---|---|---|
| `columns` | array | 全部 | `[{"key":"<as 或明细列>","title":"中文","format":"number","width":120,"thresholds":[...]}]` |
| `showTotal` | bool | false | 合计行 |
| `pageSize` | int | 20 | 每页行数 |
| `sortBy` | string | — | 默认排序列 |

明细查询（`rows` 模式）或聚合查询都可用。

```json
{
  "id":"tbl","type":"table","title":"停机明细","grid":{"x":0,"y":0,"w":12,"h":6},
  "query":{"dataset":"downtime","rows":{"fields":["date","line","reason","minutes"],"pageSize":50},
    "sort":[{"by":"minutes","dir":"desc"}]},
  "props":{"columns":[
    {"key":"date"},{"key":"line"},{"key":"reason"},
    {"key":"minutes","title":"停机分钟","thresholds":[{"gt":60,"status":"alarm"},{"gt":30,"status":"warn"},{"status":"run"}]}
  ],"pageSize":10}
}
```

### rank-list 排行榜

| prop | 类型 | 默认 | 说明 |
|---|---|---|---|
| `name` | string | — | 名称维度 as 名 |
| `value` | string | — | 度量 as 名 |
| `top` | int | 10 | 显示条数 |

```json
{
  "id":"top_line","type":"rank-list","title":"产线产量排行","grid":{"x":0,"y":0,"w":4,"h":5},
  "query":{"dataset":"daily_output","dimensions":[{"field":"line"}],
    "measures":[{"field":"qty","agg":"sum","as":"output"}],
    "post":[{"type":"rank","measure":"output","dir":"desc"}]},
  "props":{"name":"line","value":"output","top":5}
}
```

### panel / text / header-info / filter-bar

- `panel`：`{"title":"分组标题"}`，作为视觉分组容器（不占查询）。
- `text`：`{"markdown":"受限 Markdown 文本"}`，禁止 HTML 与外链。
- `header-info`：无 props，显示当前班次、时钟、数据更新时间；一般放页面第一行 `w:12,h:1`。
- `filter-bar`：可视化页面 filters；通常配合 `pages/*.json` 的 `filters` 声明使用。

## 通用 style 覆盖

```json
"style": {
  "background": "var(--fb-surface)", "border": true, "titleAlign": "left",
  "padding": 12, "fontScale": 1.0, "accent": "#5B8DB8",
  "palette": ["#4A6A8A","#7A8B99"],
  "echartsPatch": { "grid": { "left": 8 } }
}
```

`echartsPatch` 深度合并进最终 ECharts option（JSON 值，不允许代码）。视觉基准见 `design.md`。
