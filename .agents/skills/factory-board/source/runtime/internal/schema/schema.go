package schema

import (
	"factoryboard/internal/spec"
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

type Issue struct {
	Row    int    `json:"row"`
	Field  string `json:"field"`
	Value  any    `json:"value,omitempty"`
	Reason string `json:"reason"`
}

var patterns sync.Map

func pattern(expr string) (*regexp.Regexp, error) {
	if r, ok := patterns.Load(expr); ok {
		return r.(*regexp.Regexp), nil
	}
	r, e := regexp.Compile(expr)
	if e == nil {
		patterns.Store(expr, r)
	}
	return r, e
}
func Half(s string) string {
	return strings.Map(func(r rune) rune {
		if r == 0x3000 {
			return ' '
		}
		if r >= 0xff01 && r <= 0xff5e {
			return r - 0xfee0
		}
		return r
	}, strings.TrimSpace(s))
}
func Value(c spec.Column, v any) (any, error) {
	if v == nil || strings.TrimSpace(fmt.Sprint(v)) == "" {
		if c.Rules.Default != nil {
			v = c.Rules.Default
		} else if c.Rules.Required {
			return nil, fmt.Errorf("必填项不能为空")
		} else {
			return nil, nil
		}
	}
	text := fmt.Sprint(v)
	if f, ok := v.(float64); ok {
		text = strconv.FormatFloat(f, 'f', -1, 64)
	}
	raw := strings.TrimSpace(text)
	s := raw
	if c.Type != "string" {
		s = Half(raw)
	}
	var out any = s
	switch c.Type {
	case "int", "number":
		clean := strings.ReplaceAll(s, ",", "")
		if c.Type == "int" {
			if i, e := strconv.ParseInt(clean, 10, 64); e == nil {
				if c.Rules.Min != nil && float64(i) < *c.Rules.Min {
					return nil, fmt.Errorf("不能小于 %v", *c.Rules.Min)
				}
				if c.Rules.Max != nil && float64(i) > *c.Rules.Max {
					return nil, fmt.Errorf("不能大于 %v", *c.Rules.Max)
				}
				out = i
				break
			}
		}
		n, e := strconv.ParseFloat(clean, 64)
		if e != nil || math.IsNaN(n) || math.IsInf(n, 0) || strings.ContainsAny(clean, "xXpP_") {
			return nil, fmt.Errorf("请填写有效数字")
		}
		if c.Type == "int" && math.Trunc(n) != n {
			return nil, fmt.Errorf("整数列不能填写小数")
		}
		if c.Type == "int" && (n < -9223372036854775808.0 || n >= 9223372036854775808.0) {
			return nil, fmt.Errorf("整数超过 64 位范围，请改用文本列保存长编号")
		}
		if c.Rules.Min != nil && n < *c.Rules.Min {
			return nil, fmt.Errorf("不能小于 %v", *c.Rules.Min)
		}
		if c.Rules.Max != nil && n > *c.Rules.Max {
			return nil, fmt.Errorf("不能大于 %v", *c.Rules.Max)
		}
		if c.Type == "int" {
			out = int64(n)
		} else {
			out = n
		}
	case "bool":
		switch strings.ToLower(s) {
		case "是", "true", "1", "y":
			out = int64(1)
		case "否", "false", "0", "n":
			out = int64(0)
		default:
			return nil, fmt.Errorf("请填写 是/否、true/false、1/0 或 Y/N")
		}
	case "date", "datetime":
		var t time.Time
		ok := false
		for _, layout := range []string{"2006-01-02 15:04:05", "2006-01-02 15:04", "2006-01-02T15:04:05", "2006-01-02T15:04", "2006-01-02T15:04:05Z07:00", "2006/1/2 15:04:05", "2006/1/2 15:04", "2006-1-2", "2006/1/2", "2006.1.2", "2006年1月2日", "1/2/06", "01-02-06"} {
			if tt, e := time.ParseInLocation(layout, s, time.Local); e == nil {
				t = tt
				ok = true
				break
			}
		}
		if !ok {
			if n, e := strconv.ParseFloat(s, 64); e == nil && n > 0 && n < 2958466 {
				days := math.Floor(n)
				secs := int(math.Round((n - days) * 86400))
				t = time.Date(1899, 12, 30, 0, 0, 0, 0, time.UTC).AddDate(0, 0, int(days)).Add(time.Duration(secs) * time.Second)
				ok = true
			}
		}
		if !ok {
			return nil, fmt.Errorf("日期无法识别，请使用 2026-11-28 格式")
		}
		if c.Type == "date" {
			out = t.Format("2006-01-02")
		} else {
			out = t.Format("2006-01-02 15:04:05")
		}
	case "enum":
		found := false
		for _, item := range c.Rules.Enum {
			if s == item || raw == item || (c.Rules.CaseInsensitive && (strings.EqualFold(s, item) || strings.EqualFold(raw, item))) {
				out = item
				found = true
				break
			}
		}
		if !found {
			return nil, fmt.Errorf("请从以下值选择：%s", strings.Join(c.Rules.Enum, "、"))
		}
	}
	if c.Rules.MaxLength > 0 && utf8.RuneCountInString(s) > c.Rules.MaxLength {
		return nil, fmt.Errorf("长度不能超过 %d 个字符", c.Rules.MaxLength)
	}
	if c.Rules.Pattern != "" {
		r, e := pattern(c.Rules.Pattern)
		if e != nil {
			return nil, e
		}
		if !r.MatchString(s) {
			return nil, fmt.Errorf("不符合格式规则 %s", c.Rules.Pattern)
		}
	}
	return out, nil
}
func Rows(d spec.Dataset, rows []map[string]any) ([]map[string]any, []Issue) {
	out := make([]map[string]any, 0, len(rows))
	var issues []Issue
	seen := map[string]bool{}
	for i, row := range rows {
		r := map[string]any{}
		if id, ok := row["_rid"]; ok {
			r["_rid"] = id
		}
		for _, c := range d.Columns {
			v, e := Value(c, row[c.Key])
			if e != nil {
				issues = append(issues, Issue{i + 1, c.Key, row[c.Key], e.Error()})
			}
			r[c.Key] = v
		}
		for k := range row {
			if k != "_rid" {
				if _, ok := d.Column(k); !ok {
					issues = append(issues, Issue{i + 1, k, nil, "未知列，请使用 schema 中的 key"})
				}
			}
		}
		sets := [][]string{}
		if len(d.PrimaryKey) > 0 {
			sets = append(sets, d.PrimaryKey)
		}
		for _, c := range d.Columns {
			if c.Rules.Unique {
				sets = append(sets, []string{c.Key})
			}
		}
		for j, keys := range sets {
			parts := []string{fmt.Sprint(j)}
			skip := false
			for _, k := range keys {
				if r[k] == nil {
					skip = true
				}
				parts = append(parts, fmt.Sprintf("%T:%v", r[k], r[k]))
			}
			sig := strings.Join(parts, "\x00")
			if !skip && seen[sig] {
				issues = append(issues, Issue{i + 1, strings.Join(keys, ","), nil, "文件内唯一键重复"})
			}
			seen[sig] = true
		}
		out = append(out, r)
	}
	return out, issues
}
