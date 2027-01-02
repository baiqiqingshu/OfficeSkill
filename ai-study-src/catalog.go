package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"sync"
)

type library struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Path string `json:"path"`
}

type catalogConfig struct {
	Paths    []string `json:"paths"`
	Scans    []string `json:"scans"`
	Excluded []string `json:"excluded"`
}

type catalogView struct {
	Libraries []library `json:"libraries"`
	Scans     []string  `json:"scans"`
	Selected  string    `json:"selected,omitempty"`
}

type catalog struct {
	dir  string
	mu   sync.RWMutex
	view catalogView
}

func newCatalog(configDir string) (*catalog, error) {
	if err := os.MkdirAll(configDir, 0700); err != nil {
		return nil, err
	}
	c := &catalog{dir: configDir}
	if _, err := c.update("refresh", ""); err != nil {
		return nil, err
	}
	return c, nil
}

func (c *catalog) lookup(id string) (project, bool) {
	c.mu.RLock()
	defer c.mu.RUnlock()
	for _, lib := range c.view.Libraries {
		if lib.ID == id {
			return project(lib.Path), true
		}
	}
	return "", false
}

func (c *catalog) list() []library {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return slices.Clone(c.view.Libraries)
}

func libraryID(path string) string {
	path = filepath.Clean(path)
	if runtime.GOOS == "windows" {
		path = strings.ToLower(path)
	}
	sum := sha256.Sum256([]byte(path))
	return hex.EncodeToString(sum[:16])
}

