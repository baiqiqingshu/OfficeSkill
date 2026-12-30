package main

import (
	"bytes"
	"io/fs"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
)

func (p project) serveImage(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	name := strings.ReplaceAll(r.URL.Query().Get("path"), `\`, "/")
	name = strings.TrimPrefix(name, "./")
	if !fs.ValidPath(name) || strings.ContainsAny(name, ":\x00") || !filepath.IsLocal(name) {
		http.NotFound(w, r)
		return
	}
	first, rest, _ := strings.Cut(name, "/")
	if strings.EqualFold(first, filepath.Base(string(p))) || strings.EqualFold(first, "knowledge-base") {
		switch first {
		case "knowledge", "attachments", "images", "assets":
			// A directory name takes precedence over a matching project name.
		default:
			name = rest
		}
	}
	prefix := ""
	if strings.HasPrefix(name, "knowledge/") {
		prefix = "knowledge/"
		name = strings.TrimPrefix(name, prefix)
	}
	dir, file, ok := strings.Cut(name, "/")
	if !ok || (dir != "attachments" && dir != "images" && dir != "assets") {
		http.NotFound(w, r)
		return
	}

	var contentType string
	switch strings.ToLower(path.Ext(file)) {
	case ".png":
		contentType = "image/png"
	case ".jpg", ".jpeg":
		contentType = "image/jpeg"
	case ".gif":
		contentType = "image/gif"
	case ".webp":
		contentType = "image/webp"
	default:
		http.NotFound(w, r)
		return
	}

	root, err := os.OpenRoot(string(p))
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer root.Close()

	// Reject linked attachment roots, then confine all lookups to that directory.
	for _, d := range strings.Split(prefix+dir, "/") {
		info, err := root.Lstat(d)
		if err != nil || !info.IsDir() {
			http.NotFound(w, r)
			return
		}
		root, err = root.OpenRoot(d)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		defer root.Close()
	}

	f, err := root.Open(filepath.FromSlash(file))
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil || !info.Mode().IsRegular() {
		http.NotFound(w, r)
		return
	}
	// The path is confined above; read the content through the bridge so that
	// transparently encrypted images are served and sniffed as plaintext.
	data, err := readFile(filepath.Join(string(p), filepath.FromSlash(prefix+dir), filepath.FromSlash(file)))
	if err != nil || http.DetectContentType(data) != contentType {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeContent(w, r, path.Base(file), info.ModTime(), bytes.NewReader(data))
}
