package main

import (
	"bytes"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
)

//go:embed demo.json demo/*.txt
var example embed.FS

const usage = "用法: ai-study.exe init DIR [--demo] | serve | state | apply [UTF8文件] | search [--topic ID] 关键词"

func main() {
	if err := run(os.Args[1:]); err != nil {
		if len(os.Args) == 1 {
			showStartupError(err)
		}
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(args []string) error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	p := project(filepath.Dir(exe))
	if len(args) == 0 {
		return p.serve(true)
	}
	var result any
	switch {
	case args[0] == "init" && (len(args) == 2 || len(args) == 3 && args[2] == "--demo"):
		if strings.TrimSpace(args[1]) == "" || args[1] == "--demo" {
			return errors.New(usage)
		}
		dir, err := filepath.Abs(args[1])
		if err != nil {
			return err
		}
		if err := initialize(exe, dir, len(args) == 3); err != nil {
			return err
		}
		fmt.Println(filepath.Join(dir, "ai-study.exe"))
		return nil
	case args[0] == "serve" && len(args) == 1:
		return p.serve(false)
	case args[0] == "state" && len(args) == 1:
		result, err = p.state()
	case args[0] == "apply" && len(args) <= 2:
		var data []byte
		if len(args) == 2 {
			data, err = os.ReadFile(args[1])
		} else {
			data, err = io.ReadAll(os.Stdin)
		}
		if err != nil {
			return err
		}
		result, err = p.apply(data)
	case args[0] == "search" && len(args) >= 2:
		topic, words := "", args[1:]
		if words[0] == "--topic" {
			if len(words) < 3 || strings.TrimSpace(words[1]) == "" {
				return errors.New(usage)
			}
			topic, words = words[1], words[2:]
		}
		result, err = p.search(topic, strings.Join(words, " "))
	case (args[0] == "--help" || args[0] == "-h") && len(args) == 1:
		fmt.Println(usage)
		return nil
	default:
		return errors.New(usage)
	}
	if err != nil {
		return err
	}
	return json.NewEncoder(os.Stdout).Encode(result)
}

func initialize(exe, dir string, demo bool) error {
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	files, err := os.ReadDir(dir)
	if err != nil {
		return err
	}
	if len(files) != 0 {
		return errors.New("初始化只能使用新目录或空目录，拒绝覆盖")
	}
	// Only roll back paths created by this invocation, never remove a tree.
	var created []string
	defer func() {
		for i := len(created) - 1; i >= 0; i-- {
			os.Remove(created[i])
		}
	}()
	for _, name := range []string{"data", "knowledge"} {
		path := filepath.Join(dir, name)
		if err := os.Mkdir(path, 0700); err != nil {
			return err
		}
		created = append(created, path)
	}
	write := func(path string, r io.Reader, mode os.FileMode) error {
		if err := createFile(path, r, mode); err != nil {
			return err
		}
		created = append(created, path)
		return nil
	}
	if err := write(filepath.Join(dir, ".gitignore"), strings.NewReader("*\n"), 0600); err != nil {
		return err
	}
	s := State{[]Topic{}, []Node{}, []QA{}, []Doc{}}
	if demo {
		raw, err := example.ReadFile("demo.json")
		if err != nil {
			return err
		}
		s = State{}
		if err := decodeJSON(raw, &s); err != nil {
			return err
		}
		if err := s.validate(); err != nil {
			return err
		}
		for _, t := range s.Topics {
			path := project(dir).topicDir(t.ID)
			if err := os.Mkdir(path, 0700); err != nil {
				return err
			}
			created = append(created, path)
		}
		for _, d := range s.Docs {
			text, err := example.ReadFile("demo/" + d.ID + ".txt")
			if err != nil {
				return err
			}
			if err := write(project(dir).docPath(d), bytes.NewReader(text), 0600); err != nil {
				return err
			}
		}
	}
	raw, err := json.MarshalIndent(s, "", "  ")
	if err != nil {
		return err
	}
	if err := write(filepath.Join(dir, "data", "study.json"), bytes.NewReader(raw), 0600); err != nil {
		return err
	}
	src, err := os.Open(exe)
	if err != nil {
		return err
	}
	defer src.Close()
	if err := write(filepath.Join(dir, "ai-study.exe"), src, 0755); err != nil {
		return err
	}
	created = nil
	return nil
}
