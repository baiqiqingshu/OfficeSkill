package main

import (
	"errors"
	"fmt"
	"maps"
	"path"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"unicode"
)

// The index is the ownership boundary: never discover summaries by globbing
// arbitrary JSON files. Paths in it always use '/' even on Windows.
const recordIndex = ".records.json"

var deviceName = regexp.MustCompile(`^(CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|CLOCK\$|(COM|LPT)[0-9¹²³])$`)

func titlePart(title string) string {
	name := strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || strings.ContainsRune(`<>:"/\|?*`, r) {
			return '_'
		}
		return r
	}, strings.TrimSpace(title))
	// Leave room for a duplicate suffix and an extension on both NTFS and Unix.
	for i := range name {
		if i >= 180 {
			name = name[:i]
			break
		}
	}
	name = strings.Trim(name, " .")
	if name == "" {
		return "_"
	}
	base, _, _ := strings.Cut(name, ".")
	base = strings.ToUpper(strings.TrimSpace(base))
	if deviceName.MatchString(base) {
		return "_" + name
	}
	return name
}

// Resolve collisions deterministically, independent of enumeration order.
// Only call on a validated state (in particular, no parent cycles).
func readablePaths(s *State) map[string]string {
	index := map[string]string{}
	used := map[string]bool{}
	allocate := func(dir, title, ext string) string {
		base := titlePart(title)
		for i := 1; ; i++ {
			name := base
			if i > 1 {
				name += fmt.Sprintf(" (%d)", i)
			}
			name += ext
			key := strings.ToUpper(name)
			if key == "未归类" || key == "NODE.JSON" || key == "TOPIC.JSON" {
				continue
			}
			file := path.Join(dir, name)
			if !used[strings.ToUpper(file)] {
				used[strings.ToUpper(file)] = true
				return file
			}
		}
	}
	topics := slices.Clone(s.Topics)
	slices.SortFunc(topics, func(a, b Topic) int { return strings.Compare(a.ID, b.ID) })
	for _, t := range topics {
		index[t.ID] = path.Join(allocate("", t.Title, ""), "topic.json")
	}
	nodes := map[string]Node{}
	for _, n := range s.Nodes {
		nodes[n.ID] = n
	}
	var nodeDir func(string) string
	nodeDir = func(id string) string {
		if index[id] == "" {
			n := nodes[id]
			dir := path.Dir(index[n.TopicID])
			if n.ParentID != "" {
				dir = nodeDir(n.ParentID)
			}
			index[id] = path.Join(allocate(dir, n.Title, ""), "node.json")
		}
		return path.Dir(index[id])
	}
	for _, id := range slices.Sorted(maps.Keys(nodes)) {
		nodeDir(id)
	}
	rows := slices.Clone(s.Summaries)
	slices.SortFunc(rows, func(a, b Summary) int { return strings.Compare(a.ID, b.ID) })
	for _, q := range rows {
		dir := path.Join(path.Dir(index[q.TopicID]), "未归类")
		if q.NodeID != "" {
			dir = path.Dir(index[q.NodeID])
		}
		index[q.ID] = allocate(dir, q.Title, ".json")
	}
	return index
}

func readableFiles(s *State) map[string]any {
	index := readablePaths(s)
	files := map[string]any{recordIndex: index, ".format": readableFormat}
	for _, t := range s.Topics {
		files[index[t.ID]] = t
	}
	for _, n := range s.Nodes {
		files[index[n.ID]] = n
	}
	for _, q := range s.Summaries {
		files[index[q.ID]] = q
	}
	return files
}

func (p project) recordPaths(s *State) (map[string]string, error) {
	if err := s.validate(); err != nil {
		return nil, err
	}
	root, err := filepath.Abs(p.knowledgeDir())
	if err != nil {
		return nil, err
	}
	if err := checkDir(filepath.Dir(root)); err != nil {
		return nil, err
	}
	if err := checkDir(root); err != nil {
		return nil, err
	}
	var format string
	if err := readJSON(p.marker(), &format); err != nil {
		return nil, err
	}
	out := map[string]string{}
	switch format {
	case knowledgeFormat:
		for _, t := range s.Topics {
			out[t.ID] = filepath.Join(root, t.ID, "topic.json")
		}
		for _, n := range s.Nodes {
			out[n.ID] = filepath.Join(root, n.TopicID, "nodes", n.ID+".json")
		}
		for _, q := range s.Summaries {
			out[q.ID] = filepath.Join(root, q.TopicID, "summaries", q.ID+".json")
		}
	case readableFormat:
		var index map[string]string
		if err := readJSON(filepath.Join(root, recordIndex), &index); err != nil {
			return nil, err
		}
		if !maps.Equal(index, readablePaths(s)) {
			return nil, errors.New("路径索引已变化，请刷新后重试")
		}
		for id, rel := range index {
			out[id] = filepath.Join(root, filepath.FromSlash(rel))
		}
	default:
		return nil, errors.New("未知知识库版本")
	}
	for _, file := range out {
		if err := checkParents(root, filepath.Dir(file)); err != nil {
			return nil, err
		}
		if err := checkFile(file); err != nil {
			return nil, err
		}
	}
	return out, nil
}

func checkParents(root, dir string) error {
	if dir == root {
		return checkDir(root)
	}
	if filepath.Dir(dir) == dir {
		return errors.New("路径越界")
	}
	if err := checkParents(root, filepath.Dir(dir)); err != nil {
		return err
	}
	return checkDir(dir)
}

func (p project) loadReadable() (*State, error) {
	var index map[string]string
	if err := readJSON(filepath.Join(p.knowledgeDir(), recordIndex), &index); err != nil {
		return nil, err
	}
	if index == nil {
		return nil, errors.New("缺少路径索引")
	}
	s := &State{[]Topic{}, []Node{}, []Summary{}}
	for _, id := range slices.Sorted(maps.Keys(index)) {
		rel := index[id]
		local, err := filepath.Localize(rel)
		if err != nil || strings.ContainsAny(rel, `\:`) || !strings.HasSuffix(rel, ".json") {
			return nil, fmt.Errorf("非法记录路径: %s", rel)
		}
		for part := range strings.SplitSeq(rel, "/") {
			if strings.Trim(part, " .") != part {
				return nil, fmt.Errorf("非法记录路径: %s", rel)
			}
		}
		file := filepath.Join(p.knowledgeDir(), local)
		if err := checkParents(p.knowledgeDir(), filepath.Dir(file)); err != nil {
			return nil, err
		}
		var actual string
		switch path.Base(rel) {
		case "topic.json":
			var t Topic
			if err := readJSON(file, &t); err != nil {
				return nil, err
			}
			actual = t.ID
			s.Topics = append(s.Topics, t)
		case "node.json":
			var n Node
			if err := readJSON(file, &n); err != nil {
				return nil, err
			}
			actual = n.ID
			s.Nodes = append(s.Nodes, n)
		default:
			var q Summary
			if err := readJSON(file, &q); err != nil {
				return nil, err
			}
			actual = q.ID
			s.Summaries = append(s.Summaries, q)
		}
		if actual != id {
			return nil, fmt.Errorf("记录与索引不一致: %s", file)
		}
	}
	if err := s.validate(); err != nil {
		return nil, err
	}
	if !maps.Equal(index, readablePaths(s)) {
		return nil, errors.New("记录与目录结构不一致")
	}
	return s, nil
}
