package widgets

import (
	"fmt"
	"sort"
)

// 控件注册表：validate 通过 Get 判断控件类型是否存在；widgets 子命令/管理接口通过 Get/All 输出 propsSchema 与 example。
// propsSchema 使用 JSON Schema 子集：string/number/integer/boolean/enum/array/object；
// "x-advanced":true 表示管理端表单不渲染、需在「高级 JSON」里编辑（仍对 agent 可见）。

var titles = map[string]string{
	"kpi": "指标卡", "kpi-group": "指标组", "gauge": "仪表盘", "progress": "进度条", "line": "折线图", "bar": "柱状图",
	"combo": "柱线组合", "pie": "饼图", "pareto": "柏拉图", "spc": "控制图", "heatmap": "热力图", "table": "数据表",
	"rank-list": "排行榜", "panel": "容器", "text": "文本说明", "header-info": "班次信息条", "filter-bar": "筛选栏",
	"gantt": "甘特图", "radar": "雷达图",
	"multi-table": "多维表格",
}

// 展示顺序（All 输出稳定，便于 agent 与文档对照）
var order = []string{
	"kpi", "kpi-group", "gauge", "progress", "line", "bar", "combo", "pie", "pareto", "spc", "heatmap", "radar",
	"gantt", "table", "multi-table", "rank-list", "panel", "text", "header-info", "filter-bar",
}

type m = map[string]any

func str(title, desc string) m {
	o := m{"type": "string", "title": title}
	if desc != "" {
		o["description"] = desc
	}
	return o
}
func num(title, desc string) m {
	o := m{"type": "number", "title": title}
	if desc != "" {
		o["description"] = desc
	}
	return o
}
func integer(title, desc string) m {
	o := m{"type": "integer", "title": title}
	if desc != "" {
		o["description"] = desc
	}
	return o
}
func boolean(title, desc string) m {
	o := m{"type": "boolean", "title": title}
	if desc != "" {
		o["description"] = desc
	}
	return o
}
func enum(title string, values ...string) m {
	return m{"type": "string", "title": title, "enum": values}
}
func strs(title, desc string) m {
	o := m{"type": "array", "title": title, "items": m{"type": "string"}}
	if desc != "" {
		o["description"] = desc
	}
	return o
}
func adv(title, desc string, typ string) m {
	o := m{"type": typ, "title": title, "x-advanced": true}
	if desc != "" {
		o["description"] = desc
	}
	return o
}

const thresholdsDesc = `阈值数组，按序首个命中生效，例：[{"lt":0.95,"status":"alarm"},{"lt":0.98,"status":"warn"},{"status":"run"}]；status 取 run/warn/alarm/stop/info`

