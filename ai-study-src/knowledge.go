package main

import (
	"bytes"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"reflect"
	"strings"
)

type project string

func (p project) knowledgeDir() string      { return filepath.Join(string(p), "knowledge") }
func (p project) topicDir(id string) string { return filepath.Join(p.knowledgeDir(), id) }
func (p project) marker() string            { return filepath.Join(p.knowledgeDir(), ".format") }

const knowledgeFormat = "ai-study-knowledge-v1"
const readableFormat = "ai-study-knowledge-v2"
const markdownFormat = "ai-study-knowledge-v3"

func checkDir(path string) error {
	info, err := os.Lstat(path)
	if err != nil {
		return err
	}
	if !info.IsDir() {
		return fmt.Errorf("知识库目录无效: %s", path)
	}
	return nil
}

func ensureDir(path string) error {
	if err := os.Mkdir(path, 0700); err != nil && !os.IsExist(err) {
		return err
	}
	return checkDir(path)
}

func checkFile(path string) error {
	info, err := os.Lstat(path)
	if err != nil {
		return err
	}
	if !info.Mode().IsRegular() {
		return fmt.Errorf("不是普通文件: %s", path)
	}
	return nil
}

func readJSON(path string, dst any) error {
	if err := checkFile(path); err != nil {
		return err
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	if err := decodeJSON(data, dst); err != nil {
		return fmt.Errorf("%s: %w", path, err)
	}
	return nil
}

func createFile(path string, src io.Reader, mode os.FileMode) error {
	f, err := os.OpenFile(path, os.O_CREATE|os.O_WRONLY|os.O_EXCL, mode)
	if err != nil {
		return err
	}
	_, err = io.Copy(f, src)
	if err == nil {
		err = f.Sync()
	}
	if closeErr := f.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		os.Remove(path)
	}
	return err
}

func replaceJSON(path string, item any) error {
	data, err := json.MarshalIndent(item, "", "  ")
	if err != nil {
		return err
	}
	tmp := filepath.Join(filepath.Dir(path), "."+rand.Text()+".tmp")
	if err := createFile(tmp, bytes.NewReader(data), 0600); err != nil {
		return err
	}
	defer os.Remove(tmp)
	return os.Rename(tmp, path)
}

// Only validated IDs enter paths. Keep value copies so edits to the state
// (including the implicit node status change) can be compared independently.
func (p project) files(s *State) map[string]any {
	files := map[string]any{}
	for _, t := range s.Topics {
		files[filepath.Join(p.topicDir(t.ID), "topic.json")] = t
	}
	for _, n := range s.Nodes {
		files[filepath.Join(p.topicDir(n.TopicID), "nodes", n.ID+".json")] = n
	}
	for _, q := range s.Summaries {
		files[filepath.Join(p.topicDir(q.TopicID), "summaries", q.ID+".json")] = q
	}
	return files
}

// An interrupted older migration may have written a date-based sessionId.
// Reuse that file only if every other field matches the source summary.
func matchesLegacySummary(data []byte, item any) bool {
	want, ok := item.(Summary)
	if !ok || want.SessionID != "" {
		return false
	}
	var prev Summary
	if decodeJSON(data, &prev) != nil {
		return false
	}
	date, legacy := strings.CutPrefix(prev.SessionID, "legacy-")
	created, _, _ := strings.Cut(want.CreatedAt, "T")
	prev.SessionID = ""
	return legacy && date == created && reflect.DeepEqual(prev, want)
}

