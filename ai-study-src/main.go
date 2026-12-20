package main

import (
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

//go:embed demo.json
var example []byte

const defaultPort = 47863
const usage = "用法: ai-study.exe [--desktop | serve | stop] [--port N]（默认 127.0.0.1:47863）\n或 ai-study.exe init DIR [--demo] | state | apply [UTF8文件] | search [--topic ID] 关键词"

func main() {
	if err := run(os.Args[1:]); err != nil {
		if len(os.Args) == 1 || os.Args[1] == "--desktop" || (os.Args[1] == "--port" && len(os.Args) == 3) {
			showStartupError(err)
		}
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func parseService(args []string) (string, int, error) {
	mode, port := "", defaultPort
	havePort := false
	for len(args) > 0 {
		switch args[0] {
		case "--desktop", "serve", "stop":
			if mode != "" {
				return "", 0, errors.New(usage)
			}
			mode = args[0]
		case "--port":
			if havePort || len(args) < 2 {
				return "", 0, errors.New(usage)
			}
			n, err := strconv.ParseUint(args[1], 10, 16)
			if err != nil || n == 0 {
				return "", 0, errors.New("--port 必须为 1 到 65535 的整数")
			}
			havePort, port = true, int(n)
			args = args[1:]
		default:
			return "", 0, errors.New(usage)
		}
		args = args[1:]
	}
	return mode, port, nil
}

func run(args []string) error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	p := project(filepath.Dir(exe))
	if len(args) == 0 || args[0] == "--port" || args[0] == "--desktop" || args[0] == "serve" || args[0] == "stop" {
		mode, port, err := parseService(args)
		if err != nil {
			return err
		}
		if mode == "stop" {
			return p.stopServer(port)
		}
		return p.serve(mode, port)
	}
	if args[0] == "state" || args[0] == "apply" || args[0] == "search" {
		if err := p.seedDemo(); err != nil {
			return err
		}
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
	path := filepath.Join(dir, "knowledge")
	if err := os.Mkdir(path, 0700); err != nil {
		return err
	}
	created = append(created, path)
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
	src, err := os.Open(exe)
	if err != nil {
		return err
	}
	defer src.Close()
	if err := write(filepath.Join(dir, "ai-study.exe"), src, 0755); err != nil {
		return err
	}
	if err := project(dir).initState(demo); err != nil {
		return err
	}
	created = nil
	return nil
}

func (p project) initState(demo bool) error {
	s := State{Topics: []Topic{}, Nodes: []Node{}, Summaries: []Summary{}}
	if demo {
		if err := decodeJSON(example, &s); err != nil {
			return err
		}
		if err := s.validate(); err != nil {
			return err
		}
	}
	return p.initKnowledge(&s)
}

// Leave legacy migration and existing (even empty) libraries to the store.
func (p project) seedDemo() error {
	dir := string(p)
	if !strings.EqualFold(filepath.Base(dir), "demo") {
		return nil
	}
	if _, err := os.Lstat(filepath.Join(dir, "data", "study.json")); !os.IsNotExist(err) {
		return err
	}
	if err := ensureDir(p.knowledgeDir()); err != nil {
		return err
	}
	if _, err := os.Lstat(p.marker()); !os.IsNotExist(err) {
		return err
	}
	return p.initState(true)
}
