package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
)

func managedPath(root, rel string) string {
	return filepath.Join(root, filepath.FromSlash(rel))
}

// Only generated paths or previously validated paths reach this function.
// Check each component before descending, including on rollback.
func prepareParent(root, rel string, made *[]string) error {
	if err := checkDir(root); err != nil {
		return err
	}
	parts := strings.Split(rel, "/")
	dir := root
	for _, part := range parts[:len(parts)-1] {
		dir = filepath.Join(dir, part)
		if err := os.Mkdir(dir, 0700); err == nil {
			if made != nil {
				*made = append(*made, dir)
			}
		} else if !os.IsExist(err) {
			return err
		} else if err := checkDir(dir); err != nil {
			return err
		}
	}
	return nil
}

// Never recursively remove directories: user files may share the hierarchy.
func pruneEmpty(root string, paths []string) {
	for _, rel := range paths {
		for dir := filepath.Dir(managedPath(root, rel)); dir != root; dir = filepath.Dir(dir) {
			if checkParents(root, dir) != nil || os.Remove(dir) != nil {
				break
			}
		}
	}
}

func discardGenerated(root string, paths []string) {
	for _, rel := range paths {
		file := managedPath(root, rel)
		if checkParents(root, filepath.Dir(file)) == nil {
			os.Remove(file)
		}
	}
	pruneEmpty(root, paths)
	os.Remove(root)
}

func (p project) saveReadable(before map[string]any, s *State, format string) error {
	if err := s.validate(); err != nil {
		return err
	}
	after := readableFiles(s, format)
	for name, old := range before {
		if reflect.DeepEqual(old, after[name]) {
			delete(before, name)
			delete(after, name)
		}
	}
	return p.publish(before, after, "", nil)
}

// Move only managed originals out of the way. This supports path swaps and
// case-only edits without ever replacing an unknown destination. Migration
// keeps the undo directory as a byte-for-byte backup of the source format.
func (p project) publish(before, after map[string]any, backup string, verify func() error) (err error) {
	root := p.knowledgeDir()
	undo := backup
	if undo == "" {
		undo, err = os.MkdirTemp(string(p), ".study-undo-")
		if err != nil {
			return err
		}
	}
	var moved, created, madeDirs []string
	defer func() {
		if err == nil {
			if backup == "" {
				discardGenerated(undo, moved)
			}
			return
		}
		var rollback error
		for _, rel := range created {
			file := managedPath(root, rel)
			if e := checkParents(root, filepath.Dir(file)); e != nil {
				rollback = errors.Join(rollback, e)
			} else {
				rollback = errors.Join(rollback, os.Remove(file))
			}
		}
		for i := len(madeDirs) - 1; i >= 0; i-- {
			if checkParents(root, madeDirs[i]) == nil {
				rollback = errors.Join(rollback, os.Remove(madeDirs[i]))
			}
		}
		slices.Reverse(moved)
		for _, rel := range moved {
			dst := managedPath(root, rel)
			if e := prepareParent(root, rel, nil); e != nil {
				rollback = errors.Join(rollback, e)
			} else if _, e := os.Lstat(dst); !os.IsNotExist(e) {
				rollback = errors.Join(rollback, fmt.Errorf("拒绝覆盖 %s", dst))
			} else {
				rollback = errors.Join(rollback, os.Rename(managedPath(undo, rel), dst))
			}
		}
		if rollback != nil {
			err = errors.Join(err, fmt.Errorf("回滚未完成，保留原件目录 %s: %w", undo, rollback))
			return
		}
		pruneEmpty(undo, moved)
		os.Remove(undo)
	}()
	for _, rel := range slices.Sorted(maps.Keys(before)) {
		src := managedPath(root, rel)
		if err := checkParents(root, filepath.Dir(src)); err != nil {
			return err
		}
		if err := checkFile(src); err != nil {
			return err
		}
		if err := prepareParent(undo, rel, nil); err != nil {
			return err
		}
		if err := os.Rename(src, managedPath(undo, rel)); err != nil {
			return err
		}
		moved = append(moved, rel)
	}
	var obsolete []string
	for _, rel := range moved {
		if _, keep := after[rel]; !keep {
			obsolete = append(obsolete, rel)
		}
	}
	pruneEmpty(root, obsolete)
	// Publish the index and finally the format marker after the records.
	names := slices.Sorted(maps.Keys(after))
	for _, meta := range []string{recordIndex, ".format"} {
		if i := slices.Index(names, meta); i >= 0 {
			names = append(slices.Delete(names, i, i+1), meta)
		}
	}
	for _, rel := range names {
		var data []byte
		if strings.HasSuffix(rel, ".md") {
			data, err = marshalDocument(after[rel])
		} else {
			data, err = json.MarshalIndent(after[rel], "", "  ")
		}
		if err != nil {
			return err
		}
		if err := prepareParent(root, rel, &madeDirs); err != nil {
			return err
		}
		if err := createFile(managedPath(root, rel), bytes.NewReader(data), 0600); err != nil {
			return err
		}
		created = append(created, rel)
	}
	if verify != nil {
		return verify()
	}
	return nil
}

