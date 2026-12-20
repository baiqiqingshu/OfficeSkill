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
const usage = `用法:
  ai-study.exe init DIR [--demo]                      在新目录或空目录创建知识库
  ai-study.exe --root DIR [--desktop | serve | start | stop] [--port N]
  ai-study.exe --root DIR state
  ai-study.exe --root DIR migrate                     备份 v1/v2 并迁移到 v3 Markdown
  ai-study.exe --root DIR apply [UTF8文件]
  ai-study.exe --root DIR search [--topic ID] 关键词

已有知识库请用 --root DIR 指向包含 knowledge/ 的目录，也可紧跟在命令后。
默认打开浏览器（127.0.0.1:47863），--desktop 打开桌面客户端，serve 前台运行服务。
start 后台启动或复用本库服务并输出网址，stop 停止本库服务。`

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func parseService(args []string) (string, int, error) {
	mode, port := "", defaultPort
	havePort := false
	for len(args) > 0 {
		switch args[0] {
		case "--desktop", "serve", "start", "stop":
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

func validDirArg(dir string) bool {
	return strings.TrimSpace(dir) != "" && !strings.HasPrefix(dir, "-")
}

func run(args []string) error {
	if len(args) == 0 || args[0] == "--help" || args[0] == "-h" ||
		len(args) == 2 && args[0] == "init" && (args[1] == "--help" || args[1] == "-h") {
		fmt.Println(usage)
		return nil
	}
	if args[0] == "init" {
		if !(len(args) == 2 || len(args) == 3 && args[2] == "--demo") || !validDirArg(args[1]) {
			return errors.New(usage)
		}
		dir, err := filepath.Abs(args[1])
		if err != nil {
			return err
		}
		if err := initialize(dir, len(args) == 3); err != nil {
			return err
		}
		fmt.Println(dir)
		return nil
	}

	// Only consume --root before or immediately after the command, never in search text.
	if len(args) >= 3 && args[0] != "--root" && args[1] == "--root" {
		args = append([]string{"--root", args[2], args[0]}, args[3:]...)
	}
	if len(args) < 2 || args[0] != "--root" || !validDirArg(args[1]) {
		return errors.New("请用 --root DIR 指定知识库根目录。\n" + usage)
	}
	dir, err := filepath.Abs(args[1])
	if err != nil {
		return err
	}
	p := project(dir)
	if err := checkDir(p.knowledgeDir()); err != nil {
		return fmt.Errorf("--root 必须指向包含 knowledge/ 的目录：%w", err)
	}
	args = args[2:]
	var result any
	switch {
	case len(args) == 0 || args[0] == "--port" || args[0] == "--desktop" || args[0] == "serve" || args[0] == "start" || args[0] == "stop":
		mode, port, err := parseService(args)
		if err != nil {
			return err
		}
		switch mode {
		case "start":
			return p.startServer(port)
		case "stop":
			return p.stopServer(port)
		}
		err = p.serve(mode, port)
		if err != nil && mode != "serve" {
			showStartupError(err)
		}
		return err
	case args[0] == "state" && len(args) == 1:
		result, err = p.state()
	case args[0] == "migrate" && len(args) == 1:
		result, err = p.migrate()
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
	default:
		return errors.New(usage)
	}
	if err != nil {
		return err
	}
	return json.NewEncoder(os.Stdout).Encode(result)
}

func initialize(dir string, demo bool) error {
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	if err := checkDir(dir); err != nil {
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
	ignore := filepath.Join(dir, ".gitignore")
	if err := createFile(ignore, strings.NewReader("*\n"), 0600); err != nil {
		return err
	}
	created = append(created, ignore)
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
