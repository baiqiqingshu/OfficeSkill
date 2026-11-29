package api

import (
	"database/sql"
	"encoding/json"
	"factoryboard/internal/excel"
	"factoryboard/internal/query"
	"factoryboard/internal/schema"
	"factoryboard/internal/spec"
	"factoryboard/internal/store"
	"fmt"
	"github.com/xuri/excelize/v2"
	"net/http"
	"net/url"
	"path/filepath"
	"strings"
	"time"
)

func xlsx(w http.ResponseWriter, f *excelize.File, name string) {
	defer f.Close()
	b, e := f.WriteToBuffer()
	if e != nil {
		respond(w, nil, e)
		return
	}
	w.Header().Set("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
	w.Header().Set("Content-Disposition", "attachment; filename*=UTF-8''"+url.PathEscape(name))
	w.Write(b.Bytes())
}
func (s *Server) excelAPI(w http.ResponseWriter, r *http.Request, p *spec.Project, a []string) {
	if len(a) > 0 && a[0] == "quick-edit" {
		s.quickEdit(w, r, p, a[1:])
		return
	}
	if len(a) < 2 {
		Fail(w, 404, "NOT_FOUND", fmt.Errorf("Excel 接口路径不完整"))
		return
	}
	if a[0] == "imports" {
		if len(a) < 3 {
			Fail(w, 404, "NOT_FOUND", fmt.Errorf("请指定 commit 或 report"))
			return
		}
		s.mu.Lock()
		sess, ok := s.imports[a[1]]
		s.mu.Unlock()
		if !ok || time.Now().After(sess.expires) {
			respond(w, nil, fmt.Errorf("导入会话已过期，请重新上传"))
			return
		}
		imp := sess.imp
		if a[2] == "report" && r.Method == "GET" {
			f, e := excel.Report(imp)
			if e != nil {
				respond(w, nil, e)
				return
			}
			xlsx(w, f, "导入错误标注.xlsx")
			return
		}
		if a[2] == "commit" && r.Method == "POST" {
			if len(imp.Errors) > 0 {
				respond(w, nil, fmt.Errorf("仍有 %d 个错误，请下载错误标注版修正后重新上传", len(imp.Errors)))
				return
			}
			d, e := p.Dataset(imp.Dataset)
			if e != nil {
				respond(w, nil, e)
				return
			}
			mode := imp.Mode
			if mode == "" {
				mode = "upsert"
			}
			var req struct {
				Mode string `json:"mode"`
			}
			if r.ContentLength > 0 {
				if e = decode(r, &req); e != nil {
					respond(w, nil, e)
					return
				}
				if req.Mode != "" {
					mode = req.Mode
				}
			}

			var summary store.Summary
			e = s.Store.Write("excel", "import-commit", d.ID, true, func(tx *sql.Tx) error {
				var e error
				summary, e = importRows(tx, d, imp.Rows, mode)
				return e
			})
			if e == nil {
				s.mu.Lock()
				delete(s.imports, a[1])
				s.mu.Unlock()
			}
			respond(w, map[string]any{"summary": summary}, e)
			return
		}
		Fail(w, 405, "METHOD_NOT_ALLOWED", fmt.Errorf("Excel 会话请求方法不正确"))
		return
	}
	d, e := p.Dataset(a[0])
	if e != nil {
		respond(w, nil, e)
		return
	}
	switch a[1] {
	case "template", "export":
		if r.Method != "GET" {
			break
		}
		var rows []map[string]any
		if a[1] == "export" {
			if raw := r.URL.Query().Get("filters"); raw != "" {
				q := query.Query{Dataset: d.ID, Rows: &query.RowMode{}}
				if e = json.Unmarshal([]byte(raw), &q.Filters); e == nil {
					var sqlText string
					var args []any
					sqlText, args, _, e = query.Compile(q, p, nil)
					if e == nil {
						cut := strings.LastIndex(sqlText, " LIMIT ? OFFSET ?")
						var result *sql.Rows
						result, e = s.Store.DB.QueryContext(r.Context(), sqlText[:cut], args[:len(args)-2]...)
						if e == nil {
							rows, e = store.ReadRows(result)
							result.Close()
						}
					}
				}
			} else {
				rows, e = s.Store.AllRows(d.ID)
			}
			if e != nil {
				respond(w, nil, e)
				return
			}
		}
		f, e := excel.Template(p.Board.ID, d, rows)
		if e != nil {
			respond(w, nil, e)
			return
		}
		xlsx(w, f, d.Title+".xlsx")
		return
	case "import":
		if r.Method != "POST" {
			break
		}
		if e = r.ParseMultipartForm(8 << 20); e != nil {
			respond(w, nil, fmt.Errorf("上传失败，请使用 multipart/form-data 上传不超过 50MB 的 .xlsx 文件"))
			return
		}
		if r.MultipartForm != nil {
			defer r.MultipartForm.RemoveAll()
		}
		file, header, e := r.FormFile("file")
		if e != nil {
			respond(w, nil, fmt.Errorf("缺少 file 文件字段"))
			return
		}
		defer file.Close()
		if strings.ToLower(filepath.Ext(header.Filename)) != ".xlsx" {
			respond(w, nil, fmt.Errorf("只接受 .xlsx 文件，请在 Excel 中另存为该格式"))
			return
		}
		imp, e := excel.Parse(file, d)
		if e != nil {
			respond(w, nil, e)
			return
		}
		imp.Mode = r.FormValue("mode")
		var summary store.Summary
		if len(imp.Errors) == 0 {
			s.Store.Mu.Lock()
			tx, err := s.Store.DB.Begin()
			if err == nil {
				summary, err = importRows(tx, d, imp.Rows, imp.Mode)
				tx.Rollback()
			}
			s.Store.Mu.Unlock()
			if err != nil {
				imp.Errors = append(imp.Errors, schema.Issue{Row: 1, Field: strings.Join(d.PrimaryKey, ","), Reason: "库内唯一键冲突或导入模式不正确：" + err.Error()})
			}
		}
		id := random()
		s.mu.Lock()
		for k, v := range s.imports {
			if time.Now().After(v.expires) {
				delete(s.imports, k)
			}
		}
		if len(s.imports) >= 10 {
			s.mu.Unlock()
			respond(w, nil, fmt.Errorf("待提交会话过多，请先提交已有导入，或等待 30 分钟后自动过期"))
			return
		}
		s.imports[id] = &importSession{imp: imp, expires: time.Now().Add(30 * time.Minute)}
		s.mu.Unlock()
		errors := imp.Errors
		if len(errors) > 1000 {
			errors = errors[:1000]
		}
		OK(w, map[string]any{"importId": id, "rows": len(imp.Rows), "errors": errors, "errorCount": len(imp.Errors), "warnings": imp.Warnings, "summary": summary})
		return
	}
	Fail(w, 405, "METHOD_NOT_ALLOWED", fmt.Errorf("Excel 请求方法不支持"))
}
