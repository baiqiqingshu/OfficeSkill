package main

import (
	"bytes"
	"crypto/rand"
	"embed"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"log"
	"mime"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
	"unicode/utf8"
)

//go:embed web
var assets embed.FS

func fail(w http.ResponseWriter, code int, message string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(map[string]string{"error": message})
}

func (s *store) api(w http.ResponseWriter, r *http.Request, origin string) {
	var doc document
	var err error
	switch r.Method {
	case http.MethodGet:
		doc, err = s.read()
	case http.MethodPut:
		if r.Header.Get("Origin") != origin {
			fail(w, 403, "只允许当前页面保存")
			return
		}
		if s.dir == nil {
			fail(w, 403, "示例沙盒不写入磁盘，请下载 Markdown")
			return
		}
		if media, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type")); media != "application/json" {
			fail(w, 415, "请使用 application/json")
			return
		}
		body, readErr := io.ReadAll(http.MaxBytesReader(w, r.Body, 2*maxSize))
		if readErr != nil {
			fail(w, 413, "请求过大或读取失败")
			return
		}
		var update struct {
			Text     *string `json:"text"`
			Revision string  `json:"revision"`
		}
		decoder := json.NewDecoder(bytes.NewReader(body))
		decoder.DisallowUnknownFields()
		if !utf8.Valid(body) || decoder.Decode(&update) != nil || decoder.Decode(new(any)) != io.EOF ||
			update.Text == nil || update.Revision == "" {
			fail(w, 400, "需要包含 text 和 revision 的 JSON 对象")
			return
		}
		doc, err = s.save(*update.Text, update.Revision)
	default:
		w.Header().Set("Allow", "GET, PUT")
		fail(w, 405, "不支持此请求方法")
		return
	}
	switch {
	case errors.Is(err, errConflict):
		fail(w, 409, err.Error())
	case errors.Is(err, errInvalid):
		fail(w, 400, err.Error())
	case err != nil:
		log.Println(err)
		fail(w, 500, "文件读写失败，请检查文件是否存在、被占用或无权限")
	default:
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		json.NewEncoder(w).Encode(doc)
	}
}

func (s *store) handler(host, prefix string) http.Handler {
	origin := "http://" + host
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Cache-Control", "no-store")
		h.Set("Referrer-Policy", "same-origin")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
		name, ok := strings.CutPrefix(r.URL.Path, prefix)
		if r.Host != host || !ok {
			fail(w, 404, "地址无效")
			return
		}
		if from := r.Header.Get("Origin"); from != "" && from != origin {
			fail(w, 403, "不允许跨域访问")
			return
		}
		if name == "api/document" {
			s.api(w, r, origin)
			return
		}
		if name == "" {
			name = "index.html"
		}
		if !fs.ValidPath(name) || (r.Method != "GET" && r.Method != "HEAD") {
			fail(w, 404, "地址无效")
			return
		}
		data, err := assets.ReadFile("web/" + name)
		if err != nil {
			fail(w, 404, "资源不存在")
			return
		}
		// Windows 注册表可能把 ES 模块映射为 text/plain。
		switch filepath.Ext(name) {
		case ".js", ".mjs":
			h.Set("Content-Type", "text/javascript; charset=utf-8")
		case ".css":
			h.Set("Content-Type", "text/css; charset=utf-8")
		case ".html":
			h.Set("Content-Type", "text/html; charset=utf-8")
		}
		http.ServeContent(w, r, name, time.Time{}, bytes.NewReader(data))
	})
}

func run() error {
	noOpen := flag.Bool("no-open", false, "不自动打开浏览器")
	flag.Usage = func() { fmt.Fprintln(os.Stderr, "用法：case-map.exe [--no-open] [文件.md]") }
	flag.Parse()
	s := &store{}
	switch flag.NArg() {
	case 0:
	case 1:
		var err error
		s, err = openStore(flag.Arg(0))
		if err != nil {
			return err
		}
		defer s.dir.Close()
		if _, err := s.read(); err != nil {
			return err
		}
	default:
		return errors.New("用法：case-map.exe [--no-open] [文件.md]")
	}
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return err
	}
	host := listener.Addr().String()
	prefix := "/" + rand.Text() + "/"
	url := "http://" + host + prefix
	fmt.Println(url)
	if !*noOpen {
		go func() {
			system := filepath.Join(os.Getenv("SystemRoot"), "System32")
			cmd := exec.Command(filepath.Join(system, "rundll32.exe"), "url.dll,FileProtocolHandler", url)
			cmd.Dir = system
			if err := cmd.Run(); err != nil {
				log.Println("请手动打开上述网址：", err)
			}
		}()
	}
	server := http.Server{
		Handler:           s.handler(host, prefix),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       30 * time.Second,
		IdleTimeout:       time.Minute,
	}
	return server.Serve(listener)
}

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}
