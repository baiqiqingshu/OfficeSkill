package api

import (
	"archive/zip"
	"bytes"
	"database/sql"
	"fmt"
	"io"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"projectboard/internal/filebridge"
	"projectboard/internal/schema"
	"projectboard/internal/spec"
	"projectboard/internal/store"
	"projectboard/webdist"
	"strings"
)

func (s *Server) asset(w http.ResponseWriter, r *http.Request) {
	prefix := "assets"
	relative := strings.TrimPrefix(r.URL.Path, "/assets/")
	if strings.HasPrefix(r.URL.Path, "/custom/") {
		prefix = "components"
		relative = strings.TrimPrefix(r.URL.Path, "/custom/")
	}
	// /assets/ 与前端构建产物目录同名：先查内嵌 webdist，找不到再回落到看板素材目录
	if prefix == "assets" {
		if b, e := webdist.Files.ReadFile(path.Clean("assets/" + relative)); e == nil {
			switch path.Ext(relative) {
			case ".js":
				w.Header().Set("Content-Type", "application/javascript; charset=utf-8")
			case ".css":
				w.Header().Set("Content-Type", "text/css; charset=utf-8")
			case ".svg":
				w.Header().Set("Content-Type", "image/svg+xml")
			case ".map":
				w.Header().Set("Content-Type", "application/json")
			}
			w.Write(b)
			return
		}
	}
	clean := filepath.Clean(filepath.FromSlash(relative))
	if clean == "." || strings.HasPrefix(clean, "..") || filepath.IsAbs(clean) || strings.ContainsAny(clean, ":\x00") {
		http.NotFound(w, r)
		return
	}
	base, e := filepath.EvalSymlinks(filepath.Join(s.ProjectDir, prefix))
	if e != nil {
		http.NotFound(w, r)
		return
	}
	real, e := filepath.EvalSymlinks(filepath.Join(base, clean))
	if e != nil || !strings.HasPrefix(real, base+string(os.PathSeparator)) {
		http.NotFound(w, r)
		return
	}
	st, e := os.Stat(real)
	if e != nil || st.IsDir() {
		http.NotFound(w, r)
		return
	}
	b, e := filebridge.ReadFile(real)
	if e != nil {
		http.NotFound(w, r)
		return
	}
	switch strings.ToLower(filepath.Ext(real)) {
	case ".js", ".mjs":
		w.Header().Set("Content-Type", "application/javascript; charset=utf-8")
	case ".css":
		w.Header().Set("Content-Type", "text/css; charset=utf-8")
	case ".svg":
		w.Header().Set("Content-Type", "image/svg+xml")
	case ".json":
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
	}
	http.ServeContent(w, r, st.Name(), st.ModTime(), bytes.NewReader(b))
}
func (s *Server) exportProject(w http.ResponseWriter, r *http.Request) {
	dir, e := os.MkdirTemp("", "board-export-")
	if e != nil {
		respond(w, nil, e)
		return
	}
	defer os.RemoveAll(dir)
	for _, kind := range []string{"components", "assets"} {
		root := filepath.Join(s.ProjectDir, kind)
		filepath.WalkDir(root, func(path string, d os.DirEntry, e error) error {
			if e != nil {
				return nil
			}
			rel, _ := filepath.Rel(s.ProjectDir, path)
			target := filepath.Join(dir, rel)
			if d.IsDir() {
				return os.MkdirAll(target, 0755)
			}
			b, e := filebridge.ReadFile(path)
			if e != nil {
				return e
			}
			return os.WriteFile(target, b, 0644)
		})
	}
	if e = s.Store.Export(dir); e != nil {
		respond(w, nil, e)
		return
	}
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Content-Disposition", "attachment; filename=board-project.zip")
	zw := zip.NewWriter(w)
	defer zw.Close()
	filepath.WalkDir(dir, func(path string, d os.DirEntry, e error) error {
		if e != nil {
			return e
		}
		if d.IsDir() {
			return nil
		}
		name, _ := filepath.Rel(dir, path)
		file, e := os.Open(path)
		if e != nil {
			return e
		}
		defer file.Close()
		out, e := zw.Create(filepath.ToSlash(name))
		if e != nil {
			return e
		}
		_, e = io.Copy(out, file)
		return e
	})
}
func (s *Server) upgrade(w http.ResponseWriter, r *http.Request, p *spec.Project) {
	incoming := s.Incoming
	if incoming == nil || incoming.Board.SpecVersion <= p.Board.SpecVersion {
		respond(w, nil, fmt.Errorf("当前没有更高版本的看板定义"))
		return
	}
	skipped := []string{}
	e := s.Store.Write("admin", "spec-upgrade", "board", true, func(tx *sql.Tx) error {
		for _, nd := range incoming.Datasets {
			old, err := p.Dataset(nd.ID)
			if err != nil {
				if err = store.CreateDataset(tx, nd); err != nil {
					return err
				}
				p.Datasets = append(p.Datasets, nd)
				continue
			}
			for _, nc := range nd.Columns {
				if oc, ok := old.Column(nc.Key); ok {
					if oc.Type != nc.Type {
						skipped = append(skipped, nd.ID+"."+nc.Key+"：类型变更需在列管理中预览执行")
						continue
					}
					existing, err := tx.Query("SELECT " + spec.Quote(nc.Key) + " FROM " + spec.Quote("ds_"+nd.ID))
					if err != nil {
						return err
					}
					valid := true
					for existing.Next() {
						var value any
						if err = existing.Scan(&value); err != nil {
							existing.Close()
							return err
						}
						if _, err = schema.Value(nc, value); err != nil {
							valid = false
							break
						}
					}
					existing.Close()
					if !valid {
						skipped = append(skipped, nd.ID+"."+nc.Key+"：现有数据不符合新规则，请在列管理中处理")
						continue
					}
					for i := range old.Columns {
						if old.Columns[i].Key == nc.Key {
							old.Columns[i] = nc
						}
					}
					if _, err = tx.Exec(`DROP INDEX IF EXISTS "idx_` + nd.ID + `_` + nc.Key + `"`); err != nil {
						return err
					}
					continue
				}
				if nc.Rules.Required && nc.Rules.Default == nil {
					skipped = append(skipped, nd.ID+"."+nc.Key+"：新增必填列没有默认值")
					continue
				}
				if _, err = tx.Exec("ALTER TABLE " + spec.Quote("ds_"+nd.ID) + " ADD COLUMN " + spec.Quote(nc.Key) + " " + store.SQLType(nc.Type)); err != nil {
					return err
				}
				if nc.Rules.Default != nil {
					if _, err = tx.Exec("UPDATE "+spec.Quote("ds_"+nd.ID)+" SET "+spec.Quote(nc.Key)+"=?", nc.Rules.Default); err != nil {
						return err
					}
				}
				old.Columns = append(old.Columns, nc)
			}
			for _, oc := range old.Columns {
				if _, ok := nd.Column(oc.Key); !ok {
					skipped = append(skipped, nd.ID+"."+oc.Key+"：跳过删除列")
				}
			}
			old.Title = nd.Title
			old.Description = nd.Description
			old.Excel = nd.Excel
			for i := range p.Datasets {
				if p.Datasets[i].ID == nd.ID {
					p.Datasets[i] = old
				}
			}
			if err = store.Indexes(tx, old); err != nil {
				return err
			}
		}
		for _, od := range p.Datasets {
			if _, err := incoming.Dataset(od.ID); err != nil {
				skipped = append(skipped, od.ID+"：跳过删除数据集")
			}
		}
		for _, pg := range incoming.Pages {
			found := false
			for i := range p.Pages {
				if p.Pages[i].ID == pg.ID {
					for _, oldWidget := range p.Pages[i].Widgets {
						present := false
						for _, newWidget := range pg.Widgets {
							present = present || oldWidget.ID == newWidget.ID
						}
						if !present {
							pg.Widgets = append(pg.Widgets, oldWidget)
							skipped = append(skipped, oldWidget.ID+"：跳过删除控件")
						}
					}
					p.Pages[i] = pg
					found = true
				}
			}
			if !found {
				p.Pages = append(p.Pages, pg)
				p.Board.Pages = append(p.Board.Pages, pg.ID)
			}
		}
		for _, oldPage := range p.Pages {
			present := false
			for _, newPage := range incoming.Pages {
				present = present || oldPage.ID == newPage.ID
			}
			if !present {
				skipped = append(skipped, oldPage.ID+"：跳过删除页面")
			}
		}
		p.Board.SpecVersion = incoming.Board.SpecVersion
		p.Board.Title = incoming.Board.Title
		return store.SaveProject(tx, p)
	})
	respond(w, map[string]any{"specVersion": p.Board.SpecVersion, "skipped": skipped}, e)
}
