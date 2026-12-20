package main

import (
	"bytes"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

type Record struct {
	ID        string `json:"id"`
	CreatedAt string `json:"createdAt"`
	UpdatedAt string `json:"updatedAt"`
}

type Topic struct {
	Record
	Title       string `json:"title"`
	Description string `json:"description"`
}

type Node struct {
	Record
	TopicID    string   `json:"topicId"`
	ParentID   string   `json:"parentId"`
	RelatedIDs []string `json:"relatedIds,omitempty"`
	Title      string   `json:"title"`
	Notes      string   `json:"notes"`
	Status     string   `json:"status"`
}

type QA struct {
	Record
	TopicID  string   `json:"topicId"`
	NodeID   string   `json:"nodeId"`
	Question string   `json:"question"`
	Answer   string   `json:"answer"`
	Tags     []string `json:"tags"`
}

type Doc struct {
	ID        string `json:"id"`
	TopicID   string `json:"topicId"`
	NodeID    string `json:"nodeId"`
	Title     string `json:"title"`
	Source    string `json:"source"`
	CreatedAt string `json:"createdAt"`
	UpdatedAt string `json:"updatedAt"`
}

type State struct {
	Topics []Topic `json:"topics"`
	Nodes  []Node  `json:"nodes"`
	QAs    []QA    `json:"qas"`
	Docs   []Doc   `json:"docs"`
}

type change struct {
	Kind string          `json:"kind"`
	Op   string          `json:"op"`
	Item json.RawMessage `json:"item"`
}

func decodeJSON(data []byte, dst any) error {
	if !utf8.Valid(data) {
		return errors.New("输入必须为 UTF-8")
	}
	d := json.NewDecoder(bytes.NewReader(bytes.TrimPrefix(data, []byte("\xef\xbb\xbf"))))
	d.DisallowUnknownFields()
	if err := d.Decode(dst); err != nil {
		return fmt.Errorf("JSON 格式错误: %w", err)
	}
	if d.Decode(new(any)) != io.EOF {
		return errors.New("只接受一个 JSON 对象")
	}
	return nil
}

var safeID = regexp.MustCompile(`^[a-zA-Z0-9_-]+$`)

func (s *State) validate() error {
	if s.Topics == nil || s.Nodes == nil || s.QAs == nil || s.Docs == nil {
		return errors.New("学习数据缺少数组")
	}
	ids := map[string]bool{}
	valid := func(r Record) bool {
		_, c := time.Parse(time.RFC3339, r.CreatedAt)
		_, u := time.Parse(time.RFC3339, r.UpdatedAt)
		if c != nil || u != nil || !safeID.MatchString(r.ID) || ids[r.ID] {
			return false
		}
		ids[r.ID] = true
		return true
	}
	topics := map[string]bool{}
	for _, t := range s.Topics {
		if !valid(t.Record) || !filepath.IsLocal(t.ID) || strings.TrimSpace(t.Title) == "" {
			return errors.New("专题标题为空或记录无效")
		}
		topics[t.ID] = true
	}
	nodes := map[string]Node{}
	for _, n := range s.Nodes {
		if !valid(n.Record) || strings.TrimSpace(n.Title) == "" {
			return errors.New("节点标题为空或记录无效")
		}
		if n.Status != "new" && n.Status != "learning" && n.Status != "mastered" {
			return errors.New("节点状态必须为 new、learning 或 mastered")
		}
		nodes[n.ID] = n
	}
	for _, n := range s.Nodes {
		seen := make(map[string]bool, len(n.RelatedIDs))
		for _, id := range n.RelatedIDs {
			target, ok := nodes[id]
			switch {
			case id == n.ID:
				return errors.New("节点不能关联自身")
			case seen[id]:
				return fmt.Errorf("节点 %s 重复关联了节点 %s", n.ID, id)
			case !ok:
				return fmt.Errorf("节点 %s 关联的节点 %q 不存在；删除前请先解除关联", n.ID, id)
			case target.TopicID != n.TopicID:
				return errors.New("节点不能跨专题关联")
			}
			seen[id] = true
		}
	}
	linked := func(topic, node string) bool {
		return topics[topic] && (node == "" || nodes[node].TopicID == topic)
	}
	visited := map[string]string{}
	for _, n := range s.Nodes {
		if !linked(n.TopicID, n.ParentID) {
			return errors.New("专题或父节点无效；删除前请先处理下属节点")
		}
		for id := n.ID; id != ""; id = nodes[id].ParentID {
			if visited[id] == n.ID {
				return errors.New("节点不能形成循环")
			}
			if visited[id] != "" {
				break
			}
			visited[id] = n.ID
		}
	}
	for _, q := range s.QAs {
		if !valid(q.Record) || strings.TrimSpace(q.Question) == "" || strings.TrimSpace(q.Answer) == "" || q.Tags == nil {
			return errors.New("问题、回答不能为空，标签必须为数组，记录必须有效")
		}
		if !linked(q.TopicID, q.NodeID) {
			return errors.New("问答关联无效；删除前请先处理关联问答")
		}
	}
	for _, d := range s.Docs {
		if !valid(Record{d.ID, d.CreatedAt, d.UpdatedAt}) || !filepath.IsLocal(d.ID+".txt") || strings.TrimSpace(d.Title) == "" {
			return errors.New("资料标题为空或记录无效")
		}
		if !linked(d.TopicID, d.NodeID) {
			return errors.New("资料关联无效；删除前请先处理关联资料")
		}
	}
	return nil
}

func timestamp() string { return time.Now().UTC().Format(time.RFC3339Nano) }

func edit[T any](ch change, rows *[]T, meta func(*T) *Record) (*T, error) {
	var item T
	if err := decodeJSON(ch.Item, &item); err != nil {
		return nil, err
	}
	r := meta(&item)
	if ch.Kind == "qa" && ch.Op == "save" && r.CreatedAt != "" {
		// Accept browser ISO milliseconds and round-trip existing subsecond precision.
		if _, err := time.Parse(time.RFC3339Nano, r.CreatedAt); err != nil {
			return nil, errors.New("问答创建时间 createdAt 必须是带时区的 RFC3339 日期时间")
		}
	}
	now := timestamp()
	if r.ID == "" && ch.Op == "save" {
		r.ID, r.UpdatedAt = rand.Text(), now
		if ch.Kind != "qa" || r.CreatedAt == "" {
			r.CreatedAt = now
		}
		*rows = append(*rows, item)
		return &(*rows)[len(*rows)-1], nil
	}
	for i := range *rows {
		old := meta(&(*rows)[i])
		if old.ID != r.ID {
			continue
		}
		if r.UpdatedAt != "" && r.UpdatedAt != old.UpdatedAt {
			return nil, errors.New("记录已被修改，请刷新后重试")
		}
		if ch.Op == "delete" {
			*rows = slices.Delete(*rows, i, i+1)
			return nil, nil
		}
		// Refuse partial updates rather than silently erasing omitted notes or links.
		var fields map[string]any
		if err := json.Unmarshal(ch.Item, &fields); err != nil {
			return nil, err
		}
		required := map[string][]string{
			"topic": {"title", "description"},
			"node":  {"topicId", "parentId", "title", "notes", "status"},
			"qa":    {"topicId", "nodeId", "question", "answer", "tags"},
		}
		for _, name := range required[ch.Kind] {
			if fields[name] == nil {
				return nil, fmt.Errorf("更新须提交完整记录，缺少 %s", name)
			}
		}
		// Older clients omit relatedIds; an explicit [] clears the links.
		if n, ok := any(&item).(*Node); ok && n.RelatedIDs == nil {
			n.RelatedIDs = any((*rows)[i]).(Node).RelatedIDs
		}
		if ch.Kind != "qa" || r.CreatedAt == "" {
			r.CreatedAt = old.CreatedAt
		}
		r.UpdatedAt = now
		(*rows)[i] = item
		return &(*rows)[i], nil
	}
	return nil, errors.New("记录不存在；新增时不要指定 id")
}

func (s *State) apply(ch change) error {
	if ch.Op != "save" && ch.Op != "delete" {
		return errors.New("op 必须为 save 或 delete")
	}
	switch ch.Kind {
	case "topic":
		_, err := edit(ch, &s.Topics, func(t *Topic) *Record { return &t.Record })
		return err
	case "node":
		n, err := edit(ch, &s.Nodes, func(n *Node) *Record { return &n.Record })
		if n != nil && n.Status == "" {
			n.Status = "new"
		}
		return err
	case "qa":
		q, err := edit(ch, &s.QAs, func(q *QA) *Record { return &q.Record })
		if q != nil {
			if q.Tags == nil {
				q.Tags = []string{}
			}
			for i := range s.Nodes {
				n := &s.Nodes[i]
				if n.ID == q.NodeID && n.Status == "new" {
					n.Status, n.UpdatedAt = "learning", q.UpdatedAt
				}
			}
		}
		return err
	default:
		return errors.New("kind 必须为 topic、node、qa 或 doc")
	}
}

type project string

func (p project) knowledgeDir() string      { return filepath.Join(string(p), "knowledge") }
func (p project) topicDir(id string) string { return filepath.Join(p.knowledgeDir(), id) }
func (p project) docPath(d Doc) string      { return filepath.Join(p.topicDir(d.TopicID), d.ID+".txt") }

func checkDir(path string) error {
	info, err := os.Lstat(path)
	if err != nil {
		return err
	}
	if !info.IsDir() {
		return errors.New("资料目录无效")
	}
	return nil
}

// Only use IDs from validated state. Legacy projects stored text directly in knowledge/.
func (p project) existingDocPath(d Doc) (string, error) {
	if err := checkDir(p.knowledgeDir()); err != nil {
		return "", err
	}
	if err := checkDir(p.topicDir(d.TopicID)); err != nil && !os.IsNotExist(err) {
		return "", err
	}
	path := p.docPath(d)
	info, err := os.Lstat(path)
	if os.IsNotExist(err) {
		path = filepath.Join(p.knowledgeDir(), d.ID+".txt")
		info, err = os.Lstat(path)
	}
	if err != nil {
		return "", err
	}
	if !info.Mode().IsRegular() {
		return "", errors.New("资料路径不是普通文件")
	}
	return path, nil
}

func (s *State) removeDoc(ch change) (Doc, error) {
	var d Doc
	if ch.Op != "delete" || decodeJSON(ch.Item, &d) != nil {
		return Doc{}, errors.New("资料只支持按 id 删除")
	}
	for i, old := range s.Docs {
		if old.ID == d.ID && (d.TopicID == "" || d.TopicID == old.TopicID) {
			s.Docs = slices.Delete(s.Docs, i, i+1)
			return old, nil
		}
	}
	return Doc{}, errors.New("资料不存在")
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

func replaceState(path string, s *State) error {
	data, err := json.MarshalIndent(s, "", "  ")
	if err != nil {
		return err
	}
	tmp := path + "." + rand.Text() + ".tmp"
	if err := createFile(tmp, bytes.NewReader(data), 0600); err != nil {
		return err
	}
	defer os.Remove(tmp)
	return os.Rename(tmp, path)
}

// Serialize the complete read/modify/write cycle across CLI and web processes.
// Document text is published before its metadata and removed only after commit.
func (p project) transact(ch *change, doc *Doc, text string) (*State, error) {
	dataDir := filepath.Join(string(p), "data")
	path := filepath.Join(dataDir, "study.json")
	lock, err := lockProject(filepath.Join(dataDir, "study.lock"))
	if err != nil {
		return nil, fmt.Errorf("无法锁定项目，请确认已执行 init: %w", err)
	}
	defer lock.Close()
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var s State
	if err := decodeJSON(data, &s); err != nil {
		return nil, err
	}
	if err := s.validate(); err != nil {
		return nil, err
	}
	var removed Doc
	topicCount := len(s.Topics)
	switch {
	case ch != nil && ch.Kind == "doc":
		removed, err = s.removeDoc(*ch)
		if err != nil {
			return nil, err
		}
	case ch != nil:
		if err := s.apply(*ch); err != nil {
			return nil, err
		}
	case doc != nil:
		doc.ID, doc.CreatedAt = rand.Text(), timestamp()
		doc.UpdatedAt = doc.CreatedAt
		s.Docs = append(s.Docs, *doc)
	default:
		return &s, nil
	}
	if err := s.validate(); err != nil {
		return nil, err
	}
	var newDir string
	if len(s.Topics) > topicCount || doc != nil {
		if err := os.MkdirAll(p.knowledgeDir(), 0700); err != nil {
			return nil, err
		}
		if err := checkDir(p.knowledgeDir()); err != nil {
			return nil, err
		}
	}
	if len(s.Topics) > topicCount {
		newDir = p.topicDir(s.Topics[topicCount].ID)
		if err := os.Mkdir(newDir, 0700); err != nil {
			return nil, err
		}
	}
	if doc != nil {
		if err := os.MkdirAll(p.topicDir(doc.TopicID), 0700); err != nil {
			return nil, err
		}
		if err := checkDir(p.topicDir(doc.TopicID)); err != nil {
			return nil, err
		}
		if err := createFile(p.docPath(*doc), strings.NewReader(text), 0600); err != nil {
			return nil, err
		}
	}
	if err := replaceState(path, &s); err != nil {
		if doc != nil {
			os.Remove(p.docPath(*doc))
		}
		if newDir != "" {
			os.Remove(newDir)
		}
		return nil, err
	}
	if removed.ID != "" {
		file, err := p.existingDocPath(removed)
		if err == nil {
			err = os.Remove(file)
		}
		if err != nil && !os.IsNotExist(err) {
			log.Printf("资料已移除，但清理正文失败: %v", err)
		}
	}
	return &s, nil
}

func (p project) state() (*State, error) { return p.transact(nil, nil, "") }

func (p project) apply(data []byte) (*State, error) {
	var ch change
	if err := decodeJSON(data, &ch); err != nil {
		return nil, err
	}
	return p.transact(&ch, nil, "")
}

func (p project) search(topic, query string) ([]SearchHit, error) {
	s, err := p.state()
	if err != nil {
		return nil, err
	}
	if topic != "" && !slices.ContainsFunc(s.Topics, func(t Topic) bool { return t.ID == topic }) {
		return nil, errors.New("专题不存在")
	}
	return p.searchDocuments(s.Docs, topic, query), nil
}