func (p project) verifyReadable(want map[string]any) error {
	var format string
	if err := readJSON(p.marker(), &format); err != nil {
		return err
	}
	if format != markdownFormat {
		return errors.New("迁移格式校验失败")
	}
	s, err := p.loadReadable(format)
	if err != nil {
		return err
	}
	// Compare all fields by path, ignoring array enumeration order and the
	// nil/empty distinction for optional fields omitted by the JSON encoder.
	a, err := json.Marshal(want)
	if err != nil {
		return err
	}
	b, err := json.Marshal(readableFiles(s, format))
	if err != nil {
		return err
	}
	if !bytes.Equal(a, b) {
		return errors.New("迁移记录校验失败")
	}
	return nil
}

func (p project) migrate() (map[string]any, error) {
	lock, err := p.lockKnowledge()
	if err != nil {
		return nil, err
	}
	defer lock.Close()
	var format string
	if err := readJSON(p.marker(), &format); err != nil {
		return nil, err
	}
	s, err := p.loadKnowledge(format)
	if err != nil {
		return nil, err
	}
	if format == markdownFormat {
		return map[string]any{"format": format, "migrated": false}, nil
	}
	var before map[string]any
	if format == knowledgeFormat {
		before = map[string]any{".format": format}
		for file, item := range p.files(s) {
			rel, err := filepath.Rel(p.knowledgeDir(), file)
			if err != nil {
				return nil, err
			}
			before[filepath.ToSlash(rel)] = item
		}
	} else {
		before = readableFiles(s, format)
	}
	after := readableFiles(s, markdownFormat)
	tmp, err := os.MkdirTemp(string(p), ".study-migrate-")
	if err != nil {
		return nil, err
	}
	defer os.Remove(tmp)
	stage := project(tmp)
	if err := os.Mkdir(stage.knowledgeDir(), 0700); err != nil {
		return nil, err
	}
	defer os.Remove(stage.knowledgeDir())
	if err := stage.publish(nil, after, "", nil); err != nil {
		return nil, err
	}
	defer discardGenerated(stage.knowledgeDir(), slices.Collect(maps.Keys(after)))
	if err := stage.verifyReadable(after); err != nil {
		return nil, err
	}

	version := strings.TrimPrefix(format, "ai-study-knowledge-")
	dir, err := os.MkdirTemp(string(p), "knowledge-"+version+"-backup-")
	if err != nil {
		return nil, err
	}
	backup := project(dir).knowledgeDir()
	if err := os.Mkdir(backup, 0700); err != nil {
		os.Remove(dir)
		return nil, err
	}
	if err := p.publish(before, after, backup, func() error { return p.verifyReadable(after) }); err != nil {
		os.Remove(dir)
		return nil, err
	}
	return map[string]any{"format": markdownFormat, "migrated": true, "backup": dir}, nil
}
