package api

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"projectboard/internal/query"
	"projectboard/internal/schema"
	"projectboard/internal/spec"
	"projectboard/internal/store"
	"projectboard/internal/widgets"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

func (s *Server) save(p *spec.Project, action string, fn func(*sql.Tx) error) error {
	if e := p.Validate(); e != nil {
		return e
	}
	return s.Store.Write("admin", action, "board", true, func(tx *sql.Tx) error {
		if fn != nil {
			if e := fn(tx); e != nil {
				return e
			}
		}
		return store.SaveProject(tx, p)
	})
}
func respond(w http.ResponseWriter, data any, e error) {
	if e != nil {
		Fail(w, 422, "VALIDATION_FAILED", e)
	} else {
		OK(w, data)
	}
}
func (s *Server) admin(w http.ResponseWriter, r *http.Request, p *spec.Project, a []string) {
	if len(a) == 0 {
		Fail(w, 404, "NOT_FOUND", fmt.Errorf("请指定管理接口"))
		return
	}
	id := ""
	if len(a) > 1 {
		id = a[1]
	}
	switch a[0] {
	case "widget-types":
		if r.Method == "GET" {
			types := widgets.All()
			rows, e := s.Store.DB.Query(`SELECT name FROM _meta_component ORDER BY name`)
			if e == nil {
				for rows.Next() {
					var name string
					rows.Scan(&name)
					types = append(types, map[string]any{"type": name, "title": name, "custom": true, "source": "/custom/" + name + ".js", "propsSchema": map[string]any{"type": "object", "properties": map[string]any{}}})
				}
				rows.Close()
			}
			OK(w, types)
			return
		}
	case "datasets":
		s.datasets(w, r, p, a)
		return
	case "query":
		if r.Method == "POST" {
			var q query.Query
			e := decode(r, &q)
			if e != nil {
				respond(w, nil, e)
				return
			}
			res, e := query.Run(r.Context(), s.Store, p, q, nil)
			respond(w, res, e)
			return
		}
	case "pages", "widgets":
		s.views(w, r, p, a)
		return
	case "settings":
		if r.Method == "GET" {
			pending := false
			if s.Incoming != nil {
				pending = s.Incoming.Board.SpecVersion > p.Board.SpecVersion
			}
			OK(w, map[string]any{"settings": p.Board.Settings, "dataDir": s.Store.Dir, "upgradeAvailable": pending, "appliedSpecVersion": p.Board.SpecVersion})
			return
		}
		if r.Method == "PATCH" {
			var changes map[string]any
			if e := decode(r, &changes); e != nil {
				respond(w, nil, e)
				return
			}
			if p.Board.Settings == nil {
				p.Board.Settings = map[string]any{}
			}
			if reset, _ := changes["resetToken"].(bool); reset {
				changes["accessToken"] = random()
				delete(changes, "resetToken")
			}
			if v, ok := changes["port"]; ok {
				if n, isNum := v.(float64); !isNum || n != float64(int(n)) || n < 1 || n > 65535 {
					respond(w, nil, fmt.Errorf("端口必须是 1 至 65535 的整数"))
					return
				}
			}
			if v, ok := changes["accessToken"]; ok {
				if t, isStr := v.(string); !isStr || (t != "" && len(t) < 8) {
					respond(w, nil, fmt.Errorf("访问令牌至少 8 个字符，留空表示不设置"))
					return
				}
			}
			// title/theme 同步到 board.title/board.theme；theme 取值 steel/graphite，兼容 light/dark。
			newTitle, newTheme := "", ""
			if v, ok := changes["title"]; ok {
				t, isStr := v.(string)
				t = strings.TrimSpace(t)
				if !isStr || t == "" || len([]rune(t)) > 80 {
					respond(w, nil, fmt.Errorf("看板标题不能为空且不超过 80 个字符"))
					return
				}
				newTitle = t
				changes["title"] = t
			}
			if v, ok := changes["theme"]; ok {
				t, _ := v.(string)
				switch strings.ToLower(strings.TrimSpace(t)) {
				case "steel", "light":
					newTheme = "steel"
				case "graphite", "dark":
					newTheme = "graphite"
				default:
					respond(w, nil, fmt.Errorf("主题只能是 steel（浅色）或 graphite（深色）"))
					return
				}
				changes["theme"] = newTheme
			}
			old := map[string]any{}
			for k, v := range p.Board.Settings {
				old[k] = v
			}
			oldTitle, oldTheme := p.Board.Title, p.Board.Theme
			for k, v := range changes {
				p.Board.Settings[k] = v
			}
			if newTitle != "" {
				p.Board.Title = newTitle
			}
			if newTheme != "" {
				p.Board.Theme = newTheme
			}
			oldLan, _ := old["lan"].(bool)
			rebound := false
			if v, ok := changes["lan"].(bool); ok && s.Rebind != nil && v != oldLan {
				if e := s.Rebind(v); e != nil {
					respond(w, nil, e)
					return
				}
				rebound = true
			}
			e := s.save(p, "settings", nil)
			if e != nil {
				p.Board.Settings, p.Board.Title, p.Board.Theme = old, oldTitle, oldTheme
				if rebound {
					s.Rebind(oldLan)
				}
			}
			respond(w, p.Board.Settings, e)
			return
		}
	case "excel":
		s.excelAPI(w, r, p, a[1:])
		return
	case "desktop":
		s.desktopAPI(w, r, p, a)
		return
	case "audit", "snapshots":
		if len(a) == 1 && r.Method == "GET" {
			table := "_audit_log"
			if a[0] == "snapshots" {
				table = "_snapshot"
			}
			rows, e := s.Store.DB.Query("SELECT * FROM " + table + " ORDER BY id DESC LIMIT 1000")
			if e != nil {
				respond(w, nil, e)
				return
			}
			out, e := store.ReadRows(rows)
			rows.Close()
			respond(w, out, e)
			return
		}
		if a[0] == "snapshots" && len(a) == 3 && a[2] == "restore" && r.Method == "POST" {
			e := s.restore(id)
			respond(w, map[string]any{"restored": e == nil}, e)
			return
		}
	case "export-project":
		if r.Method == "GET" {
			s.exportProject(w, r)
			return
		}
	case "apply-spec-upgrade":
		if r.Method == "POST" {
			s.upgrade(w, r, p)
			return
		}
	}
	Fail(w, 404, "NOT_FOUND", fmt.Errorf("管理接口不存在或请求方法不正确"))
}
func (s *Server) datasets(w http.ResponseWriter, r *http.Request, p *spec.Project, a []string) {
	id := ""
	if len(a) > 1 {
		id = a[1]
	}
	if len(a) == 1 {
		if r.Method == "GET" {
			type datasetView struct {
				spec.Dataset
				RowCount int `json:"rowCount"`
			}
			views := make([]datasetView, 0, len(p.Datasets))
			for _, d := range p.Datasets {
				v := datasetView{Dataset: d}
				s.Store.DB.QueryRow("SELECT COUNT(*) FROM " + spec.Quote("ds_"+d.ID)).Scan(&v.RowCount)
				views = append(views, v)
			}
			OK(w, views)
			return
		}
		if r.Method == "POST" {
			var d spec.Dataset
			if e := decode(r, &d); e != nil {
				respond(w, nil, e)
				return
			}
			if _, e := p.Dataset(d.ID); e == nil {
				respond(w, nil, fmt.Errorf("数据集 id 已存在"))
				return
			}
			p.Datasets = append(p.Datasets, d)
			respond(w, d, s.save(p, "dataset-create", func(tx *sql.Tx) error { return store.CreateDataset(tx, d) }))
			return
		}
	}
	d, e := p.Dataset(id)
	if e != nil {
		respond(w, nil, e)
		return
	}
	if len(a) == 2 {
		switch r.Method {
		case "GET":
			OK(w, d)
		case "DELETE":
			if r.URL.Query().Get("confirm") != id {
				respond(w, nil, fmt.Errorf("删除数据集需添加 confirm=%s 确认参数", id))
				return
			}
			for _, pg := range p.Pages {
				for _, wd := range pg.Widgets {
					if b, _ := json.Marshal(wd); strings.Contains(string(b), `"dataset":"`+id+`"`) {
						respond(w, nil, fmt.Errorf("数据集被控件 %s 引用，请先移除控件", wd.ID))
						return
					}
				}
				if b, _ := json.Marshal(pg.Filters); strings.Contains(string(b), `"dataset":"`+id+`"`) {
					respond(w, nil, fmt.Errorf("数据集被页面 %s 的筛选器引用，请先移除筛选器", pg.ID))
					return
				}
			}
			for i, dd := range p.Datasets {
				if dd.ID == id {
					p.Datasets = append(p.Datasets[:i], p.Datasets[i+1:]...)
					break
				}
			}
			respond(w, nil, s.save(p, "dataset-delete", func(tx *sql.Tx) error { _, e := tx.Exec("DROP TABLE " + spec.Quote("ds_"+id)); return e }))
		case "PATCH":
			var changes struct {
				Title       string         `json:"title"`
				Description *string        `json:"description"`
				PrimaryKey  []string       `json:"primaryKey"`
				Excel       map[string]any `json:"excel"`
			}
			if e := decode(r, &changes); e != nil {
				respond(w, nil, e)
				return
			}
			if changes.Title != "" {
				d.Title = changes.Title
			}
			if changes.Description != nil {
				d.Description = *changes.Description
			}
			if changes.PrimaryKey != nil {
				d.PrimaryKey = changes.PrimaryKey
			}
			if changes.Excel != nil {
				d.Excel = changes.Excel
			}
			for i := range p.Datasets {
				if p.Datasets[i].ID == id {
					p.Datasets[i] = d
				}
			}
			respond(w, d, s.save(p, "dataset-edit", func(tx *sql.Tx) error {
				if _, e := tx.Exec(`DROP INDEX IF EXISTS "pk_` + id + `"`); e != nil {
					return e
				}
				return store.Indexes(tx, d)
			}))
		default:
			Fail(w, 405, "METHOD_NOT_ALLOWED", fmt.Errorf("请求方法不支持"))
		}
		return
	}
	if a[2] == "columns" {
		key := ""
		if len(a) > 3 {
			key = a[3]
		}
		action := "edit"
		if r.Method == "DELETE" {
			action = "delete"
		}
		var change store.ColumnChange
		if r.Method == "PATCH" {
			change.Column, _ = d.Column(key)
		}
		if r.Method != "DELETE" {
			var raw json.RawMessage
			if e := json.NewDecoder(r.Body).Decode(&raw); e != nil {
				respond(w, nil, e)
				return
			}
			var fields map[string]json.RawMessage
			if e := json.Unmarshal(raw, &fields); e != nil {
				respond(w, nil, e)
				return
			}
			if _, nested := fields["column"]; nested {
				if e := json.Unmarshal(raw, &change); e != nil {
					respond(w, nil, e)
					return
				}
			} else {
				if e := json.Unmarshal(raw, &change.Column); e != nil {
					respond(w, nil, e)
					return
				}
			}
			if v, ok := fields["sort"]; ok {
				if e := json.Unmarshal(v, &change.Sort); e != nil {
					respond(w, nil, e)
					return
				}
			}
			if v, ok := fields["onError"]; ok {
				json.Unmarshal(v, &change.OnError)
			}
			if v, ok := fields["confirm"]; ok {
				json.Unmarshal(v, &change.Confirm)
			}
		} else {
			change.Confirm = r.URL.Query().Get("confirm") == key
		}
		if r.Method == "POST" {
			action = "add"
			key = change.Column.Key
		}
		out, e := s.Store.ChangeColumn(p, id, key, action, change, r.URL.Query().Get("preview") == "1")
		respond(w, out, e)
		return
	}
	if len(a) == 3 && a[2] == "cell" && r.Method == "PATCH" {
		s.patchCell(w, r, d)
		return
	}
	if a[2] == "rows" {
		if len(a) == 3 && r.Method == "GET" {
			q := query.Query{Dataset: id, Rows: &query.RowMode{Page: parseInt(r.URL.Query().Get("page"), 1), PageSize: parseInt(r.URL.Query().Get("pageSize"), 50)}}
			if x := r.URL.Query().Get("filters"); x != "" {
				if e = json.Unmarshal([]byte(x), &q.Filters); e != nil {
					respond(w, nil, e)
					return
				}
			}
			if field := r.URL.Query().Get("sortBy"); field != "" {
				q.Sort = []query.Sort{{By: field, Dir: r.URL.Query().Get("sortDir")}}
			}
			if search := r.URL.Query().Get("search"); search != "" {
				for _, c := range d.Columns {
					if c.Type == "string" {
						q.Filters = append(q.Filters, query.Filter{Field: c.Key, Op: "like", Value: "%" + search + "%"})
						break
					}
				}
			}
			out, e := query.Run(r.Context(), s.Store, p, q, nil)
			respond(w, out, e)
			return
		}
		if len(a) == 4 && a[3] == "batch" && r.Method == "POST" {
			var req struct {
				Inserts []map[string]any `json:"inserts"`
				Updates []map[string]any `json:"updates"`
				Deletes []any            `json:"deletes"`
			}
			if e := decode(r, &req); e != nil {
				respond(w, nil, e)
				return
			}
			inserts, ie := schema.Rows(d, req.Inserts)
			updates, ue := schema.Rows(d, req.Updates)
			if len(ie)+len(ue) > 0 {
				respond(w, nil, fmt.Errorf("数据校验失败：%s", store.JSON(append(ie, ue...))))
				return
			}
			e = s.Store.Write("admin", "rows-batch", id, true, func(tx *sql.Tx) error {
				if _, e := store.WriteRows(tx, d, store.WriteRequest{Mode: "insert", Rows: inserts}, "admin"); e != nil {
					return e
				}
				if len(updates) > 0 {
					sum, e := store.WriteRows(tx, d, store.WriteRequest{Mode: "upsert", MatchBy: []string{"_rid"}, Rows: updates}, "admin")
					if e != nil {
						return e
					}
					if sum.Insert > 0 {
						return fmt.Errorf("有 %d 行要更新的数据已不存在（可能已被删除），请刷新后重试", sum.Insert)
					}
				}
				for _, rid := range req.Deletes {
					if _, e := tx.Exec("DELETE FROM "+spec.Quote("ds_"+id)+" WHERE _rid=?", rid); e != nil {
						return e
					}
				}
				return nil
			})
			respond(w, map[string]int{"insert": len(inserts), "update": len(updates), "delete": len(req.Deletes)}, e)
			return
		}
	}
	Fail(w, 404, "NOT_FOUND", fmt.Errorf("数据集接口不存在"))
}
func (s *Server) views(w http.ResponseWriter, r *http.Request, p *spec.Project, a []string) {
	kind := a[0]
	id := ""
	if len(a) > 1 {
		id = a[1]
	}
	if r.Method == "GET" {
		if kind == "pages" {
			if id == "" {
				OK(w, p.Pages)
				return
			}
			for _, pg := range p.Pages {
				if pg.ID == id {
					OK(w, pg)
					return
				}
			}
		} else {
			all := []spec.Widget{}
			for _, pg := range p.Pages {
				for _, wd := range pg.Widgets {
					if id == wd.ID {
						OK(w, wd)
						return
					}
					all = append(all, wd)
				}
			}
			if id == "" {
				OK(w, all)
				return
			}
		}
		respond(w, nil, fmt.Errorf("页面或控件不存在"))
		return
	}
	if kind == "pages" {
		var pg spec.Page
		if r.Method == "PATCH" {
			for _, old := range p.Pages {
				if old.ID == id {
					pg = old
					break
				}
			}
		}
		if r.Method != "DELETE" {
			if e := decode(r, &pg); e != nil {
				respond(w, nil, e)
				return
			}
		}
		found := false
		for i, old := range p.Pages {
			if old.ID == id {
				found = true
				if r.Method == "DELETE" {
					p.Pages = append(p.Pages[:i], p.Pages[i+1:]...)
					ids := []string{}
					for _, x := range p.Board.Pages {
						if x != id {
							ids = append(ids, x)
						}
					}
					p.Board.Pages = ids
				} else {
					pg.ID = id
					p.Pages[i] = pg
				}
				break
			}
		}
		if !found && r.Method == "POST" {
			p.Pages = append(p.Pages, pg)
			p.Board.Pages = append(p.Board.Pages, pg.ID)
		} else if !found {
			respond(w, nil, fmt.Errorf("页面不存在"))
			return
		}
		respond(w, pg, s.save(p, "page-edit", nil))
		return
	}
	var req struct {
		spec.Widget
		PageID string `json:"pageId"`
	}
	var oldWidget spec.Widget
	if r.Method == "PATCH" {
		oldWidget, _ = s.widget(p, id)
		req.Widget = oldWidget
	}
	if r.Method != "DELETE" {
		if e := decode(r, &req); e != nil {
			respond(w, nil, e)
			return
		}
	}
	found := false
	for i := range p.Pages {
		for j, old := range p.Pages[i].Widgets {
			if old.ID == id {
				found = true
				if r.Method == "DELETE" {
					p.Pages[i].Widgets = append(p.Pages[i].Widgets[:j], p.Pages[i].Widgets[j+1:]...)
				} else {
					req.Widget.ID = id
					p.Pages[i].Widgets[j] = req.Widget
				}
				break
			}
		}
	}
	if !found && r.Method == "POST" {
		for i := range p.Pages {
			if p.Pages[i].ID == req.PageID {
				p.Pages[i].Widgets = append(p.Pages[i].Widgets, req.Widget)
				found = true
			}
		}
	}
	if !found {
		respond(w, nil, fmt.Errorf("控件或目标页面不存在"))
		return
	}
	if r.Method != "DELETE" {
		// PATCH 未改变类型或查询时跳过重复编译；标题、布局、样式等高频修改不应受
		// 已有复杂查询的编译代价影响。新建、类型变化或 query/queries 变化仍完整校验。
		needCheck := r.Method != "PATCH" || oldWidget.Type != req.Widget.Type || !bytes.Equal(oldWidget.Query, req.Widget.Query) || store.JSON(oldWidget.Queries) != store.JSON(req.Widget.Queries)
		if needCheck {
			if e := s.checkWidget(p, req.Widget); e != nil {
				respond(w, nil, e)
				return
			}
		}
	}
	respond(w, req.Widget, s.save(p, "widget-edit", nil))
}
func (s *Server) checkWidget(p *spec.Project, w spec.Widget) error {
	if _, e := widgets.Get(w.Type); e != nil {
		var n int
		if s.Store.DB.QueryRow(`SELECT count(*) FROM _meta_component WHERE name=?`, w.Type).Scan(&n); n == 0 {
			return fmt.Errorf("控件 %s：未知控件类型 %s", w.ID, w.Type)
		}
	}
	queries := map[string]json.RawMessage{}
	for k, v := range w.Queries {
		queries[k] = v
	}
	if len(w.Query) > 0 {
		queries["main"] = w.Query
	}
	for name, raw := range queries {
		var q query.Query
		if e := json.Unmarshal(raw, &q); e != nil {
			return fmt.Errorf("控件 %s 查询 %s 的 JSON 不正确：%w", w.ID, name, e)
		}
		if _, _, _, e := query.Compile(q.ForWidget(w.Type), p, nil); e != nil {
			return fmt.Errorf("控件 %s 查询 %s：%w", w.ID, name, e)
		}
	}
	return nil
}
func (s *Server) restore(id string) error {
	var name string
	if e := s.Store.DB.QueryRow(`SELECT file FROM _snapshot WHERE id=?`, id).Scan(&name); e != nil {
		return e
	}
	name = filepath.Base(name)
	source := filepath.Join(s.Store.Dir, "backups", name)
	if _, e := os.Stat(source); e != nil {
		return e
	}
	s.Store.Mu.Lock()
	defer s.Store.Mu.Unlock()
	b, e := os.ReadFile(source)
	if e != nil {
		return e
	}
	if _, e := s.Store.Snapshot("restore-before"); e != nil {
		return e
	}
	snapshotRows, e := s.Store.DB.Query(`SELECT * FROM _snapshot`)
	if e != nil {
		return e
	}
	registry, e := store.ReadRows(snapshotRows)
	snapshotRows.Close()
	if e != nil {
		return e
	}
	if e = s.Store.DB.Close(); e != nil {
		return e
	}
	dbpath := filepath.Join(s.Store.Dir, "board.db")
	os.Remove(dbpath + "-wal")
	os.Remove(dbpath + "-shm")
	e = os.WriteFile(dbpath, b, 0600)
	reopened, oe := store.Open(s.Store.Dir)
	if oe != nil {
		return oe
	}
	s.Store.DB = reopened.DB
	if e != nil {
		return e
	}
	tx, e := s.Store.DB.Begin()
	if e != nil {
		return e
	}
	defer tx.Rollback()
	if _, e = tx.Exec(`DELETE FROM _snapshot`); e != nil {
		return e
	}
	for _, snap := range registry {
		if _, e = tx.Exec(`INSERT OR REPLACE INTO _snapshot(id,ts,reason,file,size) VALUES(?,?,?,?,?)`, snap["id"], snap["ts"], snap["reason"], snap["file"], snap["size"]); e != nil {
			return e
		}
	}
	if _, e = tx.Exec(`INSERT INTO _audit_log(ts,actor,channel,action,target,summary) VALUES(datetime('now'),'admin','admin','restore','board','恢复快照完成')`); e != nil {
		return e
	}
	return tx.Commit()
}
