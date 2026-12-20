package api

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"projectboard/internal/schema"
	"projectboard/internal/spec"
	"projectboard/internal/store"
	"time"
)

// 显式 null 表示空单元格，不能等同于未提交；整数不经 float64 转换。
func cellScalar(raw json.RawMessage) (any, error) {
	if len(raw) == 0 {
		return nil, fmt.Errorf("必须提供 value 和 original，空值请使用 null")
	}
	var v any
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.UseNumber()
	if e := dec.Decode(&v); e != nil {
		return nil, e
	}
	switch n := v.(type) {
	case nil, string, bool:
		return v, nil
	case json.Number:
		if i, e := n.Int64(); e == nil {
			return i, nil
		}
		return n.Float64()
	default:
		return nil, fmt.Errorf("单元格不支持对象或数组")
	}
}

func (s *Server) patchCell(w http.ResponseWriter, r *http.Request, d spec.Dataset) {
	var req struct {
		RID       *int64          `json:"rid"`
		Field     string          `json:"field"`
		Value     json.RawMessage `json:"value"`
		Original  json.RawMessage `json:"original"`
		AddOption bool            `json:"addOption"`
	}
	if e := decode(r, &req); e != nil {
		respond(w, nil, e)
		return
	}
	col, ok := d.Column(req.Field)
	if req.RID == nil || (!req.AddOption && !ok) {
		respond(w, nil, fmt.Errorf("请提供整数 rid 和数据集中有效的字段 key"))
		return
	}
	original, e := cellScalar(req.Original)
	if e != nil {
		respond(w, nil, e)
		return
	}
	input, e := cellScalar(req.Value)
	if e != nil {
		respond(w, nil, e)
		return
	}

	conflict := errors.New("该单元格已被修改或行已删除，请刷新后重试")
	var value any
	revision, e := s.Store.WriteWithRevision("admin", "cell-update", d.ID, true, func(tx *sql.Tx) error {
		var validated any
		var err error
		if req.AddOption {
			option, ok := input.(string)
			if !ok {
				return fmt.Errorf("新增枚举选项必须为文本")
			}
			validated, err = store.EnsureEnumOption(tx, d.ID, req.Field, option)
			if err != nil {
				return err
			}
		} else {
			validated, err = schema.Value(col, input)
			if err != nil {
				return fmt.Errorf("%s：%w", col.Title, err)
			}
		}
		// 原值检查与更新使用同一条 SQL。IS 支持 NULL，一元 + 禁用 SQLite 列类型隐式转换。
		field := spec.Quote(req.Field)
		stmt := "UPDATE " + spec.Quote("ds_"+d.ID) + " SET " + field + "=?, _updated_at=?, _updated_by=? WHERE _rid=? AND +" + field + " IS ?"
		res, err := tx.ExecContext(r.Context(), stmt, validated, time.Now().Format(time.DateTime), "admin", *req.RID, original)
		if err != nil {
			return err
		}
		n, err := res.RowsAffected()
		if err != nil {
			return err
		}
		if n != 1 {
			return conflict
		}
		value = validated
		return nil
	})
	if errors.Is(e, conflict) {
		Fail(w, http.StatusConflict, "CELL_CONFLICT", e)
		return
	}
	respond(w, map[string]any{"rid": *req.RID, "field": req.Field, "value": value, "revision": revision}, e)
}
