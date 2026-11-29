package widgets

import "fmt"

var titles = map[string]string{"kpi": "指标卡", "kpi-group": "指标组", "gauge": "仪表盘", "progress": "进度条", "line": "折线图", "bar": "柱状图", "combo": "柱线组合", "pie": "饼图", "pareto": "柏拉图", "spc": "控制图", "heatmap": "热力图", "table": "数据表", "rank-list": "排行榜", "panel": "容器", "text": "文本说明", "header-info": "班次信息条", "filter-bar": "筛选栏"}

func All() []map[string]any {
	out := []map[string]any{}
	for k := range titles {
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
	return map[string]any{"type": k, "title": title, "propsSchema": map[string]any{"type": "object", "properties": map[string]any{"value": map[string]string{"type": "string", "title": "数值字段"}, "x": map[string]string{"type": "string", "title": "横轴字段"}, "unit": map[string]string{"type": "string", "title": "单位"}, "title": map[string]string{"type": "string", "title": "标题"}}}, "defaults": map[string]any{}, "example": map[string]any{"id": "example", "type": k, "title": title, "grid": map[string]int{"x": 0, "y": 0, "w": 6, "h": 4}, "props": map[string]string{"value": "v"}, "query": map[string]any{"dataset": "daily_output", "measures": []any{map[string]string{"agg": "count", "as": "v"}}}}}, nil
}
