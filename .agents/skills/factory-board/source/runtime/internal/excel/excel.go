package excel

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"factoryboard/internal/schema"
	"factoryboard/internal/spec"
	"fmt"
	"github.com/xuri/excelize/v2"
	"io"
	"strconv"
	"strings"
	"time"
)

func SchemaHash(d spec.Dataset) string {
	b, _ := json.Marshal(d.Columns)
	h := sha256.Sum256(b)
	return hex.EncodeToString(h[:])
}
func Template(board string, d spec.Dataset, rows []map[string]any) (*excelize.File, error) {
	f := excelize.NewFile()
	f.SetSheetName("Sheet1", "数据")
	f.NewSheet("_lists")
	f.NewSheet("_meta")
	f.SetCellValue("数据", "A1", "_rid")
	f.SetColVisible("数据", "A", false)
	f.SetPanes("数据", &excelize.Panes{Freeze: true, YSplit: 1, TopLeftCell: "A2", ActivePane: "bottomLeft"})
	header, _ := f.NewStyle(&excelize.Style{Font: &excelize.Font{Bold: true}, Fill: excelize.Fill{Type: "pattern", Color: []string{"E8ECEF"}, Pattern: 1}})
	required, _ := f.NewStyle(&excelize.Style{Font: &excelize.Font{Bold: true}, Fill: excelize.Fill{Type: "pattern", Color: []string{"FFF0C2"}, Pattern: 1}})
	for i, c := range d.Columns {
		col, _ := excelize.ColumnNumberToName(i + 2)
		cell := col + "1"
		f.SetCellValue("数据", cell, c.Title)
		style := header
		if c.Rules.Required {
			style = required
		}
		f.SetCellStyle("数据", cell, cell, style)
		f.AddComment("数据", excelize.Comment{Cell: cell, Author: "看板", Text: fmt.Sprintf("字段：%s\n类型：%s\n规则：%s", c.Key, c.Type, stringJSON(c.Rules))})
		width := 18.0
		if n, ok := c.Display["width"].(float64); ok && n > 0 {
			width = n
		}
		f.SetColWidth("数据", col, col, width)
		format := 0
		switch c.Type {
		case "date":
			format = 14
		case "datetime":
			format = 22
		case "int":
			format = 3
		case "number":
			format = 4
		}
		if format > 0 {
			st, _ := f.NewStyle(&excelize.Style{NumFmt: format})
			f.SetCellStyle("数据", col+"2", col+"100001", st)
		}
		dv := excelize.NewDataValidation(true)
		dv.SetSqref(col + "2:" + col + "100001")
		has := true
		switch {
		case len(c.Rules.Enum) > 0:
			listcol, _ := excelize.ColumnNumberToName(i + 1)
			for j, v := range c.Rules.Enum {
				f.SetCellValue("_lists", listcol+strconv.Itoa(j+1), v)
			}
			name := "enum_" + c.Key
			f.SetDefinedName(&excelize.DefinedName{Name: name, RefersTo: "'_lists'!$" + listcol + "$1:$" + listcol + "$" + strconv.Itoa(len(c.Rules.Enum))})
			dv.SetSqrefDropList("=" + name)
		case c.Type == "int" || c.Type == "number":
			lo, hi := -1e15, 1e15
			if c.Rules.Min != nil {
				lo = *c.Rules.Min
			}
			if c.Rules.Max != nil {
				hi = *c.Rules.Max
			}
			typ := excelize.DataValidationTypeDecimal
			if c.Type == "int" {
				typ = excelize.DataValidationTypeWhole
			}
			dv.SetRange(lo, hi, typ, excelize.DataValidationOperatorBetween)
		case c.Type == "date":
			dv.SetRange(1, 2958465, excelize.DataValidationTypeDate, excelize.DataValidationOperatorBetween)
		case c.Rules.MaxLength > 0:
			dv.SetRange(0, c.Rules.MaxLength, excelize.DataValidationTypeTextLength, excelize.DataValidationOperatorBetween)
		default:
			has = false
		}
		if has {
			dv.SetError(excelize.DataValidationErrorStyleStop, "数据不合规", "请根据表头批注填写")
			f.AddDataValidation("数据", dv)
		}
	}
	for i, row := range rows {
		r := i + 2
		if v := row["_rid"]; v != nil {
			f.SetCellValue("数据", "A"+strconv.Itoa(r), v)
		}
		for j, c := range d.Columns {
			cell, _ := excelize.CoordinatesToCellName(j+2, r)
			f.SetCellValue("数据", cell, row[c.Key])
		}
	}
	meta := [][]any{{"boardId", board}, {"datasetId", d.ID}, {"schemaHash", SchemaHash(d)}, {"exportedAt", time.Now().Format(time.RFC3339)}, {"fbVersion", "1.0.0"}}
	for i, r := range meta {
		f.SetSheetRow("_meta", "A"+strconv.Itoa(i+1), &r)
	}
	for i, c := range d.Columns {
		r := []any{i + 2, c.Key}
		f.SetSheetRow("_meta", "D"+strconv.Itoa(i+1), &r)
	}
	f.SetSheetVisible("_lists", false)
	f.SetSheetVisible("_meta", false)
	if protect, ok := d.Excel["protectHeader"].(bool); ok && protect {
		unlocked, _ := f.NewStyle(&excelize.Style{Protection: &excelize.Protection{Locked: false}})
		end, _ := excelize.ColumnNumberToName(len(d.Columns) + 1)
		f.SetCellStyle("数据", "A2", end+"100001", unlocked)
		f.ProtectSheet("数据", &excelize.SheetProtectionOptions{InsertRows: true, DeleteRows: true, Sort: true, AutoFilter: true})
	}
	return f, nil
}
func stringJSON(v any) string { b, _ := json.Marshal(v); return string(b) }

