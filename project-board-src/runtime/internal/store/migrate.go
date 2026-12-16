package store

import (
	"database/sql"
	"encoding/json"
	"projectboard/internal/schema"
	"projectboard/internal/spec"
	"fmt"
	"regexp"
	"strings"
)

type ColumnChange struct {
	Column  spec.Column `json:"column"`
	Confirm bool        `json:"confirm"`
	OnError string      `json:"onError"`
	Sort    *int        `json:"sort,omitempty"`
}

func References(p *spec.Project, dataset, key string) []string {
	out := []string{}
	for _, pg := range p.Pages {
		for _, w := range pg.Widgets {
			b, _ := json.Marshal(w)
			if strings.Contains(string(b), `"`+dataset+`"`) && regexp.MustCompile(`\b`+regexp.QuoteMeta(key)+`\b`).Match(b) {
				out = append(out, w.ID)
			}
		}
	}
	return out
}
func (s *Store) ChangeColumn(p *spec.Project, id, key, action string, c ColumnChange, preview bool) (any, error) {
	d, e := p.Dataset(id)
	if e != nil {
		return nil, e
	}
	rows, e := s.AllRows(id)
	if e != nil {
		return nil, e
	}
	refs := References(p, id, key)
	var issues []schema.Issue
	if action != "delete" {
		if !spec.Ident.MatchString(c.Column.Key) {
			return nil, fmt.Errorf("列 key 非法，请使用小写字母数字下划线")
		}
		for i, r := range rows {
			v := r[key]
			if action == "add" {
				v = c.Column.Rules.Default
			}
			if _, e := schema.Value(c.Column, v); e != nil {
				issues = append(issues, schema.Issue{Row: i + 1, Field: key, Reason: e.Error()})
			}
		}
	}
	report := map[string]any{"rows": len(rows), "references": refs, "errors": issues}
	if preview {
		return report, nil
	}
	if action == "delete" && len(refs) > 0 && !c.Confirm {
		return report, fmt.Errorf("列被控件引用，请确认一并移除引用后再删除")
	}
	if len(issues) > 0 && c.OnError != "null" {
		return report, fmt.Errorf("现有数据不符合新规则，请修正数据或选择 onError=null")
	}
	nd := d
	nd.Columns = nil
	found := false
	for _, old := range d.Columns {
		if old.Key == key {
			found = true
			if action != "delete" {
				nd.Columns = append(nd.Columns, c.Column)
			}
		} else {
			if old.Key == c.Column.Key && action != "delete" {
				return report, fmt.Errorf("新列 key 已存在")
			}
			nd.Columns = append(nd.Columns, old)
		}
	}
	if action == "add" {
		if found {
			return report, fmt.Errorf("列已存在")
		}
		if c.Column.Rules.Required && c.Column.Rules.Default == nil {
			return report, fmt.Errorf("新增必填列必须提供默认值")
		}
		nd.Columns = append(nd.Columns, c.Column)
	} else if !found {
		return report, fmt.Errorf("列 %s 不存在", key)
	}
	if c.Sort != nil && action != "delete" {
		position := *c.Sort
		if position < 0 || position >= len(nd.Columns) {
			return report, fmt.Errorf("列顺序 sort 必须在 0 至 %d 之间", len(nd.Columns)-1)
		}
		reordered := []spec.Column{}
		for _, col := range nd.Columns {
			if col.Key != c.Column.Key {
				reordered = append(reordered, col)
			}
		}
		reordered = append(reordered, spec.Column{})
		copy(reordered[position+1:], reordered[position:])
		reordered[position] = c.Column
		nd.Columns = reordered
	}
	for i, k := range nd.PrimaryKey {
		if k == key {
			if action == "delete" {
				return report, fmt.Errorf("不能直接删除业务主键列，请先修改主键")
			}
			nd.PrimaryKey[i] = c.Column.Key
		}
	}
	for i := range p.Datasets {
		if p.Datasets[i].ID == id {
			p.Datasets[i] = nd
		}
	}
	if action != "add" {
		for i := range p.Pages {
			kept := []spec.Widget{}
			for _, w := range p.Pages[i].Widgets {
				b, _ := json.Marshal(w)
				if strings.Contains(string(b), `"`+id+`"`) && regexp.MustCompile(`\b`+regexp.QuoteMeta(key)+`\b`).Match(b) {
					if action == "delete" {
						continue
					}
					re := regexp.MustCompile(`\b` + regexp.QuoteMeta(key) + `\b`)
					w.Query = re.ReplaceAll(w.Query, []byte(c.Column.Key))
					for name, raw := range w.Queries {
						w.Queries[name] = re.ReplaceAll(raw, []byte(c.Column.Key))
					}
					raw, _ := json.Marshal(w.Props)
					json.Unmarshal(re.ReplaceAll(raw, []byte(c.Column.Key)), &w.Props)
				}
				kept = append(kept, w)
			}
			p.Pages[i].Widgets = kept
		}
	}
	if err := p.Validate(); err != nil {
		return report, err
	}
	oldColumn, _ := d.Column(key)
	if action == "edit" && key == c.Column.Key && oldColumn.Type == c.Column.Type {
		e = s.Write("admin", "column-metadata", id, true, func(tx *sql.Tx) error {
			if _, err := tx.Exec(`DROP INDEX IF EXISTS "idx_` + id + `_` + key + `"`); err != nil {
				return err
			}
			if err := Indexes(tx, nd); err != nil {
				return err
			}
			return SaveProject(tx, p)
		})
		return report, e
	}
	e = s.Write("admin", "column-"+action, id, true, func(tx *sql.Tx) error {
		table := spec.Quote("ds_" + id)
		if action == "add" {
			value, err := schema.Value(c.Column, c.Column.Rules.Default)
			if err != nil {
				return err
			}
			if _, err = tx.Exec("ALTER TABLE " + table + " ADD COLUMN " + spec.Quote(c.Column.Key) + " " + SQLType(c.Column.Type)); err != nil {
				return err
			}
			if value != nil {
				if _, err = tx.Exec("UPDATE "+table+" SET "+spec.Quote(c.Column.Key)+"=?", value); err != nil {
					return err
				}
			}
			if err = Indexes(tx, nd); err != nil {
				return err
			}
			return SaveProject(tx, p)
		}
		if action == "delete" || (action == "edit" && key != c.Column.Key && oldColumn.Type == c.Column.Type) {
			if _, err := tx.Exec(`DROP INDEX IF EXISTS "idx_` + id + `_` + key + `"`); err != nil {
				return err
			}
			statement := "ALTER TABLE " + table + " DROP COLUMN " + spec.Quote(key)
			if action != "delete" {
				statement = "ALTER TABLE " + table + " RENAME COLUMN " + spec.Quote(key) + " TO " + spec.Quote(c.Column.Key)
			}
			if _, err := tx.Exec(statement); err != nil {
				return err
			}
			if err := Indexes(tx, nd); err != nil {
				return err
			}
			return SaveProject(tx, p)
		}
		liveRows, err := tx.Query("SELECT * FROM " + table)
		if err != nil {
			return err
		}
		rows, err = ReadRows(liveRows)
		liveRows.Close()
		if err != nil {
			return err
		}
		temp := "old_" + id
		if _, e := tx.Exec("ALTER TABLE " + spec.Quote("ds_"+id) + " RENAME TO " + spec.Quote(temp)); e != nil {
			return e
		}
		idx, e := tx.Query(`SELECT name FROM sqlite_master WHERE type='index' AND tbl_name=? AND sql IS NOT NULL`, temp)
		if e != nil {
			return e
		}
		names := []string{}
		for idx.Next() {
			var n string
			idx.Scan(&n)
			names = append(names, n)
		}
		idx.Close()
		for _, n := range names {
			if _, e = tx.Exec(`DROP INDEX "` + strings.ReplaceAll(n, `"`, `""`) + `"`); e != nil {
				return e
			}
		}
		if e = CreateDataset(tx, nd); e != nil {
			return e
		}
		for _, r := range rows {
			cols := []string{"_rid", "_updated_at", "_updated_by"}
			vals := []any{r["_rid"], r["_updated_at"], r["_updated_by"]}
			for _, col := range nd.Columns {
				v := r[col.Key]
				if col.Key == c.Column.Key && action != "delete" {
					v = r[key]
					if action == "add" {
						v = col.Rules.Default
					}
				}
				parsed, err := schema.Value(col, v)
				if err != nil && c.OnError != "null" {
					return err
				}
				cols = append(cols, spec.Quote(col.Key))
				vals = append(vals, parsed)
			}
			if _, e = tx.Exec("INSERT INTO "+spec.Quote("ds_"+id)+"("+strings.Join(cols, ",")+") VALUES("+strings.TrimRight(strings.Repeat("?,", len(vals)), ",")+")", vals...); e != nil {
				return e
			}
		}
		if _, e = tx.Exec("DROP TABLE " + spec.Quote(temp)); e != nil {
			return e
		}
		return SaveProject(tx, p)
	})
	return report, e
}
