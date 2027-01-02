package main

import (
	"context"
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
  ai-study.exe [start | serve | --desktop] [--root DIR] [--scan DIR ...] [--port N]
  ai-study.exe stop
  ai-study.exe libraries                              离线只读列出当前用户的知识库（JSON，无参数）
  ai-study.exe --root DIR state
  ai-study.exe --root DIR migrate                     备份 v1/v2 并迁移到 v3 Markdown
  ai-study.exe --root DIR apply [UTF8文件]
  ai-study.exe --root DIR search [--topic ID] 关键词
  ai-study.exe --root DIR doctor                      只读检查透明加密与 Python 读取桥

已有知识库请用 --root DIR 指向包含 knowledge/ 的目录，也可紧跟在命令后。
所有启动方式均后台启动或复用当前用户的服务（默认 127.0.0.1:47863）。
默认打开浏览器，--desktop 打开独立桌面客户端，start 和 serve 仅输出网址。--scan 可重复。
仅可使用不带参数的 stop 停止当前用户的整个服务。`

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

type serviceOptions struct {
	mode, root string
	scans      []string
	port       int
}

func runService(args []string) error {
	opts := serviceOptions{port: defaultPort}
	bareStop := len(args) == 1 && args[0] == "stop"
	havePort := false
	for len(args) > 0 {
		switch args[0] {
		case "--desktop", "serve", "start", "stop":
			if args[0] == "stop" && !bareStop {
				return errors.New("stop 不接受 --root、--port 或其他参数。仅可使用 ai-study.exe stop 停止当前用户的整个服务")
			}
			if opts.mode != "" {
				return errors.New(usage)
			}
			opts.mode = args[0]
		case "--root", "--scan":
			if len(args) < 2 || !validDirArg(args[1]) {
				return errors.New(usage)
			}
			dir, err := filepath.Abs(args[1])
			if err != nil {
				return err
			}
			if args[0] == "--scan" {
				opts.scans = append(opts.scans, dir)
			} else if opts.root == "" {
				opts.root = dir
			} else {
				return errors.New(usage)
			}
			args = args[1:]
		case "--port":
			if havePort || len(args) < 2 {
				return errors.New(usage)
			}
			n, err := strconv.ParseUint(args[1], 10, 16)
			if err != nil || n == 0 {
				return errors.New("--port 必须为 1 到 65535 的整数")
			}
			havePort, opts.port = true, int(n)
			args = args[1:]
		default:
			return errors.New(usage)
		}
		args = args[1:]
	}
	target, err := manageService(opts)
	if err == nil && opts.mode != "stop" {
		fmt.Println(target)
		switch opts.mode {
		case "--desktop":
			title := "AI 伴学"
			if opts.root != "" {
				title += " · " + filepath.Base(opts.root)
			}
			err = runDesktop(context.Background(), target, title, "global")
		case "":
			err = openBrowser(target)
		}
	}
	if err != nil && (opts.mode == "" || opts.mode == "--desktop") {
		showStartupError(err)
	}
	return err
}

func validDirArg(dir string) bool {
	return strings.TrimSpace(dir) != "" && !strings.HasPrefix(dir, "-")
}

func run(args []string) error {
	if len(args) == 0 {
		return runService(args)
	}
	if args[0] == "--help" || args[0] == "-h" ||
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

	if len(args) == 2 && args[0] == "--internal-service" && os.Getenv("AI_STUDY_CHILD") == "1" {
		os.Unsetenv("AI_STUDY_CHILD")
		port, err := strconv.ParseUint(args[1], 10, 16)
		if err != nil || port == 0 {
			err = errors.New(usage)
		} else {
			err = serve(int(port))
		}
		if err != nil {
			// Before readiness stdout is the launcher's private status pipe.
			json.NewEncoder(os.Stdout).Encode(err.Error())
		}
		return err
	}

	command := args[0]
	if command == "--root" && len(args) >= 3 {
		command = args[2]
	}
	switch command {
	case "libraries":
		if len(args) != 1 {
			return errors.New(usage)
		}
		dir, err := serviceDirPath()
		if err != nil {
			return err
		}
		if err := checkDir(dir); err != nil && !os.IsNotExist(err) {
			return err
		}
		cfg, err := readCatalogConfig(filepath.Join(dir, "catalog.json"))
		if err != nil {
			return err
		}
		return json.NewEncoder(os.Stdout).Encode(map[string][]library{"libraries": cfg.discover().Libraries})
	case "state", "migrate", "apply", "search", "doctor":
	default:
		return runService(args)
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
	case args[0] == "state" && len(args) == 1:
		result, err = p.state()
	case args[0] == "migrate" && len(args) == 1:
		result, err = p.migrate()
	case args[0] == "doctor" && len(args) == 1:
		result, err = p.doctor()
	case args[0] == "apply" && len(args) <= 2:
		var data []byte
		if len(args) == 2 {
			data, err = readFile(args[1])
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
	const ignoreRules = `/knowledge/.study.lock
/knowledge/**/.*.tmp
/.study-undo-*/
/.study-migrate-*/
/knowledge-*-backup-*/
/*.zip
`
	if err := createFile(ignore, strings.NewReader(ignoreRules), 0600); err != nil {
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