// 各类型的 props 定义
func propsOf(k string) m {
	p := m{}
	switch k {
	case "kpi":
		p["value"] = str("数值字段", "查询里度量的别名；不填则取第一行第一个数值列")
		p["unit"] = str("单位", "")
		p["format"] = enum("数值格式", "number", "int", "percent")
		p["decimals"] = integer("小数位", "")
		p["wan"] = boolean("万单位缩写", "大于 1 万时显示为“x.x 万”")
		p["target"] = num("目标值", "固定目标；也可用 queries.target 提供")
		p["targetField"] = str("目标字段", "queries.target 结果里的字段别名")
		p["compare"] = num("上期值", "提供后显示环比涨跌")
		p["lowerIsBetter"] = boolean("越低越好", "环比下降显示为绿色（如不良率）")
		p["trend"] = str("趋势线字段", "查询返回多行时，用该字段画迷你趋势线")
		p["thresholds"] = adv("状态阈值", thresholdsDesc, "array")
	case "kpi-group":
		p["items"] = adv("指标列表", `[{"value":"output","label":"今日产量","unit":"件","format":"percent","thresholds":[...]}]，value 为度量别名`, "array")
	case "gauge":
		p["value"] = str("数值字段", "度量别名")
		p["min"] = num("最小值", "")
		p["max"] = num("最大值", "比率类数据设为 1")
		p["format"] = enum("数值格式", "number", "int", "percent")
		p["decimals"] = integer("小数位", "")
		p["unit"] = str("单位", "")
		p["thresholds"] = adv("状态阈值", thresholdsDesc, "array")
	case "progress":
		p["label"] = str("名称字段", "")
		p["value"] = str("进度字段", "")
		p["target"] = str("目标字段", "不填则按 0~1 的比率处理")
		p["format"] = enum("数值格式", "number", "percent")
		p["unit"] = str("单位", "")
		p["thresholds"] = adv("状态阈值", thresholdsDesc, "array")
		p["items"] = adv("固定条目", `不使用查询时直接给出：[{"label":"A","value":0.6,"target":1}]`, "array")
	case "line":
		p["x"] = str("横轴字段", "")
		p["series"] = strs("系列字段", "度量别名，可多个")
		p["smooth"] = boolean("平滑曲线", "默认开启")
		p["area"] = boolean("面积填充", "同色低透明度面积")
		p["stack"] = boolean("堆叠", "")
		p["rightAxisFormat"] = enum("右轴格式", "number", "percent")
		p["targetLine"] = adv("目标线", `{"value":1000,"label":"目标"}`, "object")
	case "bar":
		p["x"] = str("分类字段", "")
		p["series"] = strs("系列字段", "度量别名，可多个")
		p["horizontal"] = boolean("横向条形", "")
		p["stack"] = boolean("堆叠", "")
		p["targetLine"] = adv("目标线", `{"value":1000,"label":"目标"}`, "object")
		p["seriesTypes"] = adv("系列类型覆盖", `{"rate":"line"}：把某个系列画成折线`, "object")
	case "combo":
		p["x"] = str("横轴字段", "")
		p["bars"] = strs("柱系列", "度量别名，使用左轴")
		p["lines"] = strs("线系列", "度量别名，使用右轴")
		p["rightAxisFormat"] = enum("右轴格式", "number", "percent")
	case "pie":
		p["name"] = str("分类字段", "")
		p["value"] = str("数值字段", "")
		p["donut"] = boolean("环形", "默认开启，中心显示合计")
		p["maxSlices"] = integer("最多扇区", "超出合并为“其他”，默认 6")
	case "pareto":
		p["name"] = str("类别字段", "")
		p["value"] = str("数量字段", "自动按降序排列并计算累计占比")
	case "spc":
		p["x"] = str("子组字段", "查询带 spc 后处理时可省略")
		p["mean"] = str("均值字段", "")
		p["ucl"] = str("上控制限字段", "")
		p["lcl"] = str("下控制限字段", "")
		p["cl"] = str("中心线字段", "")
	case "heatmap":
		p["x"] = str("横轴字段", "")
		p["y"] = str("纵轴字段", "")
		p["value"] = str("数值字段", "")
	case "radar":
		p["indicator"] = str("维度字段", "雷达图的各个轴，如“指标名称”")
		p["series"] = str("系列字段", "每个系列画一条轮廓，如“团队”；单系列可省略")
		p["value"] = str("数值字段", "度量别名")
		p["max"] = num("轴最大值", "不填则按数据自动取整")
	case "gantt":
		p["name"] = str("任务名称字段", "")
		p["start"] = str("计划开始字段", "日期列 YYYY-MM-DD")
		p["end"] = str("计划结束字段", "日期列 YYYY-MM-DD")
		p["group"] = str("分组字段", "按该字段分组并可折叠，如项目/团队")
		p["progress"] = str("进度字段", "0~1 或 0~100")
		p["status"] = str("状态字段", "含“延期/完成/进行中/风险”等词时自动着色")
		p["actualStart"] = str("实际开始字段", "提供后在计划条下方绘制实际条")
		p["actualEnd"] = str("实际结束字段", "晚于计划结束即判定延期（标红）")
		p["showActual"] = boolean("显示实际条", "默认开启")
	case "multi-table":
		pageSize := integer("每页行数", "仅控制前端显示，默认 50，0 表示全部；每个个人视图可单独调整")
		pageSize["enum"] = []int{10, 20, 50, 100, 200, 0}
		p["pageSize"] = pageSize
		p["tableNames"] = adv("表名", `查询名到显示标题的映射，例如 {"main":"项目任务","risks":"风险台账"}`, "object")
		p["trees"] = adv("分表树形关系", `按查询名配置，例如 {"main":{"idField":"id","parentField":"parent_id","labelField":"name"}}`, "object")
		p["columns"] = adv("主表初始列", `[{"field":"name","title":"任务","width":220}]，其他查询列可在个人视图中选用`, "array")
		p["tree"] = adv("主表树形关系", `{"idField":"id","parentField":"parent_id","labelField":"name"}`, "object")
		p["views"] = adv("主表预设视图", `[{"id":"open","name":"待办","columns":["name"],"filters":[{"field":"status","op":"eq","value":"待办"}],"sort":[{"field":"name","dir":"asc"}]}]`, "array")
		p["defaultView"] = str("主表默认视图 ID", "默认使用第一个视图")
	case "table":
		p["pageSize"] = integer("每页行数", "默认 20")
		p["sortable"] = boolean("允许点击表头排序", "默认开启")
		p["showTotal"] = boolean("显示合计行", "")
		p["columns"] = adv("列定义", `[{"field":"status","title":"状态","pill":true,"statusMap":{"延期":"alarm"},"format":"percent","width":120,"thresholds":[...]}]；pill 表示渲染为状态胶囊`, "array")
	case "rank-list":
		p["name"] = str("名称字段", "")
		p["value"] = str("数值字段", "")
		p["topN"] = integer("显示前 N 名", "默认 10；兼容别名 top")
		p["unit"] = str("单位", "")
		p["format"] = enum("数值格式", "number", "int", "percent")
	case "panel":
		p["widgets"] = adv("子控件", "子控件定义数组（结构同普通控件）", "array")
	case "text":
		p["markdown"] = str("文本内容", "支持受限 Markdown：标题、列表、加粗、表格、站内链接；不支持 HTML 与外链")
	case "header-info":
		p["showShift"] = boolean("显示班次", "默认开启")
		p["showClock"] = boolean("显示时钟", "默认开启")
		p["showUpdated"] = boolean("显示更新时间", "默认开启")
	}
	return p
}

