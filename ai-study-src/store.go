package main

import (
	"bytes"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

type Record struct {
	ID        string `json:"id" yaml:"id"`
	CreatedAt string `json:"createdAt" yaml:"createdAt"`
	UpdatedAt string `json:"updatedAt" yaml:"updatedAt"`
}

type Topic struct {
	Record      `yaml:",inline"`
	Title       string `json:"title" yaml:"title"`
	Description string `json:"description" yaml:"-"`
}

type Node struct {
	Record     `yaml:",inline"`
	TopicID    string   `json:"topicId" yaml:"topicId"`
	ParentID   string   `json:"parentId" yaml:"parentId"`
	RelatedIDs []string `json:"relatedIds,omitempty" yaml:"relatedIds,omitempty,flow"`
	Title      string   `json:"title" yaml:"title"`
	Notes      string   `json:"notes" yaml:"-"`
	Status     string   `json:"status" yaml:"status"`
}

type Summary struct {
	Record    `yaml:",inline"`
	TopicID   string   `json:"topicId" yaml:"topicId"`
	NodeID    string   `json:"nodeId" yaml:"nodeId"`
	SessionID string   `json:"sessionId,omitempty" yaml:"sessionId,omitempty"`
	Title     string   `json:"title" yaml:"title"`
	Content   string   `json:"content" yaml:"-"`
	Tags      []string `json:"tags" yaml:"tags,flow"`
}

type State struct {
	Topics    []Topic   `json:"topics"`
	Nodes     []Node    `json:"nodes"`
	Summaries []Summary `json:"summaries"`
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
	if s.Topics == nil || s.Nodes == nil || s.Summaries == nil {
		return errors.New("学习数据缺少数组")
	}
	ids := map[string]bool{}
	valid := func(r Record) bool {
		_, c := time.Parse(time.RFC3339, r.CreatedAt)
		_, u := time.Parse(time.RFC3339, r.UpdatedAt)
		key := strings.ToLower(r.ID)
		if c != nil || u != nil || !safeID.MatchString(r.ID) || !filepath.IsLocal(r.ID) || ids[key] {
			return false
		}
		ids[key] = true
		return true
	}
	topics := map[string]bool{}
	for _, t := range s.Topics {
		if !valid(t.Record) || strings.TrimSpace(t.Title) == "" {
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
	linked := func(topic, node string) bool {
		return topics[topic] && (node == "" || nodes[node].TopicID == topic)
	}
	visited := map[string]string{}
	for _, n := range s.Nodes {
		if !linked(n.TopicID, n.ParentID) {
			return errors.New("专题或父节点无效；删除前请先处理下属节点")
		}
		seen := map[string]bool{}
		for _, id := range n.RelatedIDs {
			switch {
			case id == n.ID:
				return errors.New("节点不能关联自身")
			case seen[id]:
				return fmt.Errorf("节点 %s 重复关联了节点 %s", n.ID, id)
			case nodes[id].TopicID != n.TopicID:
				return fmt.Errorf("关联节点 %q 不存在或跨专题；删除前请先解除关联", id)
			}
			seen[id] = true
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
	for _, q := range s.Summaries {
		if !valid(q.Record) || strings.TrimSpace(q.Title) == "" || strings.TrimSpace(q.Content) == "" || q.Tags == nil {
			return errors.New("总结标题、内容不能为空，标签必须为数组，记录必须有效")
		}
		if !linked(q.TopicID, q.NodeID) {
			return errors.New("总结关联无效；删除前请先处理关联总结")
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
	if ch.Kind == "summary" && ch.Op == "save" && r.ID == "" && r.CreatedAt != "" {
		if _, err := time.Parse(time.RFC3339Nano, r.CreatedAt); err != nil {
			return nil, errors.New("总结创建时间 createdAt 必须是带时区的 RFC3339 日期时间")
		}
	}
	now := timestamp()
	if r.ID == "" && ch.Op == "save" {
		r.ID, r.UpdatedAt = rand.Text(), now
		if ch.Kind != "summary" || r.CreatedAt == "" {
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
		var fields map[string]any
		if err := json.Unmarshal(ch.Item, &fields); err != nil {
			return nil, err
		}
		required := map[string][]string{
			"topic":   {"title", "description"},
			"node":    {"topicId", "parentId", "title", "notes", "status"},
			"summary": {"topicId", "nodeId", "title", "content", "tags"},
		}
		for _, name := range required[ch.Kind] {
			if fields[name] == nil {
				return nil, fmt.Errorf("更新须提交完整记录，缺少 %s", name)
			}
		}
		if n, ok := any(&item).(*Node); ok && n.RelatedIDs == nil {
			n.RelatedIDs = any((*rows)[i]).(Node).RelatedIDs
		}
		if q, ok := any(&item).(*Summary); ok && strings.TrimSpace(q.SessionID) == "" {
			q.SessionID = any((*rows)[i]).(Summary).SessionID
		}
		r.CreatedAt = old.CreatedAt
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
	case "summary":
		q, err := edit(ch, &s.Summaries, func(q *Summary) *Record { return &q.Record })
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
		return errors.New("kind 必须为 topic、node 或 summary")
	}
}

type SearchHit struct {
	ID       string `json:"id"`
	TopicID  string `json:"topicId"`
	NodeID   string `json:"nodeId"`
	NodePath string `json:"nodePath,omitempty"`
	Title    string `json:"title"`
	Snippet  string `json:"snippet"`
}

func (p project) search(topic, query string) ([]SearchHit, error) {
	s, err := p.state()
	if err != nil {
		return nil, err
	}
	if topic != "" && !slices.ContainsFunc(s.Topics, func(t Topic) bool { return t.ID == topic }) {
		return nil, errors.New("专题不存在")
	}
	hits := []SearchHit{}
	q := strings.ToLower(strings.TrimSpace(query))
	if q == "" {
		return hits, nil
	}
	nodes := make(map[string]Node, len(s.Nodes))
	for _, n := range s.Nodes {
		nodes[n.ID] = n
	}
	paths := map[string]string{"": ""}
	for _, sum := range s.Summaries {
		if topic != "" && sum.TopicID != topic {
			continue
		}
		path, ok := paths[sum.NodeID]
		if !ok {
			var titles []string
			for id := sum.NodeID; id != ""; id = nodes[id].ParentID {
				titles = append(titles, nodes[id].Title)
			}
			slices.Reverse(titles)
			path = strings.Join(titles, " / ")
			paths[sum.NodeID] = path
		}
		lower := strings.ToLower(sum.Content)
		pos := strings.Index(lower, q)
		if pos < 0 {
			fields := strings.Join([]string{sum.Title, path, strings.Join(sum.Tags, "\n")}, "\n")
			if !strings.Contains(strings.ToLower(fields), q) {
				continue
			}
			pos = 0
		}
		start := max(0, utf8.RuneCountInString(lower[:pos])-45)
		runes := []rune(sum.Content)
		end := min(len(runes), start+160)
		snippet := strings.Join(strings.Fields(string(runes[start:end])), " ")
		if start > 0 {
			snippet = "…" + snippet
		}
		if end < len(runes) {
			snippet += "…"
		}
		hits = append(hits, SearchHit{sum.ID, sum.TopicID, sum.NodeID, path, sum.Title, snippet})
	}
	return hits, nil
}
