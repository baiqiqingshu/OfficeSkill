package api

import (
	"database/sql"
	"factoryboard/internal/spec"
	"factoryboard/internal/store"
	"fmt"
)

func importRows(tx *sql.Tx, d spec.Dataset, rows []map[string]any, mode string) (store.Summary, error) {
	if mode == "sync" {
		mode = "replace"
	}
	if mode == "" || mode == "append" {
		mode = "upsert"
	}
	if mode == "insert" || mode == "replace" {
		return store.WriteRows(tx, d, store.WriteRequest{Mode: mode, Rows: rows}, "excel")
	}
	var total store.Summary
	if mode != "upsert" {
		return total, fmt.Errorf("导入模式请选择 append/upsert、insert 或 sync/replace")
	}
	existing, fresh := []map[string]any{}, []map[string]any{}
	for _, r := range rows {
		if r["_rid"] != nil {
			existing = append(existing, r)
		} else {
			fresh = append(fresh, r)
		}
	}
	add := func(s store.Summary) {
		total.Insert += s.Insert
		total.Update += s.Update
		total.Delete += s.Delete
		total.Unchanged += s.Unchanged
	}
	if len(existing) > 0 {
		sum, e := store.WriteRows(tx, d, store.WriteRequest{Mode: "upsert", MatchBy: []string{"_rid"}, Rows: existing}, "excel")
		if e != nil {
			return total, e
		}
		add(sum)
	}
	if len(fresh) > 0 {
		m := "upsert"
		if len(d.PrimaryKey) == 0 {
			m = "insert"
		}
		sum, e := store.WriteRows(tx, d, store.WriteRequest{Mode: m, Rows: fresh}, "excel")
		if e != nil {
			return total, e
		}
		add(sum)
	}
	return total, nil
}
