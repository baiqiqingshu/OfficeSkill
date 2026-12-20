package api

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"projectboard/internal/excel"
	"projectboard/internal/query"
	"projectboard/internal/spec"
	"projectboard/internal/store"
	"projectboard/webdist"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"path"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

const csp = "default-src 'self'; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"

type Confirmation struct {
	Hash    string
	Expires time.Time
}
type Server struct {
	Container  bool
	Store      *store.Store
	Incoming   *spec.Project
	Version    string
	ProjectDir string
	Log        *log.Logger
	Rebind     func(bool) error
	Port       func() int
	desktop    atomic.Bool
	mu         sync.Mutex
	tokens     map[string]Confirmation
	imports    map[string]*importSession
	adminMu    sync.Mutex
	quickMu    sync.Mutex
	quick      *quickSession
}
type importSession struct {
	imp     *excel.Import
	expires time.Time
}

func New(s *store.Store, p *spec.Project, version, dir string) *Server {
	return &Server{Store: s, Incoming: p, Version: version, ProjectDir: dir, tokens: map[string]Confirmation{}, imports: map[string]*importSession{}}
}
func random() string { b := make([]byte, 32); rand.Read(b); return hex.EncodeToString(b) }
func OK(w http.ResponseWriter, data any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	json.NewEncoder(w).Encode(map[string]any{"ok": true, "data": data})
}
func Fail(w http.ResponseWriter, status int, code string, e error) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(map[string]any{"ok": false, "error": map[string]any{"code": code, "message": e.Error(), "details": []any{}}})
}
func FailDetails(w http.ResponseWriter, status int, code string, e error, details any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(map[string]any{"ok": false, "error": map[string]any{"code": code, "message": e.Error(), "details": details}})
}
func (s *Server) SetDesktop(v bool) { s.desktop.Store(v) }
func decode(r *http.Request, v any) error {
	d := json.NewDecoder(r.Body)
	d.DisallowUnknownFields()
	if e := d.Decode(v); e != nil {
		return fmt.Errorf("请求 JSON 格式或字段不正确：%w", e)
	}
	if e := d.Decode(new(any)); e != io.EOF {
		return fmt.Errorf("请求只能包含一个 JSON 对象")
	}
	return nil
}
func Local(r *http.Request) bool {
	host, _, e := net.SplitHostPort(r.RemoteAddr)
	if e != nil {
		return false
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback() && validHost(r.Host)
}
func validHost(host string) bool {
	h, _, e := net.SplitHostPort(host)
	if e != nil {
		h = host
	}
	if h == "localhost" || h == "127.0.0.1" || h == "::1" {
		return true
	}
	ip := net.ParseIP(h)
	if ip == nil {
		return false
	}
	addrs, _ := net.InterfaceAddrs()
	for _, a := range addrs {
		n, _, _ := net.ParseCIDR(a.String())
		if n != nil && n.Equal(ip) {
			return true
		}
	}
	return false
}
func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Security-Policy", csp)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Referrer-Policy", "no-referrer")
	defer func() {
		if e := recover(); e != nil {
			if e == http.ErrAbortHandler {
				panic(e)
			}
			if s.Log != nil {
				s.Log.Printf("请求处理异常 %s %s：%v", r.Method, r.URL.Path, e)
			}
			Fail(w, 500, "INTERNAL_ERROR", fmt.Errorf("服务处理失败，请检查字段与请求格式"))
		}
	}()
	// Docker 发布端口的 Host 通常不是容器网卡地址。仅放宽展示端；
	// 本机权限仍由 Local 同时检查实际连接来源和 Host。
	if !s.Container && !validHost(r.Host) {
		Fail(w, 403, "INVALID_HOST", fmt.Errorf("访问地址不属于本机，请使用看板实际 IP 地址"))
		return
	}
	if strings.HasPrefix(r.URL.Path, "/api/") {
		w.Header().Set("Cache-Control", "no-store")
	}
	if r.Method != "GET" && r.Method != "HEAD" && (strings.HasPrefix(r.URL.Path, "/api/admin") || strings.HasPrefix(r.URL.Path, "/api/agent/config")) {
		// 管理/agent 配置写操作整体读取-修改-保存看板定义，必须串行，否则并发请求会互相覆盖。
		s.adminMu.Lock()
		defer s.adminMu.Unlock()
	}
	local := Local(r)
	poll := r.Method == "GET" && strings.TrimRight(r.URL.Path, "/") == "/api/board/revision"
	var p *spec.Project
	var settings map[string]any
	var e error
	if poll {
		settings, e = s.Store.Settings()
	} else {
		p, e = s.Store.Project()
		if e == nil {
			settings = p.Board.Settings
		}
	}
	if e != nil {
		Fail(w, 500, "STORE_ERROR", fmt.Errorf("无法读取看板定义"))
		return
	}
	lan, _ := settings["lan"].(bool)
	if !local && !lan && !s.Container {
		Fail(w, 403, "LOCAL_ONLY", fmt.Errorf("尚未开启局域网访问"))
		return
	}
	if poll {
		s.revision(w)
		return
	}
	protected := strings.HasPrefix(r.URL.Path, "/api/admin") || strings.HasPrefix(r.URL.Path, "/api/agent") || strings.HasPrefix(r.URL.Path, "/admin")
	if s.Container && protected && !local {
		Fail(w, 403, "LOCAL_ONLY", fmt.Errorf("管理端和 Agent 仅限容器内回环访问"))
		return
	}
	if r.URL.Path == "/api/health" && !local {
		Fail(w, 403, "LOCAL_ONLY", fmt.Errorf("健康探测仅限本机"))
		return
	}
	token, _ := p.Board.Settings["accessToken"].(string)
	given := r.Header.Get("X-FB-Token")
	if given == "" {
		if c, e := r.Cookie("fb_token"); e == nil {
			given = c.Value
		}
	}
	if r.URL.Path == "/admin" && r.URL.Query().Get("token") != "" {
		given = r.URL.Query().Get("token")
		if token != "" && subtle.ConstantTimeCompare([]byte(token), []byte(given)) == 1 {
			http.SetCookie(w, &http.Cookie{Name: "fb_token", Value: given, Path: "/", HttpOnly: true, SameSite: http.SameSiteStrictMode})
			http.Redirect(w, r, "/admin", http.StatusSeeOther)
			return
		}
	}
	canEdit := local || (!s.Container && token != "" && subtle.ConstantTimeCompare([]byte(token), []byte(given)) == 1)
	if protected && !canEdit {
		if !strings.HasPrefix(r.URL.Path, "/api/") {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.WriteHeader(403)
			io.WriteString(w, "<h1>管理端仅允许在运行看板的电脑上打开</h1><p>如需远程管理，请由本机管理员开启访问令牌。</p>")
		} else {
			Fail(w, 403, "LOCAL_ONLY", fmt.Errorf("管理端仅允许在运行看板的电脑上打开；远程访问需携带 X-FB-Token"))
		}
		return
	}
	if r.Method != "GET" && r.Method != "HEAD" {
		if r.Header.Get("X-FB-Request") != "1" {
			Fail(w, 403, "REQUEST_HEADER_REQUIRED", fmt.Errorf("写请求必须添加 X-FB-Request: 1 请求头"))
			return
		}
		if origin := r.Header.Get("Origin"); origin != "" && origin != "null" {
			if u, e := url.Parse(origin); e != nil || u.Host != r.Host {
				Fail(w, 403, "CROSS_ORIGIN", fmt.Errorf("拒绝跨站写请求"))
				return
			}
		} else if origin == "null" {
			Fail(w, 403, "CROSS_ORIGIN", fmt.Errorf("拒绝跨站写请求"))
			return
		}
	}
	limit := int64(20 << 20)
	if strings.HasSuffix(r.URL.Path, "/import") {
		limit = 51 << 20
	}
	r.Body = http.MaxBytesReader(w, r.Body, limit)
	if strings.HasPrefix(r.URL.Path, "/api/") {
		s.route(w, r, p, canEdit)
		return
	}
	if strings.HasPrefix(r.URL.Path, "/custom/") || strings.HasPrefix(r.URL.Path, "/assets/") {
		s.asset(w, r)
		return
	}
	b, e := webdist.Files.ReadFile(strings.TrimPrefix(path.Clean(r.URL.Path), "/"))
	if e != nil {
		b, _ = webdist.Files.ReadFile("index.html")
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
	} else {
		switch path.Ext(r.URL.Path) {
		case ".js":
			w.Header().Set("Content-Type", "application/javascript; charset=utf-8")
		case ".css":
			w.Header().Set("Content-Type", "text/css; charset=utf-8")
		case ".svg":
			w.Header().Set("Content-Type", "image/svg+xml")
		}
	}
	w.Write(b)
}
func (s *Server) route(w http.ResponseWriter, r *http.Request, p *spec.Project, canEdit bool) {
	parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
	if r.URL.Path == "/api/health" {
		OK(w, map[string]any{"boardId": p.Board.ID, "version": s.Version, "service": "project-board"})
		return
	}
	if len(parts) < 2 {
		http.NotFound(w, r)
		return
	}
	switch parts[1] {
	case "board":
		s.viewer(w, r, p, parts[2:], canEdit)
	case "admin":
		s.admin(w, r, p, parts[2:])
	case "agent":
		s.agent(w, r, p, parts[2:])
	default:
		Fail(w, 404, "NOT_FOUND", fmt.Errorf("接口不存在，请查阅 agent/guide"))
	}
}
func (s *Server) widget(p *spec.Project, id string) (spec.Widget, error) {
	for _, pg := range p.Pages {
		for _, w := range pg.Widgets {
			if w.ID == id {
				return w, nil
			}
		}
	}
	// 面板里的子控件也通过 widgetId 取数，顶层 ID 优先。
	for _, pg := range p.Pages {
		for _, w := range pg.Widgets {
			if w.Type != "panel" {
				continue
			}
			raw, err := json.Marshal(w.Props["widgets"])
			var children []spec.Widget
			if err == nil && json.Unmarshal(raw, &children) == nil {
				for _, child := range children {
					if child.ID == id && id != "" {
						return child, nil
					}
				}
			}
		}
	}
	return spec.Widget{}, fmt.Errorf("控件 %s 不存在", id)
}
func (s *Server) runWidget(r *http.Request, p *spec.Project, id string, filters map[string]any) (any, error) {
	widget, e := s.widget(p, id)
	if e != nil {
		return nil, e
	}
	if len(widget.Queries) > 0 {
		out := map[string]query.Result{}
		for name, raw := range widget.Queries {
			var q query.Query
			if e = json.Unmarshal(raw, &q); e != nil {
				return nil, e
			}
			res, e := query.Run(r.Context(), s.Store, p, q.ForWidget(widget.Type), filters)
			if e != nil {
				return nil, e
			}
			out[name] = res
		}
		return out, nil
	}
	var q query.Query
	if e = json.Unmarshal(widget.Query, &q); e != nil {
		return nil, fmt.Errorf("控件没有有效查询")
	}
	return query.Run(r.Context(), s.Store, p, q.ForWidget(widget.Type), filters)
}
func (s *Server) viewer(w http.ResponseWriter, r *http.Request, p *spec.Project, parts []string, canEdit bool) {
	if len(parts) == 0 && r.Method == "GET" {
		b := p.Board
		b.Settings = map[string]any{}
		for _, k := range []string{"refreshSeconds", "shifts"} {
			b.Settings[k] = p.Board.Settings[k]
		}
		OK(w, map[string]any{"board": b, "boardId": b.ID, "title": b.Title, "theme": b.Theme, "tokens": b.Tokens, "settings": b.Settings, "pages": p.Pages, "canEdit": canEdit})
		return
	}
	if len(parts) == 2 && parts[0] == "pages" && r.Method == "GET" {
		for _, pg := range p.Pages {
			if pg.ID == parts[1] {
				OK(w, pg)
				return
			}
		}
	}
	if len(parts) == 1 && parts[0] == "query" && r.Method == "POST" {
		var req struct {
			WidgetID string         `json:"widgetId"`
			Filters  map[string]any `json:"filters"`
		}
		if e := decode(r, &req); e != nil {
			Fail(w, 400, "INVALID_QUERY", e)
			return
		}
		out, e := s.runWidget(r, p, req.WidgetID, req.Filters)
		if e != nil {
			Fail(w, 422, "QUERY_FAILED", e)
			return
		}
		OK(w, out)
		return
	}
	if len(parts) == 3 && parts[0] == "widgets" && parts[2] == "export" && r.Method == "POST" {
		var req struct {
			Filters map[string]any `json:"filters"`
		}
		if r.ContentLength > 0 {
			if e := decode(r, &req); e != nil {
				respond(w, nil, e)
				return
			}
		}
		out, e := s.runWidget(r, p, parts[1], req.Filters)
		if e != nil {
			Fail(w, 422, "QUERY_FAILED", e)
			return
		}
		res, ok := out.(query.Result)
		if !ok {
			if multiple, yes := out.(map[string]query.Result); yes {
				xlsx(w, excel.ExportQueries(multiple), "控件多查询数据.xlsx")
				return
			}
			Fail(w, 422, "INVALID_QUERY", fmt.Errorf("控件查询结果格式不正确"))
			return
		}
		xlsx(w, excel.ExportResult(res.Columns, res.Rows), "控件数据.xlsx")
		return
	}
	Fail(w, 404, "NOT_FOUND", fmt.Errorf("看板接口不存在"))
}
func parseInt(v string, def int) int {
	n, e := strconv.Atoi(v)
	if e != nil {
		return def
	}
	return n
}
