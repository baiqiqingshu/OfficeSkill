package main

import (
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	_ "embed"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"unicode/utf8"
)

// build.mjs 将技能示例放到临时构建目录，不在源码中维护第二份。
//
//go:embed example.md
var example string

const maxSize = 16 << 20

var (
	errConflict = errors.New("原文件已更改或移除，请先下载当前编辑内容，再重新加载")
	errInvalid  = errors.New("需要不超过 16 MiB 的 UTF-8 Markdown 文本")
)

type document struct {
	Name     string `json:"name"`
	Text     string `json:"text"`
	Revision string `json:"revision"`
}

func snapshot(name, text string) document {
	return document{name, text, fmt.Sprintf("%x", sha256.Sum256([]byte(text)))}
}

type store struct {
	mu   sync.Mutex
	dir  *os.Root
	name string
}

func openStore(path string) (*store, error) {
	full, err := filepath.Abs(path)
	if err != nil {
		return nil, err
	}
	name := filepath.Base(full)
	if path == "" || strings.HasPrefix(full, `\\`) ||
		strings.Contains(name, ":") || !strings.EqualFold(filepath.Ext(name), ".md") {
		return nil, errors.New("请指定本机已有的 .md 文件")
	}
	dir, err := os.OpenRoot(filepath.Dir(full))
	if err != nil {
		return nil, err
	}
	return &store{dir: dir, name: name}, nil
}

func (s *store) read() (document, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.dir == nil {
		return snapshot("", example), nil
	}
	return s.readFile()
}

func (s *store) readFile() (document, error) {
	info, err := s.dir.Lstat(s.name)
	if err != nil {
		return document{}, err
	}
	if !info.Mode().IsRegular() {
		return document{}, errors.New("只支持普通文件，不支持链接")
	}
	f, err := s.dir.Open(s.name)
	if err != nil {
		return document{}, err
	}
	defer f.Close()
	current, err := f.Stat()
	if err != nil {
		return document{}, err
	}
	if !os.SameFile(info, current) {
		return document{}, errConflict
	}
	data, err := io.ReadAll(io.LimitReader(f, maxSize+1))
	if err != nil {
		return document{}, err
	}
	if len(data) > maxSize || !utf8.Valid(data) || bytes.IndexByte(data, 0) >= 0 {
		return document{}, errInvalid
	}
	return snapshot(s.name, string(data)), nil
}

func (s *store) save(text, revision string) (document, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.dir == nil {
		return document{}, errors.New("沙盒不能写入磁盘")
	}
	if len(text) > maxSize || !utf8.ValidString(text) || strings.ContainsRune(text, 0) {
		return document{}, errInvalid
	}

	// 先写完同目录临时文件，再核对磁盘内容并替换，不截断原件。
	temp := ".case-map-" + rand.Text() + ".tmp"
	f, err := s.dir.OpenFile(temp, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return document{}, err
	}
	if _, err = f.WriteString(text); err == nil {
		err = f.Sync()
	}
	if closeErr := f.Close(); err == nil {
		err = closeErr
	}
	if err == nil {
		var current document
		current, err = s.readFile()
		if errors.Is(err, os.ErrNotExist) || errors.Is(err, errInvalid) ||
			(err == nil && current.Revision != revision) {
			err = errConflict
		}
	}
	if err == nil {
		err = s.dir.Rename(temp, s.name)
	}
	if err != nil {
		s.dir.Remove(temp)
		return document{}, err
	}
	return snapshot(s.name, text), nil
}
