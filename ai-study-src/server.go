package main

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"mime"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"time"
)

//go:embed web
var web embed.FS

func serve(port int) error {
	dir, err := serviceDir()
	if err != nil {
		return err
	}
	lock, err := tryServiceLock(filepath.Join(dir, "service.lock"))
	if err != nil {
		return err
	}
	if lock == nil {
		return errors.New("当前用户的服务已在运行")
	}
	defer lock.Close()
	host := fmt.Sprintf("127.0.0.1:%d", port)
	listener, err := net.Listen("tcp4", host)
	if err != nil {
		return fmt.Errorf("无法监听 %s，端口可能已被占用，请用 --port N 更换端口：%w", host, err)
	}
	defer listener.Close()
	cat, err := newCatalog(dir)
	if err != nil {
		return err
	}
	assets, err := fs.Sub(web, "web")
	if err != nil {
		return err
	}
	s := instance{Port: port, Token: rand.Text()}
	path := filepath.Join(dir, "instance.json")
	if err := replaceJSON(path, s); err != nil {
		return err
	}
	defer func() {
		var current instance
		if readJSON(path, &current) == nil && current == s {
			os.Remove(path)
		}
	}()
	id, origin := s.id(), s.origin()
	static := http.FileServerFS(assets)
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Cache-Control", "no-store")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Cross-Origin-Resource-Policy", "same-origin")
		h.Set("Referrer-Policy", "same-origin")
		site, from := r.Header.Get("Sec-Fetch-Site"), r.Header.Get("Origin")
		if r.Host != host || (from != "" && from != origin) || (site != "" && site != "same-origin" && site != "none") {
			jsonError(w, 403, "拒绝跨站访问")
			return
		}
		if r.Method == http.MethodGet && r.URL.Path == "/api/instance" {
			h.Set("X-AI-Study-Instance", id)
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if r.Method == http.MethodPost && r.URL.Path == "/api/instance/"+id+"/stop" {
			if subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), []byte("Bearer "+s.Token)) != 1 {
				jsonError(w, http.StatusForbidden, "停服令牌无效")
				return
			}
			h.Set("X-AI-Study-Instance", id)
			w.WriteHeader(http.StatusNoContent)
			stop()
			return
		}
		if r.URL.Path == "/api/libraries" || strings.HasPrefix(r.URL.Path, "/api/libraries/") {
			cat.ServeHTTP(w, r)
			return
		}
		if strings.HasPrefix(r.URL.Path, "/api/") {
			ids := r.URL.Query()["kb"]
			if len(ids) != 1 || ids[0] == "" {
				jsonError(w, 400, "必须指定唯一的知识库 kb")
				return
			}
			p, ok := cat.lookup(ids[0])
			if !ok {
				jsonError(w, 404, "知识库不存在或未加载")
				return
			}
			p.api(w, r)
			return
		}
		if strings.HasSuffix(r.URL.Path, ".js") {
			h.Set("Content-Type", "text/javascript; charset=utf-8")
		}
		if strings.HasSuffix(r.URL.Path, ".css") {
			h.Set("Content-Type", "text/css; charset=utf-8")
		}
		static.ServeHTTP(w, r)
	})
	server := http.Server{Handler: handler, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 60 * time.Second, IdleTimeout: 60 * time.Second}
	done := make(chan error, 1)
	go func() {
		err := server.Serve(listener)
		if errors.Is(err, http.ErrServerClosed) {
			err = nil
		}
		stop()
		done <- err
	}()
	go runTray(ctx, origin, cat, stop)
	json.NewEncoder(os.Stdout).Encode("")
	os.Stdout.Close()
	<-ctx.Done()
	timeout, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	return errors.Join(server.Shutdown(timeout), <-done)
}

func jsonError(w http.ResponseWriter, status int, message string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(map[string]string{"error": message})
}

type webState struct {
	*State
	Paths    map[string]string `json:"paths"`
	Rendered map[string]string `json:"rendered"`
}

func (p project) webState(s *State, err error) (*webState, error) {
	if err != nil {
		return nil, err
	}
	paths, err := p.recordPaths(s)
	if err != nil {
		return nil, err
	}
	rendered := make(map[string]string)
	render := func(id, source string) {
		if source == "" {
			return
		}
		if result, err := markdownHTML([]byte(source)); err == nil {
			rendered[id] = result
		}
	}
	for _, t := range s.Topics {
		render(t.ID, t.Description)
		paths[t.ID] = filepath.Dir(paths[t.ID])
	}
	for _, n := range s.Nodes {
		render(n.ID, n.Notes)
	}
	for _, item := range s.Summaries {
		render(item.ID, item.Content)
		if item.NodeID == "" {
			// 未归类 in v2/v3; the shared summaries directory in v1.
			paths["other:"+item.TopicID] = filepath.Dir(paths[item.ID])
		}
	}
	return &webState{State: s, Paths: paths, Rendered: rendered}, nil
}

func (p project) api(w http.ResponseWriter, r *http.Request) {
	var result any
	var err error
	query := r.URL.Query()
	switch r.Method + " " + r.URL.Path {
	case "GET /api/state":
		result, err = p.webState(p.state())
	case "GET /api/search":
		if query.Get("topicId") == "" {
			jsonError(w, 400, "必须提供 topicId")
			return
		}
		result, err = p.search(query.Get("topicId"), query.Get("q"))
	case "GET /api/image":
		p.serveImage(w, r)
		return
	case "POST /api/apply", "POST /api/markdown":
		if typ, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type")); typ != "application/json" {
			jsonError(w, 415, "请提交 application/json")
			return
		}
		data, readErr := io.ReadAll(http.MaxBytesReader(w, r.Body, 8<<20))
		if readErr != nil {
			jsonError(w, 400, readErr.Error())
			return
		}
		if r.URL.Path == "/api/markdown" {
			result, err = renderMarkdown(data)
		} else {
			result, err = p.webState(p.apply(data))
		}
	default:
		jsonError(w, 404, "接口或请求方法不正确")
		return
	}
	if err != nil {
		jsonError(w, 400, err.Error())
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	json.NewEncoder(w).Encode(result)
}
