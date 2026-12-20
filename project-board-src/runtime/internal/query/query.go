package query

import (
	"context"
	"encoding/json"
	"projectboard/internal/spec"
	"projectboard/internal/store"
	"fmt"
	"strconv"
	"strings"
	"time"
)

type Dimension struct {
	Field  string `json:"field"`
	Bucket string `json:"bucket,omitempty"`
}
type Measure struct {
	Field  string `json:"field,omitempty"`
	Agg    string `json:"agg,omitempty"`
	Expr   string `json:"expr,omitempty"`
	As     string `json:"as"`
	Title  string `json:"title,omitempty"`
	Format string `json:"format,omitempty"`
}
type Filter struct {
	Field string `json:"field"`
	Op    string `json:"op"`
	Value any    `json:"value"`
}
type Sort struct {
	By  string `json:"by"`
	Dir string `json:"dir"`
}
type RowMode struct {
	Fields   []string `json:"fields"`
	Page     int      `json:"page"`
	PageSize int      `json:"pageSize"`
}
type Query struct {
	Dataset    string           `json:"dataset"`
	Dimensions []Dimension      `json:"dimensions,omitempty"`
	Measures   []Measure        `json:"measures,omitempty"`
	Filters    []Filter         `json:"filters,omitempty"`
	Sort       []Sort           `json:"sort,omitempty"`
	Limit      int              `json:"limit,omitempty"`
	Rows       *RowMode         `json:"rows,omitempty"`
	Post       []map[string]any `json:"post,omitempty"`
	multiTable bool
}

// 仅多维表格的明细由前端分页；通用明细 API 仍限制返回行数。
func (q Query) ForWidget(kind string) Query {
	q.multiTable = kind == "multi-table" && q.Rows != nil
	return q
}
type Result struct {
	Columns []map[string]any `json:"columns"`
	Rows    []map[string]any `json:"rows"`
	Meta    map[string]any   `json:"meta"`
}