func catalogDir(path string) (string, error) {
	// Reject network and device prefixes before cleaning can hide them.
	slash := strings.ReplaceAll(path, `\`, "/")
	if !filepath.IsAbs(path) || strings.HasPrefix(slash, "//") ||
		(runtime.GOOS == "windows" && (len(filepath.VolumeName(path)) != 2 || strings.Contains(path[2:], ":"))) {
		return "", errors.New("请提供本机绝对目录路径")
	}
	path = filepath.Clean(path)
	// Check from the volume root down so even an intermediate junction or
	// symlink cannot redirect a scan to another machine.
	root := filepath.VolumeName(path) + string(filepath.Separator)
	dir := root
	for _, part := range strings.Split(strings.TrimPrefix(path, root), string(filepath.Separator)) {
		dir = filepath.Join(dir, part)
		if err := checkDir(dir); err != nil {
			return "", err
		}
	}
	return path, nil
}

// Never use state/transact for discovery: they can migrate legacy data.
func inspectLibrary(path string) error {
	p := project(path)
	if err := checkDir(p.knowledgeDir()); err != nil {
		return err
	}
	var format string
	if err := readJSON(p.marker(), &format); err != nil {
		return err
	}
	_, err := p.loadKnowledge(format)
	return err
}

func (cfg catalogConfig) discover() catalogView {
	view := catalogView{Libraries: []library{}, Scans: slices.Clone(cfg.Scans)}
	seen := make(map[string]bool)
	for _, id := range cfg.Excluded {
		seen[id] = true
	}
	add := func(path string) {
		id := libraryID(path)
		if seen[id] || inspectLibrary(path) != nil {
			return
		}
		seen[id] = true
		view.Libraries = append(view.Libraries, library{id, filepath.Base(path), path})
	}
	for _, path := range cfg.Paths {
		if root, err := catalogDir(path); err == nil {
			add(root)
		}
	}
	for _, path := range cfg.Scans {
		root, err := catalogDir(path)
		if err != nil {
			continue
		}
		add(root)
		entries, _ := os.ReadDir(root)
		for _, entry := range entries {
			if entry.IsDir() {
				add(filepath.Join(root, entry.Name()))
			}
		}
	}
	return view
}

func readCatalogConfig(file string) (catalogConfig, error) {
	cfg := &catalogConfig{[]string{}, []string{}, []string{}}
	if err := readJSON(file, &cfg); err != nil && !os.IsNotExist(err) {
		return catalogConfig{}, err
	}
	if cfg == nil {
		return catalogConfig{}, errors.New("catalog.json 必须是 JSON 对象")
	}
	if cfg.Scans == nil {
		cfg.Scans = []string{}
	}
	return *cfg, nil
}

// Serialize read-modify-replace across processes as well as goroutines.
// Only publish a fresh immutable view once the config change has succeeded.
func (c *catalog) update(op, arg string) (catalogView, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	lock, err := lockProject(filepath.Join(c.dir, "catalog.lock"))
	if err != nil {
		return catalogView{}, err
	}
	defer lock.Close()
	file := filepath.Join(c.dir, "catalog.json")
	cfg, err := readCatalogConfig(file)
	if err != nil {
		return catalogView{}, err
	}
	selected := ""
	switch op {
	case "load", "scan":
		path, err := catalogDir(arg)
		if err != nil {
			return catalogView{}, err
		}
		id := libraryID(path)
		paths := &cfg.Scans
		if op == "load" {
			selected = id
			cfg.Excluded = slices.DeleteFunc(cfg.Excluded, func(s string) bool { return s == id })
			paths = &cfg.Paths
		}
		if !slices.ContainsFunc(*paths, func(s string) bool { return libraryID(s) == id }) {
			*paths = append(*paths, path)
		}
	case "unscan":
		// Match the registration without touching a potentially offline directory.
		id := libraryID(arg)
		n := len(cfg.Scans)
		cfg.Scans = slices.DeleteFunc(cfg.Scans, func(s string) bool { return libraryID(s) == id })
		if len(cfg.Scans) == n {
			return catalogView{}, errors.New("未找到该扫描路径")
		}
	case "unload":
		if !slices.ContainsFunc(c.view.Libraries, func(l library) bool { return l.ID == arg }) {
			return catalogView{}, errors.New("未找到该知识库")
		}
		cfg.Paths = slices.DeleteFunc(cfg.Paths, func(s string) bool { return libraryID(s) == arg })
		if !slices.Contains(cfg.Excluded, arg) {
			cfg.Excluded = append(cfg.Excluded, arg)
		}
	}
	view := cfg.discover()
	if selected != "" && !slices.ContainsFunc(view.Libraries, func(l library) bool { return l.ID == selected }) {
		return catalogView{}, errors.New("目录中没有有效的知识库")
	}
	if op != "refresh" {
		if err := replaceJSON(file, cfg); err != nil {
			return catalogView{}, err
		}
	}
	c.view = view
	view.Selected = selected
	return view, nil
}

func (c *catalog) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	var view catalogView
	switch r.Method + " " + r.URL.Path {
	case "GET /api/libraries":
		c.mu.RLock()
		view = c.view
		c.mu.RUnlock()
	case "POST /api/libraries/load", "POST /api/libraries/scan",
		"POST /api/libraries/unscan", "POST /api/libraries/unload", "POST /api/libraries/refresh":
		if typ, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || typ != "application/json" {
			jsonError(w, 415, "请提交 application/json")
			return
		}
		data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 256<<10))
		if err != nil {
			jsonError(w, 400, err.Error())
			return
		}
		op := strings.TrimPrefix(r.URL.Path, "/api/libraries/")
		fields := map[string]string{"load": "path", "scan": "path", "unscan": "path", "unload": "id"}
		key := fields[op]
		var body map[string]string
		if err := decodeJSON(data, &body); err != nil || body == nil ||
			(key == "" && len(body) != 0) || (key != "" && (len(body) != 1 || body[key] == "")) {
			jsonError(w, 400, "请求参数不正确")
			return
		}
		view, err = c.update(op, body[key])
		if err != nil {
			jsonError(w, 400, err.Error())
			return
		}
	default:
		jsonError(w, 404, "接口或请求方法不正确")
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	json.NewEncoder(w).Encode(view)
}
