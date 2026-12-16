package spec

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"math"
	"regexp"
	"unicode/utf8"
)

//go:embed schemas.json
var SchemaJSON []byte
var definitions map[string]map[string]any

func init() {
	if e := json.Unmarshal(SchemaJSON, &definitions); e != nil {
		panic(e)
	}
}

// ValidateJSON 实现工程内置 Schema 所使用的标准关键字，不加载网络引用。
func ValidateJSON(name string, b []byte) error {
	var v any
	if e := json.Unmarshal(b, &v); e != nil {
		return e
	}
	def, ok := definitions[name]
	if !ok {
		return fmt.Errorf("未知工程类型 %s", name)
	}
	return checkSchema(name, v, def)
}
func checkSchema(path string, v any, def map[string]any) error {
	if ref, ok := def["$ref"].(string); ok {
		return checkSchema(path, v, definitions[ref])
	}
	kind, _ := def["type"].(string)
	valid := true
	switch kind {
	case "object":
		_, valid = v.(map[string]any)
	case "array":
		_, valid = v.([]any)
	case "string":
		_, valid = v.(string)
	case "boolean":
		_, valid = v.(bool)
	case "number", "integer":
		n, ok := v.(float64)
		valid = ok && (kind != "integer" || math.Trunc(n) == n)
	}
	if !valid {
		return fmt.Errorf("%s：类型不正确，应为 %s", path, kind)
	}
	if options, ok := def["enum"].([]any); ok {
		matched := false
		for _, opt := range options {
			matched = matched || fmt.Sprint(opt) == fmt.Sprint(v)
		}
		if !matched {
			return fmt.Errorf("%s：取值不在允许清单 %v 中", path, options)
		}
	}
	switch x := v.(type) {
	case map[string]any:
		if required, ok := def["required"].([]any); ok {
			for _, k := range required {
				if _, ok := x[fmt.Sprint(k)]; !ok {
					return fmt.Errorf("%s：缺少必填字段 %v", path, k)
				}
			}
		}
		if props, ok := def["properties"].(map[string]any); ok {
			for k, raw := range props {
				if value, exists := x[k]; exists {
					if e := checkSchema(path+"."+k, value, raw.(map[string]any)); e != nil {
						return e
					}
				}
			}
		}
	case []any:
		if min, ok := def["minItems"].(float64); ok && len(x) < int(min) {
			return fmt.Errorf("%s：至少需要 %d 项", path, int(min))
		}
		if item, ok := def["items"].(map[string]any); ok {
			for i, value := range x {
				if e := checkSchema(fmt.Sprintf("%s[%d]", path, i), value, item); e != nil {
					return e
				}
			}
		}
	case string:
		if min, ok := def["minLength"].(float64); ok && utf8.RuneCountInString(x) < int(min) {
			return fmt.Errorf("%s：内容不能为空", path)
		}
		if pattern, ok := def["pattern"].(string); ok && !regexp.MustCompile(pattern).MatchString(x) {
			return fmt.Errorf("%s：命名不合法，请使用小写字母、数字和下划线", path)
		}
	case float64:
		if min, ok := def["minimum"].(float64); ok && x < min {
			return fmt.Errorf("%s：不能小于 %v", path, min)
		}
		if max, ok := def["maximum"].(float64); ok && x > max {
			return fmt.Errorf("%s：不能大于 %v", path, max)
		}
	}
	return nil
}
