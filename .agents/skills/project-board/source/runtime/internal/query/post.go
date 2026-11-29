package query

import (
	"fmt"
	"math"
	"sort"
	"strconv"
)

func number(v any) float64 { n, _ := strconv.ParseFloat(fmt.Sprint(v), 64); return n }
func text(m map[string]any, k, def string) string {
	v, _ := m[k].(string)
	if v == "" {
		return def
	}
	return v
}
func Post(r *Result, posts []map[string]any) error {
	for _, p := range posts {
		typ := text(p, "type", "")
		field := text(p, "measure", text(p, "field", "value"))
		as := text(p, "as", field+"_"+typ)
		total := 0.0
		for _, row := range r.Rows {
			total += number(row[field])
		}
		switch typ {
		case "percentOfTotal", "cumulative", "rank", "pareto", "mom", "yoy":
			if typ == "pareto" || typ == "rank" {
				sort.SliceStable(r.Rows, func(i, j int) bool { return number(r.Rows[i][field]) > number(r.Rows[j][field]) })
			}
			cum := 0.0
			rank := 1
			for i, row := range r.Rows {
				n := number(row[field])
				cum += n
				switch typ {
				case "percentOfTotal":
					if total != 0 {
						row[as] = n / total
					} else {
						row[as] = nil
					}
				case "cumulative":
					row[as] = cum
				case "pareto":
					if total != 0 {
						row[as] = cum / total
					} else {
						row[as] = nil
					}
				case "rank":
					if i > 0 && n != number(r.Rows[i-1][field]) {
						rank = i + 1
					}
					row[as] = rank
				case "mom", "yoy":
					prior := i - 1
					if typ == "yoy" {
						prior = -1
						dateKey := text(p, "dimension", text(p, "dateField", "date"))
						if row[dateKey] == nil {
							for _, c := range r.Columns {
								if c["type"] == "string" {
									dateKey = fmt.Sprint(c["key"])
									break
								}
							}
						}
						value := fmt.Sprint(row[dateKey])
						if len(value) >= 4 {
							if year, e := strconv.Atoi(value[:4]); e == nil {
								target := fmt.Sprintf("%04d", year-1) + value[4:]
								for j, rr := range r.Rows {
									if fmt.Sprint(rr[dateKey]) != target {
										continue
									}
									same := true
									for _, c := range r.Columns {
										k := fmt.Sprint(c["key"])
										if c["type"] == "string" && k != dateKey && fmt.Sprint(rr[k]) != fmt.Sprint(row[k]) {
											same = false
										}
									}
									if same {
										prior = j
										break
									}
								}
							}
						}
					}
					if prior >= 0 && prior < len(r.Rows) && number(r.Rows[prior][field]) != 0 {
						base := number(r.Rows[prior][field])
						row[as] = (n - base) / math.Abs(base)
					} else {
						row[as] = nil
					}
				}
			}
			r.Columns = append(r.Columns, map[string]any{"key": as, "title": as, "type": "number"})
		case "topN":
			n := int(number(p["n"]))
			if n <= 0 {
				n = 10
			}
			sort.SliceStable(r.Rows, func(i, j int) bool { return number(r.Rows[i][field]) > number(r.Rows[j][field]) })
			if len(r.Rows) > n {
				other := map[string]any{}
				for _, c := range r.Columns {
					k := fmt.Sprint(c["key"])
					if c["type"] == "number" {
						sum := 0.0
						for _, row := range r.Rows[n:] {
							sum += number(row[k])
						}
						other[k] = sum
					} else {
						other[k] = "其他"
					}
				}
				r.Rows = append(r.Rows[:n], other)
			}
		case "spc":
			if chart := text(p, "chart", "xbar-r"); chart != "xbar-r" {
				return fmt.Errorf("SPC 仅支持 xbar-r")
			}
			n := int(number(p["subgroupSize"]))
			a2 := []float64{0, 0, 1.880, 1.023, .729, .577, .483, .419, .373, .337, .308}
			d3 := []float64{0, 0, 0, 0, 0, 0, 0, .076, .136, .184, .223}
			d4 := []float64{0, 0, 3.267, 2.574, 2.282, 2.114, 2.004, 1.924, 1.864, 1.816, 1.777}
			d2 := []float64{0, 0, 1.128, 1.693, 2.059, 2.326, 2.534, 2.704, 2.847, 2.970, 3.078}
			if n < 2 || n > 10 {
				return fmt.Errorf("SPC subgroupSize 必须为 2 到 10")
			}
			groups := []map[string]any{}
			xbar, rbar := 0.0, 0.0
			for i := 0; i+n <= len(r.Rows); i += n {
				sum, min, max := 0.0, math.Inf(1), math.Inf(-1)
				for _, row := range r.Rows[i : i+n] {
					v := number(row[field])
					sum += v
					min = math.Min(min, v)
					max = math.Max(max, v)
				}
				mean, ran := sum/float64(n), max-min
				xbar += mean
				rbar += ran
				groups = append(groups, map[string]any{"group": len(groups) + 1, "mean": mean, "range": ran})
			}
			if len(groups) == 0 {
				return fmt.Errorf("SPC 数据不足一个完整子组")
			}
			xbar /= float64(len(groups))
			rbar /= float64(len(groups))
			ucl, lcl := xbar+a2[n]*rbar, xbar-a2[n]*rbar
			for _, g := range groups {
				g["CL"] = xbar
				g["UCL"] = ucl
				g["LCL"] = lcl
				g["rCL"] = rbar
				g["rUCL"] = d4[n] * rbar
				g["rLCL"] = d3[n] * rbar
				g["outOfControl"] = number(g["mean"]) > ucl || number(g["mean"]) < lcl || number(g["range"]) > d4[n]*rbar || number(g["range"]) < d3[n]*rbar
			}
			sigma := rbar / d2[n]
			meta := map[string]any{"CL": xbar, "UCL": ucl, "LCL": lcl, "rCL": rbar, "rUCL": d4[n] * rbar, "rLCL": d3[n] * rbar}
			usl, uok := p["usl"]
			lsl, lok := p["lsl"]
			if sigma > 0 && uok && lok {
				meta["Cp"] = (number(usl) - number(lsl)) / (6 * sigma)
				meta["Cpk"] = math.Min((number(usl)-xbar)/(3*sigma), (xbar-number(lsl))/(3*sigma))
			}
			r.Meta["spc"] = meta
			r.Rows = groups
			r.Columns = []map[string]any{}
			for _, k := range []string{"group", "mean", "range", "CL", "UCL", "LCL", "rCL", "rUCL", "rLCL", "outOfControl"} {
				r.Columns = append(r.Columns, map[string]any{"key": k, "title": k, "type": "number"})
			}
		default:
			return fmt.Errorf("不支持后处理 %s", typ)
		}
	}
	return nil
}