func propsExample(k string) m {
	switch k {
	case "kpi":
		return m{"value": "v", "unit": "件"}
	case "kpi-group":
		return m{"items": []any{m{"value": "output", "label": "今日产量", "unit": "件"}, m{"value": "plan", "label": "计划产量", "unit": "件"}}}
	case "gauge":
		return m{"value": "yield", "min": 0, "max": 1, "format": "percent", "thresholds": []any{m{"lt": 0.95, "status": "alarm"}, m{"lt": 0.98, "status": "warn"}, m{"status": "run"}}}
	case "progress":
		return m{"label": "line", "value": "v", "target": "plan"}
	case "line":
		return m{"x": "date", "series": []string{"v"}, "smooth": true, "area": true}
	case "bar":
		return m{"x": "line", "series": []string{"v"}}
	case "combo":
		return m{"x": "date", "bars": []string{"output"}, "lines": []string{"yield"}, "rightAxisFormat": "percent"}
	case "pie":
		return m{"name": "line", "value": "v"}
	case "pareto":
		return m{"name": "reason", "value": "v"}
	case "spc":
		return m{"x": "x", "mean": "mean", "ucl": "ucl", "lcl": "lcl", "cl": "cl"}
	case "heatmap":
		return m{"x": "shift", "y": "line", "value": "v"}
	case "radar":
		return m{"indicator": "dim", "series": "team", "value": "v"}
	case "gantt":
		return m{"name": "name", "start": "plan_start", "end": "plan_end", "group": "project", "progress": "progress", "status": "status", "actualStart": "actual_start", "actualEnd": "actual_end"}
	case "multi-table":
		return m{"columns": []string{"name", "project", "status", "plan_end"}, "pageSize": 50}
	case "table":
		return m{"pageSize": 20, "showTotal": false}
	case "rank-list":
		return m{"name": "line", "value": "v", "topN": 10}
	case "text":
		return m{"markdown": "## 说明\n- 这里可以写交接事项"}
	case "header-info":
		return m{"showShift": true, "showClock": true}
	}
	return m{}
}

