package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"html"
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

func address(port int) string { return fmt.Sprintf("127.0.0.1:%d", port) }

func (p project) tokenPath(port int) string {
	return filepath.Join(p.knowledgeDir(), fmt.Sprintf(".server-%d", port))
}

// A copied library or stale token must not authorize stopping another instance.
func (p project) instanceID(port int, token string) string {
	return fmt.Sprintf("%x", sha256.Sum256([]byte(p.tokenPath(port)+"\x00"+token)))
}

func instanceClient() *http.Client {
	return &http.Client{
		Transport:     &http.Transport{Proxy: nil},
		Timeout:       4 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
}

func probeInstance(client *http.Client, base string) (string, error) {
	resp, err := client.Get(base)
	if err != nil {
		return "", err
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusNoContent {
		return "", nil
	}
	return resp.Header.Get("X-AI-Study-Instance"), nil
}

func (p project) startServer(port int) error {
	host := address(port)
	// Only launch when we can bind the same address as serve.
	listener, err := net.Listen("tcp4", host)
	launch := err == nil
	if launch {
		listener.Close()
		if err := p.launchBackground(port); err != nil {
			return err
		}
	}
	client := instanceClient()
	defer client.CloseIdleConnections()
	deadline := time.Now().Add(10 * time.Second)
	for {
		client.Timeout = min(4*time.Second, time.Until(deadline))
		if client.Timeout <= 0 {
			return fmt.Errorf("等待 %s 本库服务启动超时", host)
		}
		id, err := probeInstance(client, "http://"+host+"/api/instance")
		if err == nil {
			// serve writes a fresh token before answering the first request.
			var token string
			if readJSON(p.tokenPath(port), &token) == nil && token != "" && id == p.instanceID(port, token) {
				fmt.Println("http://" + address(port))
				return nil
			}
		}
		if err == nil || !launch {
			return fmt.Errorf("%s 已被占用或不可用，无法确认是本库服务，请用 --port N 更换端口", host)
		}
		time.Sleep(100 * time.Millisecond)
	}
}

func (p project) stopServer(port int) error {
	host := address(port)
	var token string
	if err := checkDir(p.knowledgeDir()); err != nil {
		return err
	}
	if err := readJSON(p.tokenPath(port), &token); err != nil || token == "" {
		return fmt.Errorf("本库在 %s 没有可用的停服令牌，请核对 --port", host)
	}
	id := p.instanceID(port, token)
	client := instanceClient()
	defer client.CloseIdleConnections()
	// Verify the listener before sending any credential or destructive request.
	base := "http://" + host + "/api/instance"
	actual, err := probeInstance(client, base)
	if err != nil {
		return fmt.Errorf("无法连接本库服务：%w", err)
	}
	if actual != id {
		return fmt.Errorf("%s 不是本库服务，拒绝停止", host)
	}
	req, err := http.NewRequest(http.MethodPost, base+"/"+id+"/stop", nil)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusNoContent || resp.Header.Get("X-AI-Study-Instance") != id {
		return fmt.Errorf("%s 未确认停止请求", host)
	}
	fmt.Printf("本库服务正在停止：%s\n", host)
	return nil
}

func (p project) serve(mode string, port int) error {
	host := address(port)
	listener, err := net.Listen("tcp4", host)
	if err != nil {
		return fmt.Errorf("无法监听 %s，端口可能已被占用，请用 --port N 更换端口：%w", host, err)
	}
	defer listener.Close()
	if _, err := p.state(); err != nil {
		return err
	}
	assets, err := fs.Sub(web, "web")
	if err != nil {
		return err
	}
	index, err := fs.ReadFile(assets, "index.html")
	if err != nil {
		return err
	}
	title := fmt.Sprintf("AI 伴学 · %s · %d", filepath.Base(string(p)), port)
	page := strings.Replace(string(index), "<title>AI 伴学</title>", "<title>"+html.EscapeString(title)+"</title>", 1)
	token := rand.Text()
	path := p.tokenPath(port)
	if err := replaceJSON(path, token); err != nil {
		return err
	}
	id := p.instanceID(port, token)
	origin := "http://" + host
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
			if subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), []byte("Bearer "+token)) != 1 {
				jsonError(w, http.StatusForbidden, "停服令牌无效")
				return
			}
			h.Set("X-AI-Study-Instance", id)
			w.WriteHeader(http.StatusNoContent)
			stop()
			return
		}
		if strings.HasPrefix(r.URL.Path, "/api/") {
			p.api(w, r)
			return
		}
		if r.URL.Path == "/" {
			h.Set("Content-Type", "text/html; charset=utf-8")
			http.ServeContent(w, r, "index.html", time.Time{}, strings.NewReader(page))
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
	drained := make(chan error, 1)
	go func() {
		<-ctx.Done()
		// Remove our token before releasing the port to the next instance.
		var current string
		if readJSON(path, &current) == nil && current == token {
			os.Remove(path)
		}
		timeout, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		drained <- server.Shutdown(timeout)
	}()
	var launchErr error
	switch mode {
	case "--desktop":
		cacheKey := fmt.Sprintf("%x-%d", sha256.Sum256([]byte(filepath.Clean(string(p)))), port)
		launchErr = runDesktop(ctx, origin, title, cacheKey)
		if errors.Is(launchErr, context.Canceled) && ctx.Err() != nil {
			launchErr = nil
		}
	case "serve":
		fmt.Println(origin)
		<-ctx.Done()
	default:
		if err := openBrowser(origin); err != nil {
			launchErr = fmt.Errorf("无法打开默认浏览器，请使用 ai-study.exe serve 手动启动：%w", err)
		} else {
			<-ctx.Done()
		}
	}
	stop()
	return errors.Join(launchErr, <-drained, <-done)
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
