package excel

import (
	"factoryboard/internal/spec"
	"fmt"
	"github.com/xuri/excelize/v2"
	"strconv"
	"strings"
	"time"
)

type Item struct {
	Dataset spec.Dataset
	Sheet   string
	Rows    []map[string]any
}
type CellIssue struct {
	Dataset string `json:"dataset"`
	Sheet   string `json:"sheet"`
	Row     int    `json:"row"`
	Field   string `json:"field"`
	Key     string `json:"key,omitempty"`
	Value   any    `json:"value,omitempty"`
	Reason  string `json:"reason"`
	Col     int    `json:"-"`
}
type SheetResult struct {
	Dataset spec.Dataset
	Sheet   string
	Rows    []map[string]any
}
type Multi struct {
	Sheets   []SheetResult
	Issues   []CellIssue
	Warnings []string
}

// SheetName 生成合法且唯一的工作表名（不超过 31 字符，不含 []:*?/\ ，不以下划线开头）。
func SheetName(title, fallback string, used map[string]bool) string {
	clean := strings.Map(func(r rune) rune {
		if strings.ContainsRune(`:/\?*[]`, r) || r < 32 {
			return '_'
		}
		return r
	}, strings.TrimSpace(title))
	clean = strings.Trim(clean, "'_ ")
	if clean == "" {
		clean = fallback
	}
	name := func(base string, n int) string {
		suffix := ""
		if n > 1 {
			suffix = "_" + strconv.Itoa(n)
		}
		r := []rune(base)
		if len(r) > 31-len([]rune(suffix)) {
			r = r[:31-len([]rune(suffix))]
		}
		return string(r) + suffix
	}
	for n := 1; ; n++ {
		candidate := name(clean, n)
		if !used[strings.ToLower(candidate)] {
			used[strings.ToLower(candidate)] = true
			return candidate
		}
	}
}

func MultiTemplate(board, session string, items []Item) (*excelize.File, error) {
	if len(items) == 0 {
		return nil, fmt.Errorf("没有可导出的数据集")
	}
	f := excelize.NewFile()
	f.NewSheet("_lists")
	f.NewSheet("_meta")
	listCol := 0
	for i, it := range items {
		if i == 0 {
			if e := f.SetSheetName("Sheet1", it.Sheet); e != nil {
				return nil, e
			}
		} else if _, e := f.NewSheet(it.Sheet); e != nil {
			return nil, e
		}
		fillSheet(f, it.Sheet, "enum_"+it.Dataset.ID+"_", it.Dataset, it.Rows, &listCol)
	}
	meta := [][]any{{"boardId", board}, {"type", "quick-edit"}, {"session", session}, {"exportedAt", time.Now().Format(time.RFC3339)}, {}, {"sheet", "datasetId", "schemaHash"}}
	for _, it := range items {
		meta = append(meta, []any{it.Sheet, it.Dataset.ID, SchemaHash(it.Dataset)})
	}
	for i, r := range meta {
		f.SetSheetRow("_meta", "A"+strconv.Itoa(i+1), &r)
	}
	f.SetSheetVisible("_lists", false)
	f.SetSheetVisible("_meta", false)
	f.SetActiveSheet(0)
	return f, nil
}