// 示例查询：与各控件 props 的字段别名一一对应，便于 agent 直接复制修改
func queryExample(k string) m {
	sumQty := m{"field": "qty", "agg": "sum", "as": "v"}
	switch k {
	case "kpi":
		return m{"dataset": "daily_output", "measures": []any{sumQty}}
	case "gauge":
		return m{"dataset": "daily_output", "measures": []any{m{"expr": "sum(good_qty)/nullif(sum(qty),0)", "as": "yield", "format": "percent"}}}
	case "kpi-group":
		return m{"dataset": "daily_output", "measures": []any{m{"field": "qty", "agg": "sum", "as": "output"}, m{"field": "plan_qty", "agg": "sum", "as": "plan"}}}
	case "progress":
		return m{"dataset": "daily_output", "dimensions": []any{m{"field": "line"}}, "measures": []any{sumQty, m{"field": "plan_qty", "agg": "sum", "as": "plan"}}}
	case "line":
		return m{"dataset": "daily_output", "dimensions": []any{m{"field": "date", "bucket": "day"}}, "measures": []any{sumQty}, "sort": []any{m{"by": "date", "dir": "asc"}}}
	case "bar", "pie", "rank-list":
		return m{"dataset": "daily_output", "dimensions": []any{m{"field": "line"}}, "measures": []any{sumQty}, "sort": []any{m{"by": "v", "dir": "desc"}}}
	case "combo":
		return m{"dataset": "daily_output", "dimensions": []any{m{"field": "date", "bucket": "day"}},
			"measures": []any{m{"field": "qty", "agg": "sum", "as": "output"}, m{"expr": "sum(good_qty)/nullif(sum(qty),0)", "as": "yield", "format": "percent"}}}
	case "pareto":
		return m{"dataset": "downtime", "dimensions": []any{m{"field": "reason"}}, "measures": []any{m{"agg": "count", "as": "v"}}, "sort": []any{m{"by": "v", "dir": "desc"}}}
	case "heatmap":
		return m{"dataset": "daily_output", "dimensions": []any{m{"field": "shift"}, m{"field": "line"}}, "measures": []any{sumQty}}
	case "radar":
		return m{"dataset": "team_scores", "dimensions": []any{m{"field": "team"}, m{"field": "dim"}}, "measures": []any{m{"field": "score", "agg": "avg", "as": "v"}}}
	case "gantt":
		return m{"dataset": "milestones", "rows": m{"fields": []string{"name", "project", "plan_start", "plan_end", "actual_start", "actual_end", "progress", "status"}, "page": 1, "pageSize": 500}}
	case "multi-table":
		return m{"dataset": "milestones", "rows": m{}}
	case "table":
		return m{"dataset": "daily_output", "rows": m{"fields": []string{"date", "line", "shift", "qty"}, "page": 1, "pageSize": 100}}
	case "spc":
		return m{"dataset": "measurements", "rows": m{"pageSize": 200}}
	}
	return nil
}

func defaultGrid(k string) m {
	switch k {
	case "kpi":
		return m{"x": 0, "y": 0, "w": 3, "h": 3}
	case "kpi-group", "table", "multi-table", "gantt", "filter-bar", "header-info":
		return m{"x": 0, "y": 0, "w": 12, "h": 6}
	case "gauge":
		return m{"x": 0, "y": 0, "w": 3, "h": 5}
	case "pie", "radar", "rank-list", "progress", "text":
		return m{"x": 0, "y": 0, "w": 4, "h": 6}
	}
	return m{"x": 0, "y": 0, "w": 6, "h": 6}
}

func All() []map[string]any {
	out := []map[string]any{}
	seen := map[string]bool{}
	for _, k := range order {
		if _, ok := titles[k]; ok {
			v, _ := Get(k)
			out = append(out, v)
			seen[k] = true
		}
	}
	// 兜底：titles 里新增但未列入 order 的类型也要输出
	rest := []string{}
	for k := range titles {
		if !seen[k] {
			rest = append(rest, k)
		}
	}
	sort.Strings(rest)
	for _, k := range rest {
		v, _ := Get(k)
		out = append(out, v)
	}
	return out
}

func Get(k string) (map[string]any, error) {
	title, ok := titles[k]
	if !ok {
		return nil, fmt.Errorf("未知控件 %s，请运行 widgets 查看可用控件", k)
	}
	grid := defaultGrid(k)
	if k == "header-info" {
		grid["h"] = 2
	}
	if k == "filter-bar" {
		grid["h"] = 2
	}
	example := m{"id": "example_" + underscore(k), "type": k, "title": title, "grid": grid, "props": propsExample(k)}
	if q := queryExample(k); q != nil {
		example["query"] = q
	}
	return map[string]any{
		"type":  k,
		"title": title,
		"propsSchema": m{
			"type":       "object",
			"properties": propsOf(k),
		},
		"defaults": m{"grid": grid},
		"example":  example,
	}, nil
}

// widget id 须匹配 ^[a-z][a-z0-9_]{0,39}$，类型名里的连字符换成下划线
func underscore(s string) string {
	b := []byte(s)
	for i, c := range b {
		if c == '-' {
			b[i] = '_'
		}
	}
	return string(b)
}
