package api

import (
	"database/sql"
	"encoding/json"
	"factoryboard/internal/payload"
	"factoryboard/internal/query"
	"factoryboard/internal/schema"
	"factoryboard/internal/spec"
	"factoryboard/internal/store"
	"fmt"
	"net/http"
	"strings"
	"time"
)

func (s *Server) agent(w http.ResponseWriter, r *http.Request, p *spec.Project, a []string) {
	if len(a) == 0 {
		Fail(w, 404, "NOT_FOUND", fmt.Errorf("请先读取 /api/agent/guide"))
		return
	}
	if a[0] == "guide" && r.Method == "GET" {
		if r.URL.Query().Get("format") == "json" {
			OK(w, map[string]any{"board": p.Board.Title, "datasets": p.Datasets, "steps": []string{"读取 schema", "发送 dryRun:true", "向用户确认摘要", "携带 confirmToken 提交"}, "maxRows": 50000, "errorCodes": []string{"VALIDATION_FAILED", "DRY_RUN_REQUIRED", "LOCAL_ONLY"}})
			return
		}
		w.Header().Set("Content-Type", "text/markdown; charset=utf-8")
		fmt.Fprintf(w, "# %s：数据更新指南\n\n看板标识：%s；定义版本：%d。\n\n默认不提供明细数据；云端 agent 接收的数据可能进入模型上下文，请先征得用户同意。\n\n", p.Board.Title, p.Board.ID, p.Board.SpecVersion)
		for _, d := range p.Datasets {
			if filter := r.URL.Query().Get("dataset"); filter != "" && filter != d.ID {
				continue
			}
			fmt.Fprintf(w, "## %s（%s）\n\n业务主键：%s\n\n|key|标题|类型|必填|枚举/范围|\n|---|---|---|---|---|\n", d.Title, d.ID, strings.Join(d.PrimaryKey, ","))
			for _, c := range d.Columns {
				fmt.Fprintf(w, "|%s|%s|%s|%t|%s|\n", c.Key, c.Title, c.Type, c.Rules.Required, store.JSON(c.Rules))
			}
		}
		fmt.Fprint(w, "\n## 接口与步骤\n\n1. GET `/api/agent/datasets` 获取数据集；GET `/api/agent/datasets/{id}/schema` 获取字段定义；GET `/api/agent/datasets/{id}/stats` 获取统计；GET `.../rows` 仅在 agentReadRows 开启时可读。\n2. POST `/api/agent/datasets/{id}/rows`，mode 为 insert/upsert/replace/delete，matchBy 缺省用业务主键，rows 最多 50000 行，先 dryRun:true。\n3. 向用户确认新增/更新/删除摘要后，保持 mode/matchBy/rows 不变，设置 dryRun:false，附带返回的 confirmToken（10 分钟有效）。replace 自动快照。\n\n### PowerShell\n\n```powershell\n$body = @{mode='insert'; rows=@(); dryRun=$true} | ConvertTo-Json -Depth 20\n$result = Invoke-RestMethod -Method Post -Uri 'http://"+r.Host+"/api/agent/datasets/数据集id/rows' -Headers @{'X-FB-Request'='1'} -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body))\n# 确认后将 dryRun 设为 false，并添加 $result.data.confirmToken\n```\n\n### curl\n\n```sh\ncurl -X POST 'http://"+r.Host+"/api/agent/datasets/数据集id/rows' -H 'X-FB-Request: 1' -H 'Content-Type: application/json' --data-binary @request.json\n```\n\n远程访问还需 `X-FB-Token`。错误码：VALIDATION_FAILED 请按 details 修正字段；DRY_RUN_REQUIRED 请重新预演；LOCAL_ONLY 请在本机访问或使用令牌；REQUEST_HEADER_REQUIRED 请补充 X-FB-Request: 1。\n")
		return
	}
	if a[0] != "datasets" {
		Fail(w, 404, "NOT_FOUND", fmt.Errorf("agent 接口不存在"))
		return
	}
	if len(a) == 1 && r.Method == "GET" {
		OK(w, p.Datasets)
		return
	}
	if len(a) < 3 {
		Fail(w, 404, "NOT_FOUND", fmt.Errorf("请指定 schema/stats/rows"))
		return
	}
	d, e := p.Dataset(a[1])
	if e != nil {
		respond(w, nil, e)
		return
	}
	switch a[2] {
	case "schema":
		props := map[string]any{}
		required := []string{}
		for _, c := range d.Columns {
			typ := "string"
			switch c.Type {
			case "number":
				typ = "number"
			case "int", "bool":
				typ = "integer"
			}
			v := map[string]any{"type": typ, "title": c.Title}
			if len(c.Rules.Enum) > 0 {
				v["enum"] = c.Rules.Enum
			}
			if c.Rules.Min != nil {
				v["minimum"] = *c.Rules.Min
			}
			if c.Rules.Max != nil {
				v["maximum"] = *c.Rules.Max
			}
			if c.Rules.MaxLength > 0 {
				v["maxLength"] = c.Rules.MaxLength
			}
			if c.Rules.Pattern != "" {
				v["pattern"] = c.Rules.Pattern
			}
			props[c.Key] = v
			if c.Rules.Required {
				required = append(required, c.Key)
			}
		}
		OK(w, map[string]any{"type": "object", "properties": props, "required": required, "additionalProperties": false, "primaryKey": d.PrimaryKey})
		return
	case "stats":
		var n int
		var updated, by sql.NullString
		s.Store.DB.QueryRow("SELECT count(*),max(_updated_at) FROM "+spec.Quote("ds_"+d.ID)).Scan(&n, &updated)
		s.Store.DB.QueryRow("SELECT _updated_by FROM " + spec.Quote("ds_"+d.ID) + " ORDER BY _updated_at DESC LIMIT 1").Scan(&by)
		ranges := map[string]any{}
		for _, c := range d.Columns {
			if c.Type == "date" || c.Type == "datetime" {
				var min, max sql.NullString
				s.Store.DB.QueryRow("SELECT min("+spec.Quote(c.Key)+"),max("+spec.Quote(c.Key)+") FROM "+spec.Quote("ds_"+d.ID)).Scan(&min, &max)
				ranges[c.Key] = map[string]any{"min": min.String, "max": max.String}
			}
		}
		OK(w, map[string]any{"count": n, "updatedAt": updated.String, "updatedBy": by.String, "dateRanges": ranges})
		return
	case "rows":
		if r.Method == "GET" {
			enabled, _ := p.Board.Settings["agentReadRows"].(bool)
			if !enabled {
				Fail(w, 403, "ROWS_DISABLED", fmt.Errorf("明细读取默认关闭，请让用户在本机设置中开启 agentReadRows"))
				return
			}
			out, e := query.Run(r.Context(), s.Store, p, query.Query{Dataset: d.ID, Rows: &query.RowMode{Page: parseInt(r.URL.Query().Get("page"), 1), PageSize: parseInt(r.URL.Query().Get("pageSize"), 50)}}, nil)
			respond(w, out, e)
			return
		}
		if r.Method == "POST" {
			var req store.WriteRequest
			if e := decode(r, &req); e != nil {
				respond(w, nil, e)
				return
			}
			s.agentWrite(w, r, d, req)
			return
		}
	}
	Fail(w, 405, "METHOD_NOT_ALLOWED", fmt.Errorf("请求方法不支持"))
}
func requestHash(req store.WriteRequest) string {
	req.DryRun = false
	req.ConfirmToken = ""
	b, _ := json.Marshal(req)
	return payload.Hash(b)
}
func (s *Server) agentWrite(w http.ResponseWriter, r *http.Request, d spec.Dataset, req store.WriteRequest) {
	if len(req.Rows) > 50000 {
		respond(w, nil, fmt.Errorf("单次最多 50000 行，请分批提交"))
		return
	}
	rows, issues := schema.Rows(d, req.Rows)
	if req.Mode == "delete" {
		rows = make([]map[string]any, 0, len(req.Rows))
		issues = nil
		keys := req.MatchBy
		if len(keys) == 0 {
			keys = d.PrimaryKey
		}
		for i, row := range req.Rows {
			parsed := map[string]any{}
			for _, key := range keys {
				if key == "_rid" {
					parsed[key] = row[key]
					continue
				}
				c, ok := d.Column(key)
				if !ok {
					issues = append(issues, schema.Issue{Row: i + 1, Field: key, Reason: "匹配列不存在"})
					continue
				}
				c.Rules.Required = true
				value, e := schema.Value(c, row[key])
				if e != nil {
					issues = append(issues, schema.Issue{Row: i + 1, Field: key, Reason: e.Error()})
				}
				parsed[key] = value
			}
			rows = append(rows, parsed)
		}
	}
	if len(issues) > 0 {
		Fail(w, 422, "VALIDATION_FAILED", fmt.Errorf("请修正数据：%s", store.JSON(issues)))
		return
	}
	hash := payload.Hash([]byte(d.ID + ":" + requestHash(req)))
	req.Rows = rows
	if req.DryRun {
		s.Store.Mu.Lock()
		tx, e := s.Store.DB.Begin()
		if e != nil {
			s.Store.Mu.Unlock()
			respond(w, nil, e)
			return
		}
		sum, e := store.WriteRows(tx, d, req, "agent")
		tx.Rollback()
		s.Store.Mu.Unlock()
		if e != nil {
			respond(w, nil, e)
			return
		}
		token := random()
		s.mu.Lock()
		s.tokens[token] = Confirmation{Hash: hash, Expires: time.Now().Add(10 * time.Minute)}
		for k, v := range s.tokens {
			if time.Now().After(v.Expires) {
				delete(s.tokens, k)
			}
		}
		s.mu.Unlock()
		sample := rows
		if len(sample) > 5 {
			sample = sample[:5]
		}
		OK(w, map[string]any{"summary": sum, "samples": sample, "errors": []any{}, "confirmToken": token})
		return
	}
	s.mu.Lock()
	confirmation, ok := s.tokens[req.ConfirmToken]
	valid := ok && !time.Now().After(confirmation.Expires) && confirmation.Hash == hash
	if valid {
		delete(s.tokens, req.ConfirmToken)
	}
	s.mu.Unlock()
	if !valid {
		Fail(w, 409, "DRY_RUN_REQUIRED", fmt.Errorf("请先用相同 mode/matchBy/rows 执行 dryRun:true，并在 10 分钟内携带 confirmToken 提交"))
		return
	}
	var sum store.Summary
	e := s.Store.Write("agent", "rows-"+req.Mode, d.ID, true, func(tx *sql.Tx) error { var e error; sum, e = store.WriteRows(tx, d, req, "agent"); return e })
	if e == nil {
		s.mu.Lock()
		delete(s.tokens, req.ConfirmToken)
		s.mu.Unlock()
	}
	respond(w, map[string]any{"summary": sum}, e)
}