// ParseMulti 严格校验多工作表快速编辑文件。items 提供每个工作表对应的数据集。
func ParseMulti(b []byte, board string, items []Item) (*Multi, error) {
	if len(b) > MaxFileBytes {
		return nil, fmt.Errorf("文件超过 50MB，请拆分后重试")
	}
	f, e := openBook(b)
	if e != nil {
		return nil, fmt.Errorf("无法打开 Excel 文件，可能仍在保存或已损坏：%w", e)
	}
	defer f.Close()
	out := &Multi{}
	if id, _ := f.GetCellValue("_meta", "B1"); id != "" && id != board {
		out.Issues = append(out.Issues, CellIssue{Sheet: "_meta", Reason: "文件不属于当前看板（" + id + "）"})
	}
	known := map[string]bool{}
	for _, it := range items {
		known[it.Sheet] = true
	}
	for _, name := range f.GetSheetList() {
		if !known[name] && !strings.HasPrefix(name, "_") {
			out.Issues = append(out.Issues, CellIssue{Sheet: name, Reason: "未知工作表，请删除或改回原名后保存"})
		}
	}
	for _, it := range items {
		if idx, _ := f.GetSheetIndex(it.Sheet); idx < 0 {
			out.Issues = append(out.Issues, CellIssue{Dataset: it.Dataset.ID, Sheet: it.Sheet, Reason: "缺少工作表，请勿删除或重命名"})
			continue
		}
		imp, e := parseSheet(f, it.Sheet, it.Dataset, true)
		if e != nil {
			out.Issues = append(out.Issues, CellIssue{Dataset: it.Dataset.ID, Sheet: it.Sheet, Reason: e.Error()})
			continue
		}
		for _, is := range imp.Errors {
			out.Issues = append(out.Issues, cellIssue(it, imp, is.Row, is.Field, is.Value, is.Reason))
		}
		out.Warnings = append(out.Warnings, imp.Warnings...)
		out.Sheets = append(out.Sheets, SheetResult{Dataset: it.Dataset, Sheet: it.Sheet, Rows: imp.Rows})
	}
	return out, nil
}
func cellIssue(it Item, imp *Import, row int, field string, value any, reason string) CellIssue {
	ci := CellIssue{Dataset: it.Dataset.ID, Sheet: it.Sheet, Row: row, Field: field, Value: value, Reason: reason}
	titles := []string{}
	keys := []string{}
	for _, k := range strings.Split(field, ",") {
		if c, ok := it.Dataset.Column(k); ok {
			titles = append(titles, c.Title)
			keys = append(keys, c.Key)
			if ci.Col == 0 {
				ci.Col = imp.Cells[c.Key]
			}
		}
	}
	if len(keys) == len(strings.Split(field, ",")) && len(keys) > 0 {
		ci.Field = strings.Join(titles, "+")
		ci.Key = strings.Join(keys, ",")
	} else if cc, rr, e := excelize.CellNameToCoordinates(field); e == nil {
		ci.Col = cc
		if ci.Row < 1 {
			ci.Row = rr
		}
	}
	if field == "_rid" {
		ci.Col = imp.Cells["_rid"]
	}
	return ci
}

// ReportMulti 在原文件上标注错误单元格，并追加“错误清单”工作表。
func ReportMulti(original []byte, issues []CellIssue) (*excelize.File, error) {
	f, e := openBook(original)
	if e != nil {
		return nil, e
	}
	list := "错误清单"
	f.NewSheet(list)
	head := []any{"数据集", "工作表", "行号", "字段", "原值", "原因"}
	f.SetSheetRow(list, "A1", &head)
	style, _ := f.NewStyle(&excelize.Style{Fill: excelize.Fill{Type: "pattern", Color: []string{"FFD7D7"}, Pattern: 1}})
	for i, is := range issues {
		row := []any{is.Dataset, is.Sheet, is.Row, is.Field, is.Value, is.Reason}
		f.SetSheetRow(list, "A"+strconv.Itoa(i+2), &row)
		if i >= 2000 || is.Sheet == "" || is.Sheet == "_meta" {
			continue
		}
		if idx, _ := f.GetSheetIndex(is.Sheet); idx < 0 {
			continue
		}
		col, rownum := is.Col, is.Row
		if col < 1 {
			col = 1
		}
		if rownum < 1 {
			rownum = 1
		}
		cell, _ := excelize.CoordinatesToCellName(col, rownum)
		f.SetCellStyle(is.Sheet, cell, cell, style)
		f.DeleteComment(is.Sheet, cell)
		f.AddComment(is.Sheet, excelize.Comment{Cell: cell, Author: "看板校验", Text: is.Reason})
	}
	f.SetColWidth(list, "A", "B", 18)
	f.SetColWidth(list, "D", "F", 28)
	return f, nil
}
