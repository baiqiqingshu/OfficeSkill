package main

import (
	"context"
	"crypto/rand"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

type desktopDocument struct {
	document
	ID    string `json:"id"`
	Path  string `json:"path"`
	Error string `json:"error"`
}

func (s *store) desktopDocument(id string, doc document) desktopDocument {
	return desktopDocument{document: doc, ID: id, Path: filepath.Join(s.dir.Name(), s.name)}
}

// 绑定只接受会话 ID。文件路径仅来自默认位置、启动参数、系统对话框或原生拖放。
type Desktop struct {
	ctx     context.Context
	initial []string
	mu      sync.Mutex
	files   map[string]*store
	closing atomic.Bool
}

func runDesktop(paths []string) error {
	web, err := fs.Sub(assets, "web")
	if err != nil {
		return err
	}
	d := &Desktop{initial: paths, files: make(map[string]*store)}
	return wails.Run(&options.App{
		Title: "用例脑图", Width: 1280, Height: 820, MinWidth: 800, MinHeight: 520,
		Frameless:   true,
		AssetServer: &assetserver.Options{Assets: web, Middleware: secureHeaders},
		DragAndDrop: &options.DragAndDrop{EnableFileDrop: true},
		Bind:        []interface{}{d},
		OnStartup: func(ctx context.Context) {
			d.ctx = ctx
			runtime.OnFileDrop(ctx, func(_, _ int, files []string) {
				runtime.EventsEmit(ctx, "desktop:files", d.load(files))
			})
		},
		OnDomReady: func(ctx context.Context) {
			// Windows 还需注册 WebView2 的 drop 监听，路径由 Go 处理。
			runtime.WindowExecJS(ctx, `window.runtime.OnFileDrop(() => {}, false)`)
		},
		OnBeforeClose: func(ctx context.Context) bool {
			if d.closing.Load() {
				return false
			}
			runtime.EventsEmit(ctx, "desktop:close")
			return true
		},
		OnShutdown: func(context.Context) {
			d.mu.Lock()
			defer d.mu.Unlock()
			for _, s := range d.files {
				s.dir.Close()
			}
		},
	})
}

func (d *Desktop) FinishClose() {
	d.closing.Store(true)
	runtime.Quit(d.ctx)
}

func (d *Desktop) Initial() []desktopDocument {
	if len(d.initial) != 0 {
		return d.load(d.initial)
	}
	const name = "用例脑图.md"
	config, err := os.UserConfigDir()
	if err != nil {
		return []desktopDocument{{document: document{Name: name}, Error: "无法获取用户配置目录：" + err.Error()}}
	}
	path := filepath.Join(config, "case-map", name)
	if err := ensureDefaultDocument(path); err != nil {
		return []desktopDocument{{document: document{Name: name}, Path: path, Error: "无法初始化默认文件 " + path + "：" + err.Error()}}
	}
	return d.load([]string{path})
}

func ensureDefaultDocument(path string) error {
	if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
		return err
	}
	s, err := openStore(path)
	if err != nil {
		return err
	}
	defer s.dir.Close()
	if _, err := s.dir.Lstat(s.name); !errors.Is(err, os.ErrNotExist) {
		return err
	}
	// 空版本只允许原子新建；若其他实例抢先创建，交给 load 读取并校验。
	_, err = s.write(example, "")
	if errors.Is(err, errConflict) {
		return nil
	}
	return err
}

var markdownFilter = []runtime.FileFilter{{DisplayName: "Markdown (*.md)", Pattern: "*.md"}}

func (d *Desktop) Open() ([]desktopDocument, error) {
	paths, err := runtime.OpenMultipleFilesDialog(d.ctx, runtime.OpenDialogOptions{
		Title: "打开用例脑图", Filters: markdownFilter,
	})
	if err != nil {
		return nil, err
	}
	return d.load(paths), nil
}

func (d *Desktop) load(paths []string) []desktopDocument {
	d.mu.Lock()
	defer d.mu.Unlock()
	result := make([]desktopDocument, 0, len(paths))
	for _, path := range paths {
		item, err := d.open(path)
		if err != nil {
			item.Name = filepath.Base(path)
			item.Path, _ = filepath.Abs(path)
			item.Error = err.Error()
		}
		result = append(result, item)
	}
	return result
}

func (d *Desktop) open(path string) (desktopDocument, error) {
	s, err := openStore(path)
	if err != nil {
		return desktopDocument{}, err
	}
	doc, err := s.read()
	if err != nil {
		s.dir.Close()
		return desktopDocument{}, err
	}
	for id, old := range d.files {
		if strings.EqualFold(old.dir.Name(), s.dir.Name()) && strings.EqualFold(old.name, s.name) {
			old.dir.Close()
			d.files[id] = s
			return s.desktopDocument(id, doc), nil
		}
	}
	id := rand.Text()
	d.files[id] = s
	return s.desktopDocument(id, doc), nil
}

var errUnknown = errors.New("文件未打开，请重新选择")

func (d *Desktop) Read(id string) (desktopDocument, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	s := d.files[id]
	if s == nil {
		return desktopDocument{}, errUnknown
	}
	doc, err := s.read()
	return s.desktopDocument(id, doc), err
}

func (d *Desktop) Save(id, text, revision string) (desktopDocument, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	s := d.files[id]
	if s == nil {
		return desktopDocument{}, errUnknown
	}
	doc, err := s.save(text, revision)
	return s.desktopDocument(id, doc), err
}

func (d *Desktop) Release(id string) error {
	if id == "" {
		return nil
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	s := d.files[id]
	if s == nil {
		return nil
	}
	delete(d.files, id)
	return s.dir.Close()
}

func (d *Desktop) Export(name, text string) (bool, error) {
	return d.exportFile(name, text, ".md", runtime.SaveDialogOptions{
		Title: "导出 Markdown", Filters: markdownFilter,
	})
}

func (d *Desktop) ExportCSV(filename, text string) (bool, error) {
	return d.exportFile(filename, text, ".csv", runtime.SaveDialogOptions{
		Title:   "导出 CSV",
		Filters: []runtime.FileFilter{{DisplayName: "CSV (*.csv)", Pattern: "*.csv"}},
	})
}

func (d *Desktop) exportFile(name, text, suffix string, options runtime.SaveDialogOptions) (bool, error) {
	if !validFilename(name, suffix) {
		name = "用例脑图" + suffix
	}
	if err := validateOutput(name, text); err != nil {
		return false, err
	}
	options.DefaultFilename = name
	path, err := runtime.SaveFileDialog(d.ctx, options)
	if err != nil || path == "" {
		return false, err
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	s, err := openLocalStore(path, suffix)
	if err != nil {
		return false, err
	}
	defer s.dir.Close()
	info, err := s.dir.Lstat(s.name)
	if errors.Is(err, os.ErrNotExist) {
		_, err = s.write(text, "")
		return err == nil, err
	}
	if err != nil {
		return false, err
	}
	for _, opened := range d.files {
		if src, err := opened.dir.Lstat(opened.name); err == nil && os.SameFile(info, src) {
			return false, errors.New("副本不能覆盖已打开的文件，请选择其他文件名")
		}
	}
	current, err := s.read()
	if err != nil {
		return false, err
	}
	_, err = s.save(text, current.Revision)
	return err == nil, err
}
