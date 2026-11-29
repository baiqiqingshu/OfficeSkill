package excel

import (
	"factoryboard/internal/query"
	"fmt"
	"github.com/xuri/excelize/v2"
	"sort"
	"strings"
)

// ExportQueries 将控件的每个命名查询导出到独立工作表。
func ExportQueries(results map[string]query.Result) *excelize.File {
	f := excelize.NewFile()
	names := []string{}
	for name := range results {
		names = append(names, name)
	}
	sort.Strings(names)
	for i, name := range names {
		clean := strings.Map(func(r rune) rune {
			if strings.ContainsRune(`:/\?*[]`, r) {
				return '_'
			}
			return r
		}, name)
		runes := []rune(clean)
		if len(runes) > 20 {
			clean = string(runes[:20])
		}
		sheet := fmt.Sprintf("查询%d_%s", i+1, clean)
		f.NewSheet(sheet)
		result := results[name]
		for j, c := range result.Columns {
			cell, _ := excelize.CoordinatesToCellName(j+1, 1)
			f.SetCellValue(sheet, cell, c["title"])
			for k, row := range result.Rows {
				cell, _ = excelize.CoordinatesToCellName(j+1, k+2)
				f.SetCellValue(sheet, cell, row[fmt.Sprint(c["key"])])
			}
		}
		f.SetPanes(sheet, &excelize.Panes{Freeze: true, YSplit: 1, TopLeftCell: "A2", ActivePane: "bottomLeft"})
	}
	if len(names) > 0 {
		f.DeleteSheet("Sheet1")
	}
	return f
}