func variable(v any, filters map[string]any) (any, bool, error) {
	if a, ok := v.([]any); ok {
		out := []any{}
		for _, x := range a {
			z, skip, e := variable(x, filters)
			if e != nil || skip {
				return nil, skip, e
			}
			out = append(out, z)
		}
		return out, false, nil
	}
	s, ok := v.(string)
	if !ok || !strings.HasPrefix(s, "$") {
		return v, false, nil
	}
	now := time.Now()
	switch {
	case strings.HasPrefix(s, "$filter."):
		x := filters[strings.TrimPrefix(s, "$filter.")]
		return x, x == nil || x == "", nil
	case s == "$today":
	case strings.HasPrefix(s, "$today-") && strings.HasSuffix(s, "d"):
		n, e := strconv.Atoi(strings.TrimSuffix(strings.TrimPrefix(s, "$today-"), "d"))
		if e != nil {
			return nil, false, e
		}
		now = now.AddDate(0, 0, -n)
	case s == "$weekStart":
		n := (int(now.Weekday()) + 6) % 7
		now = now.AddDate(0, 0, -n)
	case s == "$monthStart":
		now = time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, now.Location())
	case s == "$yearStart":
		now = time.Date(now.Year(), 1, 1, 0, 0, 0, 0, now.Location())
	default:
		return nil, false, fmt.Errorf("未知变量 %s", s)
	}
	return now.Format("2006-01-02"), false, nil
}
func Compile(q Query, p *spec.Project, filters map[string]any) (string, []any, []map[string]any, error) {
	d, e := p.Dataset(q.Dataset)
	if e != nil {
		return "", nil, nil, e
	}
	col := func(k string) (string, error) {
		if k == "_rid" {
			return `"_rid"`, nil
		}
		if _, ok := d.Column(k); !ok {
			return "", fmt.Errorf("数据集 %s 不存在列 %s，请核对字段", d.ID, k)
		}
		return spec.Quote(k), nil
	}
	selects := []string{}
	groups := []string{}
	columns := []map[string]any{}
	aliases := map[string]bool{}
	args := []any{}
	add := func(k, title, typ string) {
		columns = append(columns, map[string]any{"key": k, "title": title, "type": typ})
		aliases[k] = true
	}
	if q.Rows != nil {
		fields := q.Rows.Fields
		if len(fields) == 0 {
			fields = []string{"_rid"}
			for _, c := range d.Columns {
				fields = append(fields, c.Key)
			}
		}
		if q.multiTable {
			selects = append(selects, `"_rid"`)
			add("_rid", "_rid", "int")
			for _, post := range q.Post {
				if post["as"] == "_rid" {
					return "", nil, nil, fmt.Errorf("后处理不能覆盖行标识 _rid")
				}
			}
		}
		for _, k := range fields {
			if q.multiTable && k == "_rid" {
				continue
			}
			s, e := col(k)
			if e != nil {
				return "", nil, nil, e
			}
			selects = append(selects, s)
			c, ok := d.Column(k)
			if !ok {
				add(k, k, "string")
			} else if q.multiTable {
				add(k, c.Title, c.Type)
				if len(c.Rules.Enum) > 0 || c.Type == "bool" {
					rules := map[string]any{"required": c.Rules.Required}
					if len(c.Rules.Enum) > 0 {
						rules["enum"] = c.Rules.Enum
					}
					columns[len(columns)-1]["rules"] = rules
				}
			} else {
				add(k, c.Title, "string")
			}
		}
	} else {
		for _, dim := range q.Dimensions {
			s, e := col(dim.Field)
			if e != nil {
				return "", nil, nil, e
			}
			switch dim.Bucket {
			case "":
			case "hour":
				s = "strftime('%Y-%m-%d %H:00'," + s + ")"
			case "day":
				s = "date(" + s + ")"
			case "week":
				s = "date(" + s + ", '-6 days', 'weekday 1')"
			case "month":
				s = "strftime('%Y-%m'," + s + ")"
			case "quarter":
				s = "strftime('%Y'," + s + ") || '-Q' || ((cast(strftime('%m'," + s + ") as integer)+2)/3)"
			case "year":
				s = "strftime('%Y'," + s + ")"
			case "shift":
				raw, _ := json.Marshal(p.Board.Settings["shifts"])
				var shifts []spec.Shift
				json.Unmarshal(raw, &shifts)
				if len(shifts) == 0 {
					return "", nil, nil, fmt.Errorf("shift 分桶需要 settings.shifts 班次定义")
				}
				expr := "CASE "
				for _, sh := range shifts {
					startAt, startErr := time.Parse("15:04", sh.Start)
					endAt, endErr := time.Parse("15:04", sh.End)
					if startErr != nil || endErr != nil {
						return "", nil, nil, fmt.Errorf("班次起止时间请使用 HH:MM")
					}
					sh.Start, sh.End = startAt.Format("15:04"), endAt.Format("15:04")
					cond := "time(" + s + ") >= ? AND time(" + s + ") < ?"
					date := "date(" + s + ")"
					if sh.Start >= sh.End {
						cond = "(time(" + s + ") >= ? OR time(" + s + ") < ?)"
						date = "date(" + s + ", CASE WHEN time(" + s + ") < '" + sh.End + ":00' THEN '-1 day' ELSE '+0 day' END)"
					}
					expr += "WHEN " + cond + " THEN " + date + " || ' ' || ? "
					args = append(args, sh.Start+":00", sh.End+":00", sh.Name)
				}
				s = expr + "ELSE date(" + s + ") END"
			default:
				return "", nil, nil, fmt.Errorf("不支持分桶 %s", dim.Bucket)
			}
			selects = append(selects, s+" AS "+spec.Quote(dim.Field))
			groups = append(groups, strconv.Itoa(len(selects)))
			title := dim.Field
			if c, ok := d.Column(dim.Field); ok {
				title = c.Title
			}
			add(dim.Field, title, "string")
		}
		for _, m := range q.Measures {
			if !spec.Ident.MatchString(m.As) || aliases[m.As] {
				return "", nil, nil, fmt.Errorf("度量别名 %s 非法或重复", m.As)
			}
			var s string
			if m.Expr != "" {
				s, e = Expr(m.Expr, d)
			} else {
				field := "*"
				if m.Field == "" && m.Agg != "count" {
					return "", nil, nil, fmt.Errorf("度量 %s 的 %s 聚合必须指定 field", m.As, m.Agg)
				}
				if m.Field != "" {
					field, e = col(m.Field)
				}
				switch m.Agg {
				case "sum", "avg", "min", "max", "count":
					s = m.Agg + "(" + field + ")"
				case "count_distinct":
					s = "count(DISTINCT " + field + ")"
				default:
					e = fmt.Errorf("聚合函数 %s 不支持", m.Agg)
				}
			}
			if e != nil {
				return "", nil, nil, e
			}
			selects = append(selects, s+" AS "+spec.Quote(m.As))
			title := m.Title
			if title == "" {
				title = m.As
			}
			add(m.As, title, "number")
		}
	}
	if len(selects) == 0 {
		return "", nil, nil, fmt.Errorf("查询请填写 dimensions、measures 或 rows")
	}
	wheres := []string{}
	for _, f := range q.Filters {
		s, e := col(f.Field)
		if e != nil {
			return "", nil, nil, e
		}
		v, skip, e := variable(f.Value, filters)
		if e != nil {
			return "", nil, nil, e
		}
		if skip {
			continue
		}
		switch f.Op {
		case "isnull":
			wheres = append(wheres, s+" IS NULL")
		case "notnull":
			wheres = append(wheres, s+" IS NOT NULL")
		case "in", "nin", "between":
			a, ok := v.([]any)
			if !ok {
				a = []any{v}
			}
			if f.Op == "between" {
				if len(a) != 2 {
					return "", nil, nil, fmt.Errorf("between 必须提供两个值")
				}
				wheres = append(wheres, s+" BETWEEN ? AND ?")
				args = append(args, a...)
			} else {
				if len(a) == 0 {
					if f.Op == "in" {
						wheres = append(wheres, "0=1")
					}
					continue
				}
				op := " IN "
				if f.Op == "nin" {
					op = " NOT IN "
				}
				wheres = append(wheres, s+op+"("+strings.TrimRight(strings.Repeat("?,", len(a)), ",")+")")
				args = append(args, a...)
			}
		default:
			ops := map[string]string{"eq": "=", "ne": "<>", "gt": ">", "gte": ">=", "lt": "<", "lte": "<=", "like": "LIKE"}
			op, ok := ops[f.Op]
			if !ok {
				return "", nil, nil, fmt.Errorf("筛选操作 %s 不支持", f.Op)
			}
			wheres = append(wheres, s+" "+op+" ?")
			args = append(args, v)
		}
	}
	sql := "SELECT " + strings.Join(selects, ",") + " FROM " + spec.Quote("ds_"+d.ID)
	if len(wheres) > 0 {
		sql += " WHERE " + strings.Join(wheres, " AND ")
	}
	if len(groups) > 0 && q.Rows == nil {
		sql += " GROUP BY " + strings.Join(groups, ",")
	}
	order := []string{}
	for _, sort := range q.Sort {
		if !aliases[sort.By] {
			return "", nil, nil, fmt.Errorf("排序字段 %s 不在结果中", sort.By)
		}
		dir := strings.ToUpper(sort.Dir)
		if dir == "" {
			dir = "ASC"
		}
		if dir != "ASC" && dir != "DESC" {
			return "", nil, nil, fmt.Errorf("排序方向请选择 asc/desc")
		}
		key := `"_rid"`
		if sort.By != "_rid" {
			key = spec.Quote(sort.By)
		}
		order = append(order, key+" "+dir)
	}
	if len(order) > 0 {
		sql += " ORDER BY " + strings.Join(order, ",")
	}
	if q.multiTable {
		return sql, args, columns, nil
	}
	limit := q.Limit
	if limit <= 0 || limit > 5000 {
		limit = 5000
	}
	offset := 0
	if q.Rows != nil {
		limit = q.Rows.PageSize
		if limit <= 0 {
			limit = 50
		}
		if limit > 500 {
			limit = 500
		}
		page := q.Rows.Page
		if page < 1 {
			page = 1
		}
		offset = (page - 1) * limit
	}
	sql += " LIMIT ? OFFSET ?"
	args = append(args, limit, offset)
	return sql, args, columns, nil
}
func Run(ctx context.Context, s *store.Store, p *spec.Project, q Query, filters map[string]any) (Result, error) {
	result := Result{Rows: []map[string]any{}, Meta: map[string]any{}}
	sql, args, cols, e := Compile(q, p, filters)
	if e != nil {
		return result, e
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	rows, e := s.DB.QueryContext(ctx, sql, args...)
	if e != nil {
		return result, e
	}
	result.Rows, e = store.ReadRows(rows)
	rows.Close()
	result.Columns = cols
	if e == nil {
		e = Post(&result, q.Post)
	}
	result.Meta["count"] = len(result.Rows)
	if q.multiTable && e == nil {
		result.Meta["total"] = len(result.Rows)
		result.Meta["page"] = 1
		result.Meta["pageSize"] = len(result.Rows)
	} else if q.Rows != nil && e == nil {
		cut := strings.LastIndex(sql, " LIMIT ? OFFSET ?")
		if cut >= 0 {
			var total int64
			e = s.DB.QueryRowContext(ctx, "SELECT count(*) FROM ("+sql[:cut]+")", args[:len(args)-2]...).Scan(&total)
			result.Meta["total"] = total
			result.Meta["page"] = q.Rows.Page
			result.Meta["pageSize"] = q.Rows.PageSize
		}
	}
	return result, e
}