type Import struct {
	Rows     []map[string]any `json:"rows,omitempty"`
	Errors   []schema.Issue   `json:"errors"`
	Warnings []string         `json:"warnings"`
	Original []byte           `json:"-"`
	Dataset  string           `json:"datasetId"`
	Mode     string           `json:"mode"`
	Cells    map[string]int   `json:"-"`
}

func Parse(reader io.Reader, d spec.Dataset) (*Import, error) {
	b, e := io.ReadAll(io.LimitReader(reader, 50<<20+1))
	if e != nil {
		return nil, e
	}
	if len(b) > 50<<20 {
		return nil, fmt.Errorf("文件超过 50MB，请拆分后上传")
	}
	f, e := excelize.OpenReader(bytes.NewReader(b))
	if e != nil {
		return nil, fmt.Errorf("无法打开 Excel，请上传有效 .xlsx 文件：%w", e)
	}
	defer f.Close()
	r := &Import{Original: b, Dataset: d.ID, Cells: map[string]int{}, Errors: []schema.Issue{}, Warnings: []string{}}
	if idx, _ := f.GetSheetIndex("数据"); idx < 0 {
		return nil, fmt.Errorf("缺少“数据”工作表，请先下载模板")
	}
	id, _ := f.GetCellValue("_meta", "B2")
	hash, _ := f.GetCellValue("_meta", "B3")
	if id != "" && id != d.ID {
		return nil, fmt.Errorf("模板属于数据集 %s，请使用 %s 的模板", id, d.ID)
	}
	if id == "" || hash != SchemaHash(d) {
		r.Warnings = append(r.Warnings, "模板版本不同或缺少元信息，已按中文标题映射列")
	}
	merges, _ := f.GetMergeCells("数据")
	for _, m := range merges {
		_, row, _ := excelize.CellNameToCoordinates(m.GetStartAxis())
		r.Errors = append(r.Errors, schema.Issue{Row: row, Field: m.GetStartAxis(), Reason: "禁止合并单元格：" + m.GetStartAxis() + ":" + m.GetEndAxis()})
	}
	all, e := f.GetRows("数据", excelize.Options{RawCellValue: true})
	if e != nil {
		return nil, e
	}
	if len(all) == 0 {
		return nil, fmt.Errorf("数据工作表为空，请保留模板表头")
	}
	mapping := map[int]string{}
	seen := map[string]bool{}
	for i, title := range all[0] {
		title = strings.TrimSpace(title)
		key := ""
		if title == "_rid" {
			key = "_rid"
		}
		for _, c := range d.Columns {
			if title == c.Title || title == c.Key {
				key = c.Key
			}
		}
		if key == "" {
			r.Warnings = append(r.Warnings, "忽略未知列："+title)
			continue
		}
		if seen[key] {
			r.Errors = append(r.Errors, schema.Issue{Row: 1, Field: key, Reason: "重复表头"})
		}
		seen[key] = true
		mapping[i] = key
		r.Cells[key] = i + 1
	}
	for _, c := range d.Columns {
		if c.Rules.Required && !seen[c.Key] {
			r.Errors = append(r.Errors, schema.Issue{Row: 1, Field: c.Key, Reason: "缺少必填列"})
		}
	}
	raw := []map[string]any{}
	lineNumbers := []int{}
	for i, values := range all[1:] {
		if i >= 100000 {
			return nil, fmt.Errorf("单次导入最多 10 万行，请拆分文件")
		}
		row := map[string]any{}
		empty := true
		for j, key := range mapping {
			cell, _ := excelize.CoordinatesToCellName(j+1, i+2)
			v := ""
			if j < len(values) {
				v = values[j]
			}
			formula, _ := f.GetCellFormula("数据", cell)
			if formula != "" && v == "" {
				r.Errors = append(r.Errors, schema.Issue{Row: i + 2, Field: key, Reason: "公式缺少缓存值，请在 Excel 或 WPS 中打开并保存后重试"})
			}
			if strings.TrimSpace(v) != "" {
				empty = false
			}
			if key == "_rid" {
				if v != "" {
					n, err := strconv.ParseInt(v, 10, 64)
					if err != nil {
						r.Errors = append(r.Errors, schema.Issue{Row: i + 2, Field: key, Reason: "内部行号必须为整数"})
					} else {
						row[key] = n
					}
				}
			} else {
				row[key] = v
			}
		}
		if !empty {
			raw = append(raw, row)
			lineNumbers = append(lineNumbers, i+2)
		}
	}
	clean, issues := schema.Rows(d, raw)
	for _, issue := range issues {
		issue.Row = lineNumbers[issue.Row-1]
		r.Errors = append(r.Errors, issue)
	}
	r.Rows = clean
	return r, nil
}
func Report(r *Import) (*excelize.File, error) {
	f, e := excelize.OpenReader(bytes.NewReader(r.Original))
	if e != nil {
		return nil, e
	}
	f.NewSheet("错误清单")
	head := []any{"行号", "字段", "原值", "原因"}
	f.SetSheetRow("错误清单", "A1", &head)
	style, _ := f.NewStyle(&excelize.Style{Fill: excelize.Fill{Type: "pattern", Color: []string{"FFD7D7"}, Pattern: 1}})
	for i, issue := range r.Errors {
		row := []any{issue.Row, issue.Field, issue.Value, issue.Reason}
		f.SetSheetRow("错误清单", "A"+strconv.Itoa(i+2), &row)
		{
			col := r.Cells[issue.Field]
			rownum := issue.Row
			if col == 0 {
				if cc, rr, e := excelize.CellNameToCoordinates(issue.Field); e == nil {
					col = cc
					rownum = rr
				} else {
					col = 1
				}
			}
			if rownum < 1 {
				rownum = 1
			}
			cell, _ := excelize.CoordinatesToCellName(col, rownum)
			f.SetCellStyle("数据", cell, cell, style)
			f.DeleteComment("数据", cell)
			f.AddComment("数据", excelize.Comment{Cell: cell, Author: "看板校验", Text: issue.Reason})
		}
	}
	return f, nil
}
func ExportResult(columns []map[string]any, rows []map[string]any) *excelize.File {
	f := excelize.NewFile()
	f.SetSheetName("Sheet1", "查询结果")
	for i, c := range columns {
		cell, _ := excelize.CoordinatesToCellName(i+1, 1)
		f.SetCellValue("查询结果", cell, c["title"])
		for j, r := range rows {
			cell, _ = excelize.CoordinatesToCellName(i+1, j+2)
			f.SetCellValue("查询结果", cell, r[fmt.Sprint(c["key"])])
		}
	}
	return f
}