func (p project) save(before map[string]any, s *State, initialize bool) (err error) {
	if err = s.validate(); err != nil {
		return err
	}
	for _, t := range s.Topics {
		dir := p.topicDir(t.ID)
		if _, exists := before[filepath.Join(dir, "topic.json")]; exists {
			continue
		}
		for _, path := range []string{dir, filepath.Join(dir, "nodes"), filepath.Join(dir, "summaries")} {
			if err = ensureDir(path); err != nil {
				return err
			}
		}
	}
	after := p.files(s)
	// Publish additions before removals (a move across topics). Restore earlier
	// writes if a later file fails. Never remove entire legacy topic directories.
	var written []string
	defer func() {
		if err == nil {
			return
		}
		for i := len(written) - 1; i >= 0; i-- {
			path := written[i]
			if old, ok := before[path]; ok {
				err = errors.Join(err, replaceJSON(path, old))
			} else {
				err = errors.Join(err, os.Remove(path))
			}
		}
	}()
	for path, item := range after {
		old, exists := before[path]
		if reflect.DeepEqual(old, item) {
			continue
		}
		if !exists {
			if err = ensureDir(filepath.Dir(path)); err != nil {
				return err
			}
			// A previous migration may have stopped before publishing .format.
			if e := checkFile(path); !os.IsNotExist(e) {
				if e != nil {
					return e
				}
				if initialize {
					prev, e := os.ReadFile(path)
					if e != nil {
						return e
					}
					expected, e := json.MarshalIndent(item, "", "  ")
					if e == nil && (bytes.Equal(prev, expected) || matchesLegacySummary(prev, item)) {
						continue
					}
				}
				return fmt.Errorf("拒绝覆盖已有文件: %s", path)
			}
		}
		if err = replaceJSON(path, item); err != nil {
			return err
		}
		written = append(written, path)
	}
	for path := range before {
		if _, ok := after[path]; ok {
			continue
		}
		if err = os.Remove(path); err != nil {
			return err
		}
		written = append(written, path)
	}
	if initialize {
		return replaceJSON(p.marker(), knowledgeFormat)
	}
	return nil
}

func readRows[T any](dir, topic string, rows *[]T, ids func(T) (string, string)) error {
	if err := checkDir(dir); err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return err
	}
	for _, entry := range entries {
		name := entry.Name()
		if !strings.HasSuffix(name, ".json") {
			continue
		}
		var item T
		path := filepath.Join(dir, name)
		if err := readJSON(path, &item); err != nil {
			return err
		}
		id, owner := ids(item)
		if name != id+".json" || owner != topic {
			return fmt.Errorf("记录与路径不一致: %s", path)
		}
		*rows = append(*rows, item)
	}
	return nil
}

func (p project) loadV1() (*State, error) {
	entries, err := os.ReadDir(p.knowledgeDir())
	if err != nil {
		return nil, err
	}
	s := &State{[]Topic{}, []Node{}, []Summary{}}
	for _, entry := range entries {
		id := entry.Name()
		if !safeID.MatchString(id) || !filepath.IsLocal(id) || entry.Type().IsRegular() {
			continue
		}
		dir := p.topicDir(id)
		if err := checkDir(dir); err != nil {
			return nil, err
		}
		var t Topic
		err := readJSON(filepath.Join(dir, "topic.json"), &t)
		if err != nil && !os.IsNotExist(err) {
			return nil, err
		}
		if err == nil {
			if t.ID != id {
				return nil, fmt.Errorf("专题与目录不一致: %s", dir)
			}
			s.Topics = append(s.Topics, t)
		}
		if err := readRows(filepath.Join(dir, "nodes"), id, &s.Nodes, func(n Node) (string, string) { return n.ID, n.TopicID }); err != nil {
			return nil, err
		}
		if err := readRows(filepath.Join(dir, "summaries"), id, &s.Summaries, func(q Summary) (string, string) { return q.ID, q.TopicID }); err != nil {
			return nil, err
		}
	}
	return s, s.validate()
}

