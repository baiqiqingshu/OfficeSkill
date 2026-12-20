package main

import (
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"mime"
	"net"
	"net/http"
	"os"
	"os/exec"
	"strings"
	"time"
)

//go:embed web
var web embed.FS

func (p project) serve(openBrowser bool) error {
	if _, err := p.state(); err != nil {
		return err
	}
	assets, err := fs.Sub(web, "web")
	if err != nil {
		return err
	}
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return err
	}
	defer listener.Close()
	host := listener.Addr().String()
	origin := "http://" + host
	static := http.FileServerFS(assets)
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
		if strings.HasPrefix(r.URL.Path, "/api/") {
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
	fmt.Println(origin)
	if openBrowser {
		cmd := exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", origin)
		if err := cmd.Start(); err != nil {
			log.Printf("请手动打开上述网址: %v", err)
		} else {
			go cmd.Wait()
		}
	}
	return server.Serve(listener)
}

func jsonError(w http.ResponseWriter, status int, message string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(map[string]string{"error": message})
}

func (p project) api(w http.ResponseWriter, r *http.Request) {
	var result any
	var err error
	query := r.URL.Query()
	switch r.Method + " " + r.URL.Path {
	case "GET /api/state":
		result, err = p.state()
	case "GET /api/search":
		result, err = p.search(query.Get("topicId"), query.Get("q"))
	case "GET /api/doc":
		result, err = p.document(query.Get("id"))
	case "POST /api/apply":
		if typ, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type")); typ != "application/json" {
			jsonError(w, 415, "请提交 application/json")
			return
		}
		data, readErr := io.ReadAll(http.MaxBytesReader(w, r.Body, 8<<20))
		if readErr != nil {
			jsonError(w, 400, readErr.Error())
			return
		}
		result, err = p.apply(data)
	case "POST /api/import":
		r.Body = http.MaxBytesReader(w, r.Body, 33<<20)
		result, err = p.importDocument(r)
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

func (p project) document(id string) (map[string]string, error) {
	s, err := p.state()
	if err != nil {
		return nil, err
	}
	for _, d := range s.Docs {
		if d.ID == id {
			b, err := os.ReadFile(p.docPath(d.ID))
			if err != nil {
				return nil, err
			}
			return map[string]string{"text": string(b)}, nil
		}
	}
	return nil, errors.New("资料不存在")
}

func (p project) importDocument(r *http.Request) (*State, error) {
	if err := r.ParseMultipartForm(8 << 20); err != nil {
		return nil, err
	}
	defer r.MultipartForm.RemoveAll()
	value := func(key string) string { return strings.TrimSpace(r.PostForm.Get(key)) }
	d := Doc{TopicID: value("topicId"), NodeID: value("nodeId"), Title: value("title"), Source: value("url")}
	files := r.MultipartForm.File["file"]
	if len(files) > 1 || (len(files) == 1) == (d.Source != "") {
		return nil, errors.New("请提供一个文件或一个网址，二选一")
	}
	var text string
	var err error
	if len(files) == 1 {
		file := files[0]
		if file.Size > 32<<20 {
			return nil, errors.New("文件超过 32 MiB")
		}
		f, err := file.Open()
		if err != nil {
			return nil, err
		}
		defer f.Close()
		b, err := io.ReadAll(f)
		if err != nil {
			return nil, err
		}
		d.Source = file.Filename
		text, err = extractDocument(d.Source, b)
		if err != nil {
			return nil, err
		}
	} else {
		var title string
		title, text, err = fetchDocument(d.Source)
		if err != nil {
			return nil, err
		}
		if d.Title == "" {
			d.Title = strings.TrimSpace(title)
		}
	}
	if d.Title == "" {
		d.Title = d.Source
	}
	return p.transact(nil, &d, text)
}
