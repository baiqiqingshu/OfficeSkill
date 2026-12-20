# 查询 DSL（query.md）

控件通过声明式查询取数，后端编译为参数化 SQL。**不能提交原始 SQL**。查询写在控件 `query`（单查询）或 `queries`（多查询）字段中。

## 聚合查询结构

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

| 字段 | 类型 | 说明 |
|---|---|---|
| `dataset` | string | 必填，数据集 id |
| `dimensions` | array | 分组维度：`{"field":"<列key>","bucket":"<可选>","as":"<输出名>","title":"中文"}` |
| `measures` | array | 度量：`{"field","agg","as"}` 或 `{"expr","as"}`，`as` 必填且唯一，props 通过 `as` 引用 |
| `filters` | array | 筛选条件 |
| `sort` | array | `[{"by":"<维度或度量 as>","dir":"asc|desc"}]` |
| `limit` | int | 结果行数上限（≤5000） |
| `post` | array | 后处理管道，按顺序执行 |
| `rows` | object | 明细模式（见下，与 dimensions/measures 二选一） |

## bucket（时间分桶）

`hour | shift | day | week | month | quarter | year`

- `shift` 依据 `board.json.settings.shifts`；跨零点班次归属开始日期。
- 周以周一为起点。
- 非时间维度不写 `bucket`。

## agg 聚合函数

`sum | avg | count | count_distinct | min | max`。`count` 可不带 `field`（行数）。

## expr 白名单表达式

`expr` 中允许：数值字面量、列引用、聚合函数（同上）、`nullif`、`coalesce`、`round`、`abs`、`+ - * /`、括号。其他任何标识符在 validate 时直接报错。

```json
{"expr":"sum(good_qty)/nullif(sum(qty),0)","as":"yield","format":"percent"}
{"expr":"round(avg(value),3)","as":"avg_v"}
```

度量可选字段：`title`（图例/表头中文名）、`format`（`number`/`percent`）。

## filters 全量 op

| op | value 形式 | 说明 |
|---|---|---|
| `eq` `ne` | 单值 | 等于 / 不等于 |
| `gt` `gte` `lt` `lte` | 单值 | 比较 |
| `in` `nin` | 数组或 `$filter.*` | 在/不在集合中 |
| `between` | `[起, 止]` | 闭区间 |
| `like` | 字符串（`%` 通配） | 模糊匹配 |
| `isnull` `notnull` | 无 value | 空值判断 |

## 变量

| 变量 | 含义 |
|---|---|
| `$today` | 今天（YYYY-MM-DD） |
| `$today-Nd` | N 天前，如 `$today-29d` |
| `$weekStart` | 本周一 |
| `$monthStart` | 本月 1 日 |
| `$yearStart` | 今年 1 月 1 日 |
| `$filter.<key>` | 页面筛选器当前值；筛选器为空时该条件**自动忽略**（不是查空） |

## post 后处理（Go 侧，按声明顺序执行）

| type | 参数 | 说明 |
|---|---|---|
| `percentOfTotal` | `measure` | 新增 `<as>_pct` 占比列 |
| `cumulative` | `measure`, `as`（可选） | 累计值 |
| `rank` | `measure`, `dir` | 排序并附名次 |
| `mom` | `measure`, `timeField` | 环比（按时间维度） |
| `yoy` | `measure`, `timeField` | 同比 |
| `pareto` | `measure` | 降序 + `<as>_pct` + 累计占比 `<as>_cum`（80% 线数据） |
| `topN` | `measure`, `n`, `otherLabel` | 前 N 名，其余合并为"其他" |
| `spc` | 见下 | SPC 计算 |

### spc 参数

```json
{"type":"spc","chart":"xbar-r","field":"value","subgroupSize":5,"usl":10.2,"lsl":9.8}
```

- `chart`：当前支持 `xbar-r`（均值-极差图）。
- `field`：测量值列 key；`subgroupSize`：子组大小（2–10，常量表内置 A2/D3/D4）。
- `usl`/`lsl`：规格上下限（可选，给了才计算 Cp/Cpk）。
- 返回：各子组均值 xbar、极差 r、CL/UCL/LCL、Cp/Cpk、超限点标记（供控件以报警色显示）。

## 明细模式

```json
{
  "dataset": "downtime",
  "rows": { "fields": ["date", "line", "reason", "minutes"], "page": 1, "pageSize": 50 },
  "filters": [{ "field": "date", "op": "between", "value": ["$today-29d", "$today"] }],
  "sort": [{ "by": "minutes", "dir": "desc" }]
}
```

- `fields` 指定返回列，省略或空数组会返回全部业务列和 `_rid`。普通明细 `page` 从 1 开始，`pageSize ≤ 500`。
- `multi-table` 展示查询是例外：`rows: {}` 即可读取全部匹配记录，忽略旧 `rows.page`、`rows.pageSize`，仍保留工程查询和页面筛选。控件 `props.pageSize` 只控制浏览器每页展示条数，不改变查询、筛选、排序或统计范围。服务端附带 `_rid` 定位编辑行。使用 `fields` 限定展示端可获取的字段；仅通过视图隐藏列不能保护数据。
- 适用控件：`table`（翻页明细）、导出。

## 限制

- 聚合结果最多 **5000 行**，超出用 `limit` 或细化筛选。
- 普通明细及管理端查询预览 `pageSize ≤ 500`。多维表格会将全部匹配记录传给浏览器，大数据集宜用查询条件限制业务范围。
- 单查询超时 **5 秒**。
- 浏览端 `/api/board/query` 只接受 `{widgetId, filters}`，不接受任意 DSL（防越权读明细）；agent 预览 DSL 用管理端接口。

## 多查询（queries）

一个控件可声明多个命名查询，例如实际值与目标值：

```json
"queries": {
  "main":   { "dataset": "daily_output", "measures": [{"field":"qty","agg":"sum","as":"v"}] },
  "target": { "dataset": "daily_output", "measures": [{"field":"plan_qty","agg":"sum","as":"v"}] }
}
```

查询结果对象：`{columns:[{key,title,format}], rows:[[...] 或 {col:val}], meta:{}}`（自定义控件拿到的 `data` 即此结构；多查询时为 `{main:{...}, target:{...}}`）。
