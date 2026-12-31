package main

import (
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
	"unicode"
	"unicode/utf8"
)

// build.mjs 将技能示例放到临时构建目录，不在源码中维护第二份。
//
//go:embed example.md
var example string

const maxSize = 16 << 20

var (
	errConflict = errors.New("保存冲突：原文件已更改或移除，请先另存副本，再重新加载")
	errInvalid  = errors.New("需要非空的 UTF-8 Markdown 文本，不能包含二进制控制字符")
	errTooLarge = errors.New("Markdown 文件不能超过 16 MiB")
)

type document struct {
	Name     string `json:"name"`
	Text     string `json:"text"`
	Revision string `json:"revision"`
}

func snapshot(name, text string) document {
	return document{name, text, fmt.Sprintf("%x", sha256.Sum256([]byte(text)))}
}

func validName(name string) bool {
	ext := filepath.Ext(name)
	return utf8.ValidString(name) && filepath.IsLocal(name) &&
		!strings.ContainsAny(name, `\/:*?"<>|`) && strings.IndexFunc(name, unicode.IsControl) < 0 &&
		strings.EqualFold(ext, ".md") && strings.Trim(strings.TrimSuffix(name, ext), ". ") != ""
}

func validateText(text string) error {
	if len(text) > maxSize {
		return errTooLarge
	}
	if !utf8.ValidString(text) || strings.TrimSpace(strings.TrimPrefix(text, "\uFEFF")) == "" {
		return errInvalid
	}
	for _, r := range text {
		if r != '\t' && r != '\n' && r != '\r' && unicode.IsControl(r) {
			return errInvalid
		}
	}
	return nil
}

// 只消费调用方已取得的流；保留 BOM 和换行，使版本仍与原文件字节一致。
func readDocument(name string, src io.Reader) (document, error) {
	data, err := io.ReadAll(io.LimitReader(src, maxSize+1))
	if err != nil {
		return document{}, err
	}
	text := string(data)
	if err := validateText(text); err != nil {
		return document{}, err
	}
	return snapshot(name, text), nil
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
	if path == "" || strings.HasPrefix(full, `\\`) || !validName(name) {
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
	return readDocument(s.name, f)
}

func (s *store) save(text, revision string) (document, error) {
	if revision == "" {
		return document{}, errConflict
	}
	return s.write(text, revision)
}

// 仅另存新文件时允许空版本，以硬链接原子发布且不覆盖并发创建的文件。
func (s *store) write(text, revision string) (document, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.dir == nil {
		return document{}, errors.New("沙盒不能写入磁盘")
	}
	if err := validateText(text); err != nil {
		return document{}, err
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
	if err == nil && revision == "" {
		err = s.dir.Link(temp, s.name)
		if err == nil {
			s.dir.Remove(temp)
			return snapshot(s.name, text), nil
		}
		if errors.Is(err, os.ErrExist) {
			err = errConflict
		}
	}
	if err == nil {
		var current document
		current, err = s.readFile()
		if errors.Is(err, os.ErrNotExist) || errors.Is(err, errInvalid) || errors.Is(err, errTooLarge) ||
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
