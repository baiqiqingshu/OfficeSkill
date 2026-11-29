package api

import (
	"archive/zip"
	"bytes"
	"database/sql"
	"encoding/json"
	"factoryboard/internal/payload"
	"factoryboard/internal/query"
	"factoryboard/internal/schema"
	"factoryboard/internal/spec"
	"factoryboard/internal/store"
	"fmt"
	"io"
	"net/http"
	"os"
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
			OK(w, map[string]any{
				"board":      p.Board.Title,
				"datasets":   p.Datasets,
				"steps":      []string{"读取 schema", "发送 dryRun:true", "向用户确认摘要", "携带 confirmToken 提交"},
				"maxRows":    50000,
				"errorCodes": []string{"VALIDATION_FAILED", "DRY_RUN_REQUIRED", "LOCAL_ONLY"},
				"capabilities": map[string]any{
					"dataRowsWrite":            "dryRun+confirmToken",
					"configProject":            true,
					"configWrite":              true,
					"columnPreview":            true,
					"deleteConfirmRequired":    true,
					"rowsWriteViaConfigProxy":  false,
					"credentialPatchForbidden": true,
				},
				"config": map[string]any{
					"guide":                     "/api/agent/guide?topic=config",
					"project":                   "/api/agent/config/project",
					"base":                      "/api/agent/config",
					"allowedResources":          []string{"settings", "datasets", "columns", "pages", "widgets", "query", "widget-types", "export-project", "apply-spec-upgrade"},
					"rowsWriteEndpoint":         "/api/agent/datasets/{id}/rows",
					"deleteConfirm":             "DELETE 请求必须携带 confirm=<目标id或列key>",
					"credentialFieldsBlocked":   []string{"accessToken", "resetToken"},
					"directDataDirModification": false,
					"steps":                     []string{"先读取 project", "汇总变更并请用户确认", "列修改先 preview", "危险 DELETE 显式 confirm", "提交后重新读取 project 校验"},
				},
			})
			return
		}
		w.Header().Set("Content-Type", "text/markdown; charset=utf-8")
		if r.URL.Query().Get("topic") == "config" {
			s.agentConfigGuide(w, r, p)
			return
		}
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
	if a[0] == "config" {
		s.agentConfig(w, r, p, a[1:])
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
func sanitizeAgentProject(p *spec.Project) (*spec.Project, error) {
	b, e := json.Marshal(p)
	if e != nil {
		return nil, e
	}
	var out spec.Project
	if e = json.Unmarshal(b, &out); e != nil {
		return nil, e
	}
	if out.Board.Settings == nil {
		out.Board.Settings = map[string]any{}
	}
	delete(out.Board.Settings, "accessToken")
	delete(out.Board.Settings, "resetToken")
	return &out, nil
}

func scrubCredentialFields(v any) {
	switch x := v.(type) {
	case map[string]any:
		delete(x, "accessToken")
		delete(x, "resetToken")
		for _, child := range x {
			scrubCredentialFields(child)
		}
	case []any:
		for _, child := range x {
			scrubCredentialFields(child)
		}
	}
}

func scrubCredentialsInJSON(body []byte) []byte {
	var payload any
	if json.Unmarshal(body, &payload) != nil {
		return body
	}
	scrubCredentialFields(payload)
	out, e := json.Marshal(payload)
	if e != nil {
		return body
	}
	return append(out, '\n')
}

type capturedResponse struct {
	header http.Header
	status int
	body   bytes.Buffer
}

func newCapturedResponse() *capturedResponse {
	return &capturedResponse{header: http.Header{}}
}
func (c *capturedResponse) Header() http.Header { return c.header }
func (c *capturedResponse) WriteHeader(status int) {
	if c.status == 0 {
		c.status = status
	}
}
func (c *capturedResponse) Write(b []byte) (int, error) {
	if c.status == 0 {
		c.status = http.StatusOK
	}
	return c.body.Write(b)
}
func copyResponseHeader(w http.ResponseWriter, header http.Header) {
	for key, values := range header {
		for _, value := range values {
			w.Header().Add(key, value)
		}
	}
}
func copyCapturedHeader(w http.ResponseWriter, c *capturedResponse) {
	copyResponseHeader(w, c.header)
}
func replayCapturedResponse(w http.ResponseWriter, c *capturedResponse, transform func([]byte) []byte) {
	body := c.body.Bytes()
	copyCapturedHeader(w, c)
	if transform != nil {
		body = transform(body)
		w.Header().Del("Content-Length")
	}
	status := c.status
	if status == 0 {
		status = http.StatusOK
	}
	w.WriteHeader(status)
	_, _ = w.Write(body)
}

func (s *Server) agentConfigGuide(w http.ResponseWriter, r *http.Request, p *spec.Project) {
	w.Header().Set("Content-Type", "text/markdown; charset=utf-8")
	base := "http://" + r.Host
	fmt.Fprintf(w, `# %s：配置协作指南

看板标识：%s；定义版本：%d。

## 重要边界

运行后的真实配置保存在本机 SQLite 数据目录，并由看板服务统一校验、快照、审计和串行写入。不要直接修改 <board>.data/board.db、board.db-wal、board.db-shm 等 WAL/锁文件，也不要复制、替换或删除 <board>.data 数据目录中的任何文件；更不要为了改布局而停止程序后手工改库。配置和数据修改在运行期一律走本指南的 HTTP 接口，接口保存后浏览端会自动读取新定义。

云端 agent 读取项目配置可能把看板结构、字段名和少量设置带入模型上下文，请先征得用户同意。accessToken 不会在 project 中返回；accessToken 与 resetToken 也不能通过 agent 接口修改，如确需重置，请让用户在管理端设置页操作。

## 推荐流程

1. GET %s/api/agent/config/project 读取完整项目定义（board/datasets/pages）。
2. 只在本地副本中修改需要的内容：页面布局 grid、控件 type/title/query/props/style、页面 filters/layout/play、数据集列 display/rules/type、数据集 primaryKey、看板 settings/title/theme 等。
3. 先向用户汇总将要新增/修改/删除的页面、控件、数据集和列；涉及数据列类型变更或删除时先调用 preview，确认影响后再执行。
4. 按下面的资源接口逐项提交。所有写请求都必须带 X-FB-Request: 1。远程访问还需 X-FB-Token。
5. 删除页面、控件、数据集或列时，URL 必须带 confirm=<目标id或列key>；没有确认会拒绝。删除数据集/列可能造成数据或引用丢失，必须先取得用户明确确认。
6. 修改完成后重新 GET project 校验结果。浏览页重新加载、切换页面或到达刷新周期后会使用新配置，无需重启 exe。

## 配置接口

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | /api/agent/config/project | 当前完整项目定义；隐藏 accessToken |
| GET/PATCH | /api/agent/config/settings | 读取/修改 settings；PATCH 的 title/theme 会同步看板标题和主题 |
| GET/POST | /api/agent/config/datasets | 数据集列表/新增数据集 |
| GET/PATCH/DELETE | /api/agent/config/datasets/{id} | 数据集详情/标题主键等修改/删除（DELETE 需 confirm=id） |
| POST | /api/agent/config/datasets/{id}/columns | 新增列；加 ?preview=1 可只预演 |
| PATCH/DELETE | /api/agent/config/datasets/{id}/columns/{key} | 修改、重命名、改类型或删除列；PATCH 加 ?preview=1 只预演；DELETE 需 confirm=key |
| GET | /api/agent/config/datasets/{id}/rows | 查看数据行（只读）；任何数据行写入都禁止走配置代理 |
| GET/POST | /api/agent/config/pages | 页面列表/新增页面 |
| GET/PATCH/DELETE | /api/agent/config/pages/{id} | 页面布局、筛选器、play 配置；DELETE 需 confirm=id |
| GET/POST | /api/agent/config/widgets | 控件列表/新增控件 |
| GET/PATCH/DELETE | /api/agent/config/widgets/{id} | 控件标题、grid、query、props、style；DELETE 需 confirm=id |
| POST | /api/agent/config/query | 编译并执行查询预览，验证控件 query |
| GET | /api/agent/config/widget-types | 可用控件类型与 props schema |
| GET | /api/agent/config/export-project | 导出当前项目 zip（agent 版本会移除访问令牌）；修改前建议先备份。zip 中 seed 可能包含数据行，分享给云端 agent 前需用户同意 |
| POST | /api/agent/config/apply-spec-upgrade | 应用 exe 内更高版本 spec（有升级时） |

数据行内容不要通过 config/datasets/*/rows 写；请回到数据更新指南 /api/agent/guide，使用 dryRun → confirmToken 的 rows 接口。

## 页面与控件 JSON 要点

- 页面 grid 使用 12 列栅格：x 从 0 开始，w 满足 x+w≤12；y/h 为栅格行。
- 控件 type 必须先存在于 widget-types；query 使用声明式查询 DSL，不接受原始 SQL。
- 表格格式优先修改控件 props/style 或数据集列 display，例如 width/decimals/unit/format/hidden。
- play.include=false 可排除演示；play.duration 为正数时才自动停留切页，省略或 0 表示手动演示。

## PowerShell 示例

    $base = '%s'
    $project = Invoke-RestMethod -Uri "$base/api/agent/config/project"
    $pages = Invoke-RestMethod -Uri "$base/api/agent/config/pages"

    # 修改控件示例：先读出控件，改 grid/props/title 后整体 PATCH
    $widget = (Invoke-RestMethod -Uri "$base/api/agent/config/widgets/widget_id").data
    $widget.title = '新标题'
    $widget.grid.w = 6
    $body = $widget | ConvertTo-Json -Depth 30
    Invoke-RestMethod -Method Patch -Uri "$base/api/agent/config/widgets/widget_id" -Headers @{'X-FB-Request'='1'} -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body))

    # 列修改预演
    $column = @{ key='qty'; title='产量'; type='int'; rules=@{ required=$true; min=0 }; display=@{ width=100 } } | ConvertTo-Json -Depth 20
    Invoke-RestMethod -Method Patch -Uri "$base/api/agent/config/datasets/dataset_id/columns/qty?preview=1" -Headers @{'X-FB-Request'='1'} -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($column))

## curl 示例

    curl -s "%s/api/agent/config/project" -o project-before.json
    curl -s -X PATCH "%s/api/agent/config/widgets/widget_id" -H "X-FB-Request: 1" -H "Content-Type: application/json" --data-binary @widget.json

## 常见错误

- VALIDATION_FAILED：字段、栅格、查询 DSL 或列规则不满足约束，按 message/details 修正。
- DRY_RUN_REQUIRED：只用于数据行写入；说明误用了数据 rows 提交流程。
- REQUEST_HEADER_REQUIRED：写请求缺少 X-FB-Request: 1。
- LOCAL_ONLY：非本机访问且未携带有效 X-FB-Token。
`, p.Board.Title, p.Board.ID, p.Board.SpecVersion, base, base, base, base)
}

var agentConfigResources = map[string]bool{
	"settings": true, "datasets": true, "pages": true, "widgets": true,
	"query": true, "widget-types": true, "export-project": true, "apply-spec-upgrade": true,
}

func agentConfigMethodAllowed(a []string, method string) bool {
	if len(a) == 0 {
		return false
	}
	switch a[0] {
	case "settings":
		return len(a) == 1 && (method == "GET" || method == "PATCH")
	case "widget-types":
		return len(a) == 1 && method == "GET"
	case "query":
		return len(a) == 1 && method == "POST"
	case "export-project":
		return len(a) == 1 && method == "GET"
	case "apply-spec-upgrade":
		return len(a) == 1 && method == "POST"
	case "datasets":
		if len(a) == 1 {
			return method == "GET" || method == "POST"
		}
		if len(a) == 2 {
			return method == "GET" || method == "PATCH" || method == "DELETE"
		}
		if len(a) >= 3 && a[2] == "columns" {
			if len(a) == 3 {
				return method == "POST"
			}
			return len(a) == 4 && (method == "PATCH" || method == "DELETE")
		}
		if len(a) >= 3 && a[2] == "rows" {
			return len(a) == 3 && method == "GET"
		}
	case "pages", "widgets":
		if len(a) == 1 {
			return method == "GET" || method == "POST"
		}
		return len(a) == 2 && (method == "GET" || method == "PATCH" || method == "DELETE")
	}
	return false
}

func agentConfigDeleteTarget(a []string) string {
	if len(a) == 2 {
		return a[1]
	}
	if len(a) == 4 && a[0] == "datasets" && a[2] == "columns" {
		return a[3]
	}
	return ""
}

func (s *Server) agentConfig(w http.ResponseWriter, r *http.Request, p *spec.Project, a []string) {
	if len(a) == 0 {
		Fail(w, 404, "NOT_FOUND", fmt.Errorf("请指定配置资源；先读取 /api/agent/config/project"))
		return
	}
	if a[0] == "project" {
		if len(a) != 1 {
			Fail(w, 404, "NOT_FOUND", fmt.Errorf("agent 配置接口不存在"))
			return
		}
		if r.Method != "GET" {
			Fail(w, 405, "METHOD_NOT_ALLOWED", fmt.Errorf("project 只支持 GET"))
			return
		}
		project, e := sanitizeAgentProject(p)
		if e != nil {
			Fail(w, 500, "PROJECT_COPY_FAILED", fmt.Errorf("无法安全复制项目定义"))
			return
		}
		OK(w, project)
		return
	}
	if !agentConfigResources[a[0]] {
		Fail(w, 404, "NOT_FOUND", fmt.Errorf("agent 配置资源 %s 不存在或未开放", a[0]))
		return
	}
	if a[0] == "datasets" && len(a) >= 3 && a[2] == "rows" && r.Method != "GET" {
		Fail(w, 409, "USE_AGENT_ROWS", fmt.Errorf("数据行写入必须使用 /api/agent/datasets/{id}/rows 的 dryRun → confirmToken 流程"))
		return
	}
	if !agentConfigMethodAllowed(a, r.Method) {
		Fail(w, 405, "METHOD_NOT_ALLOWED", fmt.Errorf("该 agent 配置资源不支持此请求方法或路径"))
		return
	}
	if r.Method == "DELETE" {
		target := agentConfigDeleteTarget(a)
		if target == "" || r.URL.Query().Get("confirm") != target {
			Fail(w, 409, "CONFIRM_REQUIRED", fmt.Errorf("删除配置需添加 confirm=%s 查询参数，并请先向用户确认影响", target))
			return
		}
	}
	if a[0] == "settings" && r.Method == "PATCH" {
		body, e := io.ReadAll(r.Body)
		if e != nil {
			respond(w, nil, e)
			return
		}
		var changes map[string]any
		if len(bytes.TrimSpace(body)) > 0 {
			if e = json.Unmarshal(body, &changes); e != nil {
				respond(w, nil, fmt.Errorf("请求 JSON 格式不正确：%w", e))
				return
			}
		}
		if _, ok := changes["accessToken"]; ok {
			Fail(w, 403, "CREDENTIAL_FORBIDDEN", fmt.Errorf("accessToken 涉及访问凭据，不能通过 agent 接口修改，请让用户在管理端设置页操作"))
			return
		}
		if _, ok := changes["resetToken"]; ok {
			Fail(w, 403, "CREDENTIAL_FORBIDDEN", fmt.Errorf("resetToken 涉及访问凭据，不能通过 agent 接口修改，请让用户在管理端设置页操作"))
			return
		}
		r.Body = io.NopCloser(bytes.NewReader(body))
		r.ContentLength = int64(len(body))
	}

	// /api/agent/config 的非 GET 请求在 ServeHTTP 中已与 /api/admin 共用 adminMu
	// 串行化，并且串行锁是在读取 p 之前获取的，因此这里直接复用当前项目副本即可。
	if a[0] == "settings" {
		captured := newCapturedResponse()
		s.admin(captured, r, p, a)
		replayCapturedResponse(w, captured, scrubCredentialsInJSON)
		return
	}
	if a[0] == "export-project" {
		s.agentConfigExport(w, r, p, a)
		return
	}
	s.admin(w, r, p, a)
}

type fileCaptureResponse struct {
	header http.Header
	status int
	file   *os.File
	name   string
}

func newFileCaptureResponse() (*fileCaptureResponse, error) {
	file, e := os.CreateTemp("", "factory-board-agent-export-*.zip")
	if e != nil {
		return nil, e
	}
	return &fileCaptureResponse{header: http.Header{}, file: file, name: file.Name()}, nil
}
func (c *fileCaptureResponse) Header() http.Header { return c.header }
func (c *fileCaptureResponse) WriteHeader(status int) {
	if c.status == 0 {
		c.status = status
	}
}
func (c *fileCaptureResponse) Write(b []byte) (int, error) {
	if c.status == 0 {
		c.status = http.StatusOK
	}
	return c.file.Write(b)
}
func (c *fileCaptureResponse) close() {
	if c.file != nil {
		_ = c.file.Close()
	}
	if c.name != "" {
		_ = os.Remove(c.name)
	}
}
func (c *fileCaptureResponse) statusCode() int {
	if c.status == 0 {
		return http.StatusOK
	}
	return c.status
}
func (c *fileCaptureResponse) replay(w http.ResponseWriter) {
	copyResponseHeader(w, c.header)
	_, _ = c.file.Seek(0, io.SeekStart)
	w.WriteHeader(c.statusCode())
	_, _ = io.Copy(w, c.file)
}

func sanitizeExportedBoardJSON(raw []byte) ([]byte, error) {
	var board spec.Board
	if e := json.Unmarshal(raw, &board); e != nil {
		return nil, e
	}
	if board.Settings != nil {
		scrubCredentialFields(board.Settings)
	}
	out, e := json.MarshalIndent(board, "", "  ")
	if e != nil {
		return nil, e
	}
	return append(out, '\n'), nil
}

// agentConfigExport 仍调用 admin 的 export-project 实现，只在写回 agent 前重写 zip 中的
// board.json 凭据字段。使用临时文件而不是内存缓冲，避免大项目导出失去流式特性。
func (s *Server) agentConfigExport(w http.ResponseWriter, r *http.Request, p *spec.Project, a []string) {
	captured, e := newFileCaptureResponse()
	if e != nil {
		Fail(w, 500, "EXPORT_BUFFER_FAILED", fmt.Errorf("无法创建安全导出缓冲区"))
		return
	}
	defer captured.close()
	s.admin(captured, r, p, a)

	contentType := captured.header.Get("Content-Type")
	if captured.statusCode() < 200 || captured.statusCode() >= 300 || !strings.HasPrefix(contentType, "application/zip") {
		captured.replay(w)
		return
	}
	info, e := captured.file.Stat()
	if e != nil {
		Fail(w, 500, "EXPORT_SANITIZE_FAILED", fmt.Errorf("无法读取导出结果"))
		return
	}
	reader, e := zip.NewReader(captured.file, info.Size())
	if e != nil {
		Fail(w, 500, "EXPORT_SANITIZE_FAILED", fmt.Errorf("导出结果不是可安全检查的 zip，已拒绝返回"))
		return
	}
	var boardJSON []byte
	boardFound := false
	for _, entry := range reader.File {
		// 先确认每个条目都能打开，避免开始向客户端输出后才发现输入损坏。
		check, openErr := entry.Open()
		if openErr != nil {
			Fail(w, 500, "EXPORT_SANITIZE_FAILED", fmt.Errorf("导出 zip 内容损坏，已拒绝返回"))
			return
		}
		if entry.Name == "board.json" {
			raw, readErr := io.ReadAll(io.LimitReader(check, 4<<20))
			if readErr == nil {
				boardJSON, readErr = sanitizeExportedBoardJSON(raw)
			}
			_ = check.Close()
			if readErr != nil {
				Fail(w, 500, "EXPORT_SANITIZE_FAILED", fmt.Errorf("无法移除导出文件中的访问凭据"))
				return
			}
			boardFound = true
		} else {
			_ = check.Close()
		}
	}
	if !boardFound {
		Fail(w, 500, "EXPORT_SANITIZE_FAILED", fmt.Errorf("导出 zip 缺少 board.json，已拒绝返回"))
		return
	}

	copyResponseHeader(w, captured.header)
	w.Header().Del("Content-Length")
	w.WriteHeader(captured.statusCode())
	zw := zip.NewWriter(w)
	var writeErr error
	for _, entry := range reader.File {
		source, openErr := entry.Open()
		if openErr != nil {
			writeErr = openErr
			break
		}
		method := entry.Method
		if method != zip.Deflate && method != zip.Store {
			method = zip.Deflate
		}
		header := zip.FileHeader{Name: entry.Name, Comment: entry.Comment, Method: method, Modified: entry.Modified}
		header.SetMode(entry.Mode())
		target, createErr := zw.CreateHeader(&header)
		if createErr != nil {
			_ = source.Close()
			writeErr = createErr
			break
		}
		input := io.Reader(source)
		if entry.Name == "board.json" {
			input = bytes.NewReader(boardJSON)
		}
		_, copyErr := io.Copy(target, input)
		closeErr := source.Close()
		if copyErr != nil {
			writeErr = copyErr
			break
		}
		if closeErr != nil {
			writeErr = closeErr
			break
		}
	}
	if writeErr == nil {
		writeErr = zw.Close()
	} else {
		_ = zw.Close()
	}
	if writeErr != nil && s.Log != nil {
		s.Log.Printf("agent 导出项目重写失败：%v", writeErr)
	}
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