func (p project) legacy() (*State, error) {
	dir := filepath.Join(string(p), "data")
	if err := checkDir(dir); err != nil {
		return nil, err
	}
	var old struct {
		Topics []Topic `json:"topics"`
		Nodes  []Node  `json:"nodes"`
		QAs    []struct {
			Record
			TopicID  string   `json:"topicId"`
			NodeID   string   `json:"nodeId"`
			Question string   `json:"question"`
			Answer   string   `json:"answer"`
			Tags     []string `json:"tags"`
		} `json:"qas"`
		Docs json.RawMessage `json:"docs"`
	}
	if err := readJSON(filepath.Join(dir, "study.json"), &old); err != nil {
		return nil, err
	}
	if old.QAs == nil {
		return nil, errors.New("旧库缺少 qas 数组")
	}
	s := &State{old.Topics, old.Nodes, []Summary{}}
	for _, q := range old.QAs {
		s.Summaries = append(s.Summaries, Summary{
			Record: q.Record, TopicID: q.TopicID, NodeID: q.NodeID,
			Title: q.Question, Content: q.Answer, Tags: q.Tags,
		})
	}
	return s, s.validate()
}

func (p project) lockKnowledge() (*os.File, error) {
	if err := checkDir(string(p)); err != nil {
		return nil, err
	}
	if err := checkDir(p.knowledgeDir()); err != nil {
		return nil, err
	}
	path := filepath.Join(p.knowledgeDir(), ".study.lock")
	if err := checkFile(path); err != nil && !os.IsNotExist(err) {
		return nil, err
	}
	return lockProject(path)
}

func (p project) initKnowledge(s *State) error {
	lock, err := p.lockKnowledge()
	if err != nil {
		return err
	}
	defer lock.Close()
	if _, err := os.Lstat(p.marker()); !os.IsNotExist(err) {
		return errors.New("知识库已初始化或标识不可访问")
	}
	if _, err := os.Lstat(filepath.Join(string(p), "data", "study.json")); !os.IsNotExist(err) {
		return errors.New("发现旧库，请直接打开项目进行迁移")
	}
	return p.saveReadable(nil, s, markdownFormat)
}

func (p project) loadKnowledge(format string) (*State, error) {
	switch format {
	case knowledgeFormat:
		return p.loadV1()
	case readableFormat, markdownFormat:
		return p.loadReadable(format)
	default:
		return nil, errors.New("未知知识库版本")
	}
}

func (p project) transact(ch *change) (*State, error) {
	if err := checkDir(p.knowledgeDir()); os.IsNotExist(err) {
		if _, err := p.legacy(); err != nil {
			return nil, err
		}
		if err := ensureDir(p.knowledgeDir()); err != nil {
			return nil, err
		}
	}
	lock, err := p.lockKnowledge()
	if err != nil {
		return nil, fmt.Errorf("无法锁定知识库，请确认已执行 init: %w", err)
	}
	defer lock.Close()
	var format string
	if err := readJSON(p.marker(), &format); os.IsNotExist(err) {
		old, err := p.legacy()
		if err != nil {
			return nil, fmt.Errorf("无法读取旧库，请确认已执行 init: %w", err)
		}
		if err := p.save(nil, old, true); err != nil {
			return nil, err
		}
		format = knowledgeFormat
	} else if err != nil {
		return nil, err
	}
	s, err := p.loadKnowledge(format)
	if err != nil {
		return nil, err
	}
	if ch == nil {
		return s, nil
	}
	if format != knowledgeFormat {
		before := readableFiles(s, format)
		if err := s.apply(*ch); err != nil {
			return nil, err
		}
		if err := p.saveReadable(before, s, format); err != nil {
			return nil, err
		}
		return s, nil
	}
	before := p.files(s)
	if err := s.apply(*ch); err != nil {
		return nil, err
	}
	if err := p.save(before, s, false); err != nil {
		return nil, err
	}
	return s, nil
}

func (p project) state() (*State, error) { return p.transact(nil) }

func (p project) apply(data []byte) (*State, error) {
	var ch change
	if err := decodeJSON(data, &ch); err != nil {
		return nil, err
	}
	return p.transact(&ch)
}
