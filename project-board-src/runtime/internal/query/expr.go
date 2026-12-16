package query

import (
	"projectboard/internal/spec"
	"fmt"
	"strconv"
	"strings"
	"unicode"
)

type parser struct {
	s   string
	i   int
	tok string
	d   spec.Dataset
	dep int
}

func (p *parser) next() {
	for p.i < len(p.s) && unicode.IsSpace(rune(p.s[p.i])) {
		p.i++
	}
	start := p.i
	if start == len(p.s) {
		p.tok = ""
		return
	}
	c := p.s[p.i]
	p.i++
	if c >= '0' && c <= '9' || c == '.' {
		for p.i < len(p.s) && (p.s[p.i] >= '0' && p.s[p.i] <= '9' || p.s[p.i] == '.') {
			p.i++
		}
	} else if c >= 'a' && c <= 'z' || c == '_' {
		for p.i < len(p.s) && (p.s[p.i] >= 'a' && p.s[p.i] <= 'z' || p.s[p.i] >= '0' && p.s[p.i] <= '9' || p.s[p.i] == '_') {
			p.i++
		}
	}
	p.tok = p.s[start:p.i]
}
func Expr(s string, d spec.Dataset) (string, error) {
	p := parser{s: s, d: d}
	p.next()
	v, e := p.parse(0)
	if e == nil && p.tok != "" {
		e = fmt.Errorf("表达式含非法符号 %s", p.tok)
	}
	return v, e
}
func (p *parser) parse(min int) (string, error) {
	p.dep++
	defer func() { p.dep-- }()
	if p.dep > 64 {
		return "", fmt.Errorf("表达式嵌套过深")
	}
	t := p.tok
	p.next()
	var left string
	switch {
	case t == "":
		return "", fmt.Errorf("表达式不完整")
	case t == "-" || t == "+":
		v, e := p.parse(30)
		if e != nil {
			return "", e
		}
		left = "(" + t + v + ")"
	case t == "(":
		v, e := p.parse(0)
		if e != nil {
			return "", e
		}
		if p.tok != ")" {
			return "", fmt.Errorf("表达式缺少右括号")
		}
		p.next()
		left = "(" + v + ")"
	case t == "*":
		return "", fmt.Errorf("星号仅可用于 count(*)")
	default:
		if _, e := strconv.ParseFloat(t, 64); e == nil && (t[0] >= '0' && t[0] <= '9' || t[0] == '.') {
			left = t
		} else if p.tok == "(" {
			allowed := map[string]bool{"sum": true, "avg": true, "count": true, "count_distinct": true, "min": true, "max": true, "nullif": true, "coalesce": true, "round": true, "abs": true}
			if !allowed[t] {
				return "", fmt.Errorf("表达式不允许函数 %s", t)
			}
			p.next()
			args := []string{}
			if t == "count" && p.tok == "*" {
				args = append(args, "*")
				p.next()
			} else if p.tok != ")" {
				for {
					v, e := p.parse(0)
					if e != nil {
						return "", e
					}
					args = append(args, v)
					if p.tok != "," {
						break
					}
					p.next()
				}
			}
			if p.tok != ")" {
				return "", fmt.Errorf("函数 %s 缺少右括号", t)
			}
			p.next()
			validArgs := len(args) == 1
			switch t {
			case "nullif":
				validArgs = len(args) == 2
			case "coalesce":
				validArgs = len(args) >= 2
			case "round":
				validArgs = len(args) == 1 || len(args) == 2
			}
			if !validArgs {
				return "", fmt.Errorf("函数 %s 参数个数不正确", t)
			}
			if t == "count_distinct" {
				t = "count"
				if len(args) != 1 {
					return "", fmt.Errorf("count_distinct 需要一个参数")
				}
				args[0] = "DISTINCT " + args[0]
			}
			left = t + "(" + strings.Join(args, ",") + ")"
		} else {
			if _, ok := p.d.Column(t); !ok {
				return "", fmt.Errorf("表达式引用不存在的列 %s（数据集 %s），请核对列 key", t, p.d.ID)
			}
			left = spec.Quote(t)
		}
	}
	for {
		op := p.tok
		prec := 0
		if op == "+" || op == "-" {
			prec = 10
		}
		if op == "*" || op == "/" {
			prec = 20
		}
		if prec == 0 || prec < min {
			break
		}
		p.next()
		right, e := p.parse(prec + 1)
		if e != nil {
			return "", e
		}
		if op == "/" {
			left = "(1.0*" + left + "/" + right + ")"
		} else {
			left = "(" + left + op + right + ")"
		}
	}
	return left, nil
}
