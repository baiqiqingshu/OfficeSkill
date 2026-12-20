package main

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/csv"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"projectboard/internal/api"
	"projectboard/internal/excel"
	"projectboard/internal/filebridge"
	"projectboard/internal/launcher"
	"projectboard/internal/payload"
	"projectboard/internal/peres"
	"projectboard/internal/query"
	"projectboard/internal/schema"
	"projectboard/internal/spec"
	"projectboard/internal/store"
	"projectboard/internal/widgets"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

var version = "0.1.0"

type validationError struct{ error }

func main() { launcher.Console(); code := run(os.Args[1:]); os.Exit(code) }
func run(args []string) int {
	machine := false
	clean := []string{}
	for _, a := range args {
		if a == "--json" {
			machine = true
		} else {
			clean = append(clean, a)
		}
	}
	args = clean
	cmd := "serve"
	if len(args) > 0 && !strings.HasPrefix(args[0], "-") {
		cmd = args[0]
		args = args[1:]
	}
	out, e := execute(cmd, args, machine)
	if e != nil {
		code := 1
		if _, ok := e.(validationError); ok {
			code = 2
		}
		if machine {
			json.NewEncoder(os.Stdout).Encode(map[string]any{"ok": false, "error": map[string]any{"message": e.Error()}, "exitCode": code})
		} else {
			fmt.Fprintln(os.Stderr, "错误："+e.Error())
		}
		return code
	}
	if out != nil {
		if machine {
			json.NewEncoder(os.Stdout).Encode(map[string]any{"ok": true, "data": out})
		} else if s, ok := out.(string); ok {
			fmt.Println(s)
		} else {
			b, _ := json.MarshalIndent(out, "", "  ")
			fmt.Println(string(b))
		}
	}
	return 0
}
func execute(cmd string, args []string, machine bool) (any, error) {
	fs := flag.NewFlagSet(cmd, flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	dir := fs.String("dir", "", "看板工程目录")
	out := fs.String("out", "", "输出路径")
	fs.StringVar(out, "o", "", "输出路径")
	title := fs.String("title", "工业看板", "看板标题")
	template := fs.String("template", "production", "模板名称")
	exe := fs.String("exe", "", "可执行文件")
	dataset := fs.String("dataset", "", "数据集")
	dataDir := fs.String("data-dir", "", "数据目录")
	if runtime.GOOS == "linux" && cmd == "serve" {
		fs.StringVar(dataDir, "data", "", "容器数据目录")
	}
	withData := fs.String("with-data", "", "当前数据目录")
	port := fs.Int("port", 0, "端口")
	lan := fs.Bool("lan", false, "局域网访问")
	noBrowser := fs.Bool("no-browser", false, "不打开浏览器（同时不开窗口）")
	noWindow := fs.Bool("no-window", false, "只启动服务，不打开窗口")
	browser := fs.Bool("browser", false, "使用系统默认浏览器而不是桌面窗口")
	processName := fs.String("process-name", "", "自定义进程名（输出 exe 文件名，不含 .exe）")
	icon := fs.String("icon", "", "自定义 exe 图标（.ico/.png/.jpg；相对路径按工程目录解析）")
	if cmd == "widgets" && len(args) > 0 && !strings.HasPrefix(args[0], "-") {
		if len(args) > 1 {
			return nil, fmt.Errorf("widgets 只接受一个控件类型")
		}
		return widgets.Get(args[0])
	}
	if e := fs.Parse(args); e != nil {
		return nil, fmt.Errorf("参数不正确：%w；请使用 --dir、--out 等完整参数", e)
	}
	if fs.NArg() > 0 {
		return nil, fmt.Errorf("无法识别参数：%s", strings.Join(fs.Args(), " "))
	}
	mode := "window"
	if *noBrowser || *noWindow {
		mode = "none"
	} else if *browser {
		mode = "browser"
	}
	switch cmd {
	case "version":
		return "项目看板 project_board " + version, nil
	case "widgets":
		return widgets.All(), nil
	case "new":
		if *out == "" {
			return nil, fmt.Errorf("请使用 --out 指定新工程目录")
		}
		return createProject(*out, *title, *template)
	case "validate":
		p, e := validate(*dir)
		if e != nil {
			return nil, validationError{e}
		}
		return map[string]any{"message": "工程校验通过", "boardId": p.Board.ID, "datasets": len(p.Datasets), "pages": len(p.Pages)}, nil
	case "excel-template":
		p, e := validate(*dir)
		if e != nil {
			return nil, validationError{e}
		}
		d, e := p.Dataset(*dataset)
		if e != nil {
			return nil, e
		}
		if *out == "" {
			return nil, fmt.Errorf("请使用 --out 指定 .xlsx 路径")
		}
		f, e := excel.Template(p.Board.ID, d, nil)
		if e != nil {
			return nil, e
		}
		defer f.Close()
		e = f.SaveAs(*out)
		return "Excel 模板已生成：" + *out, e
	case "inspect":
		if *exe == "" {
			return nil, fmt.Errorf("请使用 --exe 指定打包文件")
		}
		p, e := payload.Read(*exe)
		if e != nil {
			return nil, e
		}
		return p.Manifest, nil
	case "unpack":
		if *exe == "" || *out == "" {
			return nil, fmt.Errorf("请填写 --exe 与 --out")
		}
		p, e := payload.Read(*exe)
		if e != nil {
			return nil, e
		}
		if e = p.Extract(*out); e != nil {
			return nil, e
		}
		if *withData != "" {
			s, e := store.Open(*withData)
			if e != nil {
				return nil, e
			}
			defer s.Close()
			if e = s.Export(*out); e != nil {
				return nil, e
			}
		}
		return "工程已解包：" + *out, nil
	case "pack":
		p, e := validate(*dir)
		if e != nil {
			return nil, validationError{e}
		}
		if *processName != "" {
			if _, e = cleanProcessName(*processName); e != nil {
				return nil, fmt.Errorf("--process-name：%w", e)
			}
		}
		if *out == "" {
			name, e := outputProcessName(p, *processName)
			if e != nil {
				return nil, e
			}
			*out = name + ".exe"
		}
		iconPath, e := resolveIconPath(p, *icon)
		if e != nil {
			return nil, e
		}
		absOut, e := filepath.Abs(*out)
		if e != nil {
			return nil, e
		}
		absDir, _ := filepath.Abs(*dir)
		if strings.HasPrefix(strings.ToLower(absOut), strings.ToLower(absDir)+string(os.PathSeparator)) {
			return nil, fmt.Errorf("输出 exe 不能放在工程目录中，请另选 --out 路径")
		}
		staging, e := os.MkdirTemp("", "board-pack-")
		if e != nil {
			return nil, e
		}
		defer os.RemoveAll(staging)
		if e = copyDir(*dir, staging); e != nil {
			return nil, e
		}
		seedDir, e := os.MkdirTemp("", "board-seed-")
		if e != nil {
			return nil, e
		}
		defer os.RemoveAll(seedDir)
		s, e := store.Open(seedDir)
		if e != nil {
			return nil, e
		}
		seeds, e := readSeeds(p)
		if e == nil {
			e = s.Init(p, seeds)
		}
		if e == nil {
			_, e = s.DB.Exec(`PRAGMA wal_checkpoint(TRUNCATE)`)
		}
		s.Close()
		if e != nil {
			return nil, e
		}
		b, e := os.ReadFile(filepath.Join(seedDir, "board.db"))
		if e != nil {
			return nil, e
		}
		if e = os.WriteFile(filepath.Join(staging, "seed.db"), b, 0600); e != nil {
			return nil, e
		}
		self, e := os.Executable()
		if e != nil {
			return nil, e
		}
		manifest, e := payload.Pack(self, staging, *out, version, payload.PackOptions{IconPath: iconPath})
		if e != nil {
			return nil, e
		}
		return map[string]any{"message": "打包成功，载荷 SHA256 自检通过", "out": *out, "processName": filepath.Base(*out), "customIcon": iconPath != "", "manifest": manifest}, nil
	case "serve", "preview":
		if runtime.GOOS == "linux" && cmd == "serve" && *dir != "" {
			return nil, serveContainer(*dir, *dataDir, *port, machine)
		}
		if cmd == "preview" {
			if *dir == "" {
				return nil, fmt.Errorf("preview 必须指定 --dir")
			}
			p, e := validate(*dir)
			if e != nil {
				return nil, validationError{e}
			}
			temp, e := os.MkdirTemp("", "board-preview-")
			if e != nil {
				return nil, e
			}
			defer removeAll(temp)
			if !machine {
				fmt.Println("预览使用临时数据库；原型不监听工程文件变化，修改后请重新启动预览。")
			}
			return nil, serve(p, *dir, temp, *port, *lan, mode, machine, false)
		}
		self, e := os.Executable()
		if e != nil {
			return nil, e
		}
		packed, e := payload.Read(self)
		if e != nil {
			if strings.Contains(e.Error(), "无看板载荷") {
				return nil, emptyServe(*port, mode, machine)
			}
			return nil, e
		}
		temp, e := os.MkdirTemp("", "board-runtime-")
		if e != nil {
			return nil, e
		}
		defer os.RemoveAll(temp)
		if e = packed.Extract(temp); e != nil {
			return nil, e
		}
		p, e := spec.Load(temp)
		if e != nil {
			return nil, e
		}
		dd, e := launcher.DataDir(self, p.Board.ID, *dataDir)
		if e != nil {
			return nil, e
		}
		return nil, serve(p, temp, dd, *port, *lan, mode, machine, true)
	default:
		return nil, fmt.Errorf("未知命令 %s；可用：new/validate/preview/pack/unpack/inspect/widgets/serve/version/excel-template", cmd)
	}
}

var reservedWindowsNames = map[string]bool{
	"CON": true, "PRN": true, "AUX": true, "NUL": true,
	"COM1": true, "COM2": true, "COM3": true, "COM4": true, "COM5": true, "COM6": true, "COM7": true, "COM8": true, "COM9": true,
	"LPT1": true, "LPT2": true, "LPT3": true, "LPT4": true, "LPT5": true, "LPT6": true, "LPT7": true, "LPT8": true, "LPT9": true,
}

func cleanProcessName(raw string) (string, error) {
	name := strings.TrimSpace(raw)
	if strings.EqualFold(filepath.Ext(name), ".exe") {
		name = strings.TrimSuffix(name, filepath.Ext(name))
	}
	if name == "" {
		return "", fmt.Errorf("进程名不能为空")
	}
	if utf8.RuneCountInString(name) > 80 {
		return "", fmt.Errorf("进程名不能超过 80 个字符")
	}
	if strings.ContainsAny(name, `\/:*?"<>|`) {
		return "", fmt.Errorf("进程名不能包含路径或 Windows 文件名保留字符")
	}
	for _, r := range name {
		if r < 32 || r == 127 {
			return "", fmt.Errorf("进程名不能包含控制字符")
		}
	}
	if strings.HasSuffix(name, ".") || strings.HasSuffix(name, " ") {
		return "", fmt.Errorf("进程名不能以空格或点结尾")
	}
	first := strings.ToUpper(strings.SplitN(name, ".", 2)[0])
	if reservedWindowsNames[first] {
		return "", fmt.Errorf("进程名不能使用 Windows 保留设备名 %s", first)
	}
	return name, nil
}

func outputProcessName(p *spec.Project, cli string) (string, error) {
	if strings.TrimSpace(cli) != "" {
		return cleanProcessName(cli)
	}
	if strings.TrimSpace(p.Board.Distribution.ProcessName) != "" {
		return cleanProcessName(p.Board.Distribution.ProcessName)
	}
	return "board_" + p.Board.ID, nil
}

func projectRelativePath(root, value string) (string, error) {
	if strings.TrimSpace(value) == "" {
		return "", fmt.Errorf("路径不能为空")
	}
	if strings.ContainsRune(value, 0) {
		return "", fmt.Errorf("路径不能包含 NUL 字符")
	}
	if filepath.IsAbs(value) || strings.HasPrefix(value, `\`) || regexp.MustCompile(`^[A-Za-z]:`).MatchString(value) {
		return "", fmt.Errorf("工程内路径必须写相对路径")
	}
	clean := filepath.Clean(filepath.FromSlash(value))
	if clean == "." || clean == ".." || strings.HasPrefix(clean, ".."+string(os.PathSeparator)) {
		return "", fmt.Errorf("工程内路径不能越出工程目录")
	}
	full := filepath.Join(root, clean)
	absRoot, e := filepath.Abs(root)
	if e != nil {
		return "", e
	}
	absFull, e := filepath.Abs(full)
	if e != nil {
		return "", e
	}
	if !strings.HasPrefix(strings.ToLower(absFull), strings.ToLower(absRoot)+string(os.PathSeparator)) {
		return "", fmt.Errorf("工程内路径不能越出工程目录")
	}
	return full, nil
}

func resolveIconPath(p *spec.Project, cli string) (string, error) {
	raw := strings.TrimSpace(cli)
	if raw == "" {
		raw = strings.TrimSpace(p.Board.Distribution.Icon)
	}
	if raw == "" {
		return "", nil
	}
	path := raw
	if !filepath.IsAbs(raw) && !strings.HasPrefix(raw, `\`) && !regexp.MustCompile(`^[A-Za-z]:`).MatchString(raw) {
		var e error
		path, e = projectRelativePath(p.Dir, raw)
		if e != nil {
			return "", fmt.Errorf("图标路径：%w", e)
		}
	}
	if _, e := peres.LoadIcon(path); e != nil {
		return "", fmt.Errorf("图标无效：%w", e)
	}
	return path, nil
}

func validateDistribution(p *spec.Project) error {
	if strings.TrimSpace(p.Board.Distribution.ProcessName) != "" {
		if _, e := cleanProcessName(p.Board.Distribution.ProcessName); e != nil {
			return fmt.Errorf("board.json distribution.processName：%w", e)
		}
	}
	if strings.TrimSpace(p.Board.Distribution.Icon) != "" {
		path, e := projectRelativePath(p.Dir, p.Board.Distribution.Icon)
		if e != nil {
			return fmt.Errorf("board.json distribution.icon：%w", e)
		}
		if _, e = peres.LoadIcon(path); e != nil {
			return fmt.Errorf("board.json distribution.icon：%w", e)
		}
	}
	return nil
}

func removeAll(dir string) {
	for i := 0; i < 20; i++ {
		if os.RemoveAll(dir) == nil {
			return
		}
		time.Sleep(250 * time.Millisecond)
	}
}

var componentName = regexp.MustCompile(`^[a-z][a-z0-9-]*$`)

func validate(dir string) (*spec.Project, error) {
	if dir == "" {
		return nil, fmt.Errorf("请使用 --dir 指定含 board.json 的工程目录")
	}
	p, e := spec.Load(dir)
	if e != nil {
		return nil, e
	}
	if e = validateDistribution(p); e != nil {
		return nil, e
	}
	if e = spec.Scan(dir); e != nil {
		return nil, e
	}
	components, _ := filepath.Glob(filepath.Join(dir, "components", "*.js"))
	for _, file := range components {
		b, e := filebridge.ReadFile(file)
		if e != nil {
			return nil, e
		}
		name := strings.TrimSuffix(filepath.Base(file), ".js")
		if !componentName.MatchString(name) || !strings.Contains(string(b), "export default") || !regexp.MustCompile(`name\s*:\s*['"]`+regexp.QuoteMeta(name)+`['"]`).Match(b) {
			return nil, fmt.Errorf("%s：自定义控件需包含 export default，name 必须与 kebab-case 文件名一致", file)
		}
	}
	for _, pg := range p.Pages {
		for _, w := range pg.Widgets {
			if _, e = widgets.Get(w.Type); e != nil {
				if _, e = os.Stat(filepath.Join(dir, "components", w.Type+".js")); e != nil || !componentName.MatchString(w.Type) {
					return nil, fmt.Errorf("页面 %s 控件 %s：未知控件类型 %s", pg.ID, w.ID, w.Type)
				}
			}
			queries := map[string]json.RawMessage{}
			for k, v := range w.Queries {
				queries[k] = v
			}
			if len(w.Query) > 0 {
				queries["main"] = w.Query
			}
			for _, raw := range queries {
				var q query.Query
				if e = json.Unmarshal(raw, &q); e != nil {
					return nil, fmt.Errorf("页面 %s 控件 %s：查询 JSON 错误", pg.ID, w.ID)
				}
				if _, _, _, e = query.Compile(q, p, nil); e != nil {
					return nil, fmt.Errorf("pages/%s.json 控件 %s：%w", pg.ID, w.ID, e)
				}
			}
		}
	}
	seeds, e := readSeeds(p)
	if e != nil {
		return nil, e
	}
	for _, d := range p.Datasets {
		_, issues := schema.Rows(d, seeds[d.ID])
		if len(issues) > 0 {
			return nil, fmt.Errorf("seed/%s：%s", d.ID, store.JSON(issues))
		}
	}
	return p, nil
}
func readSeeds(p *spec.Project) (map[string][]map[string]any, error) {
	out := map[string][]map[string]any{}
	for _, d := range p.Datasets {
		files, _ := filepath.Glob(filepath.Join(p.Dir, "seed", d.ID+".*"))
		for _, file := range files {
			switch strings.ToLower(filepath.Ext(file)) {
			case ".json":
				var rows []map[string]any
				if e := spec.ReadJSON(file, &rows); e != nil {
					return nil, e
				}
				out[d.ID] = append(out[d.ID], rows...)
			case ".csv":
				b, e := filebridge.ReadFile(file)
				if e != nil {
					return nil, e
				}
				r := csv.NewReader(bytes.NewReader(b))
				r.FieldsPerRecord = -1
				records, e := r.ReadAll()
				if e != nil {
					return nil, e
				}
				if len(records) == 0 {
					continue
				}
				for _, vals := range records[1:] {
					row := map[string]any{}
					for i, h := range records[0] {
						if i >= len(vals) {
							continue
						}
						h = strings.TrimPrefix(h, "\ufeff")
						for _, c := range d.Columns {
							if c.Key == h || c.Title == h {
								row[c.Key] = vals[i]
							}
						}
					}
					out[d.ID] = append(out[d.ID], row)
				}
			case ".xlsx":
				b, e := filebridge.ReadFile(file)
				if e != nil {
					return nil, e
				}
				imp, e := excel.Parse(bytes.NewReader(b), d)
				if e != nil {
					return nil, e
				}
				if len(imp.Errors) > 0 {
					return nil, fmt.Errorf("%s：%s", file, store.JSON(imp.Errors))
				}
				out[d.ID] = append(out[d.ID], imp.Rows...)
			}
		}
	}
	return out, nil
}
func copyDir(src, dst string) error {
	return filepath.WalkDir(src, func(path string, d os.DirEntry, e error) error {
		if e != nil {
			return e
		}
		if d.Type()&os.ModeSymlink != 0 {
			return fmt.Errorf("工程不能包含符号链接")
		}
		rel, _ := filepath.Rel(src, path)
		target := filepath.Join(dst, rel)
		if d.IsDir() {
			return os.MkdirAll(target, 0755)
		}
		b, e := filebridge.ReadFile(path)
		if e != nil {
			return e
		}
		return os.WriteFile(target, b, 0644)
	})
}
func createProject(out, title, template string) (any, error) {
	if _, e := os.Stat(filepath.Join(out, "board.json")); e == nil {
		return nil, fmt.Errorf("目标已包含 board.json，请选择空目录")
	}
	if !regexp.MustCompile(`^[A-Za-z0-9_-]+$`).MatchString(template) {
		return nil, fmt.Errorf("模板名只能包含字母、数字、下划线和连字符")
	}
	self, _ := os.Executable()
	root := filepath.Dir(filepath.Dir(self))
	source := filepath.Join(root, "templates", template)
	if st, e := os.Stat(source); e == nil && st.IsDir() {
		if e = copyDir(source, out); e != nil {
			return nil, e
		}
		p, e := spec.Load(out)
		if e != nil {
			return nil, e
		}
		p.Board.Title = title
		if e = spec.WriteJSON(filepath.Join(out, "board.json"), p.Board); e != nil {
			return nil, e
		}
		return "工程已创建：" + out, nil
	}
	switch template {
	case "blank", "production", "quality", "equipment":
	default:
		return nil, fmt.Errorf("模板请选择 production/quality/equipment/blank")
	}
	b := spec.Board{ID: "my_board", Title: title, SpecVersion: 1, Theme: "graphite", Settings: map[string]any{"port": launcher.DefaultPort, "refreshSeconds": 60, "agentReadRows": false}, Pages: []string{"overview"}}
	if e := spec.WriteJSON(filepath.Join(out, "board.json"), b); e != nil {
		return nil, e
	}
	pg := spec.Page{ID: "overview", Title: "总览", Widgets: []spec.Widget{}, Play: map[string]any{"include": true}}
	if e := spec.WriteJSON(filepath.Join(out, "pages", "overview.json"), pg); e != nil {
		return nil, e
	}
	os.MkdirAll(filepath.Join(out, "datasets"), 0755)
	return "工程已创建：" + out, nil
}
func waitExit(mode, title, url string) {
	if mode != "none" && launcher.Headless() {
		launcher.Notice(title, "看板服务正在运行：\n"+url+"\n\n点击“确定”将关闭服务并退出。")
		return
	}
	ch := make(chan os.Signal, 1)
	signal.Notify(ch, os.Interrupt)
	defer signal.Stop(ch)
	<-ch
}
func serve(p *spec.Project, dir, dd string, port int, lan bool, mode string, machine, useSeed bool) error {
	if existing, ok := launcher.Existing(dd, p.Board.ID); ok {
		url := "http://127.0.0.1:" + strconv.Itoa(existing)
		if !machine {
			fmt.Println("看板已在运行：" + url)
		}
		switch mode {
		case "window":
			launcher.OpenUI(url, p.Board.Title, dd, func(f string, a ...any) { fmt.Fprintf(os.Stderr, f+"\n", a...) })
		case "browser":
			launcher.Browser(url)
		}
		return nil
	}
	var seeds map[string][]map[string]any
	dbfile := filepath.Join(dd, "board.db")
	if _, err := os.Stat(dbfile); os.IsNotExist(err) {
		if useSeed {
			b, readErr := os.ReadFile(filepath.Join(dir, "seed.db"))
			if readErr == nil {
				if err = os.MkdirAll(dd, 0755); err != nil {
					return err
				}
				if err = os.WriteFile(dbfile, b, 0600); err != nil {
					return err
				}
			} else if !os.IsNotExist(readErr) {
				return readErr
			}
		}
		if _, err = os.Stat(dbfile); os.IsNotExist(err) {
			var e error
			seeds, e = readSeeds(p)
			if e != nil {
				return e
			}
		}
	}
	s, e := store.Open(dd)
	if e != nil {
		return e
	}
	defer s.Close()
	if e = s.Init(p, seeds); e != nil {
		return e
	}
	if mode == "container" {
		return listenContainer(api.New(s, p, version, dir), dd, port, machine)
	}
	current, e := s.Project()
	if e != nil {
		return e
	}
	if port == 0 {
		if v, ok := current.Board.Settings["port"].(float64); ok {
			port = int(v)
			// 18080 是旧版本默认端口且较易冲突。已有数据目录首次启动新版本时自动迁移一次；
			// 迁移后如用户仍明确改回 18080，则尊重该设置。
			if port == 18080 {
				var migrated string
				_ = s.DB.QueryRow(`SELECT value FROM _meta_board WHERE key='port28379Migration'`).Scan(&migrated)
				if migrated == "" {
					current.Board.Settings["port"] = float64(launcher.DefaultPort)
					e = s.Write("system", "port-migration", "board", false, func(tx *sql.Tx) error {
						if err := store.SaveProject(tx, current); err != nil {
							return err
						}
						_, err := tx.Exec(`INSERT OR REPLACE INTO _meta_board(key,value) VALUES('port28379Migration','"done"')`)
						return err
					})
					if e != nil {
						return e
					}
					port = launcher.DefaultPort
				}
			}
		}
	}
	configured, _ := current.Board.Settings["lan"].(bool)
	lan = lan || configured
	if lan && !configured {
		if current.Board.Settings == nil {
			current.Board.Settings = map[string]any{}
		}
		current.Board.Settings["lan"] = true
		e = s.Write("system", "lan-start", "board", false, func(tx *sql.Tx) error { return store.SaveProject(tx, current) })
		if e != nil {
			return e
		}
	}
	handler := api.New(s, p, version, dir)
	handler.Log = launcher.Logger(dd)
	defer handler.Close()
	server, e := launcher.Start(handler, port, lan)
	if e != nil {
		return e
	}
	handler.Rebind = server.Rebind
	handler.Port = func() int { return server.Port }
	defer func() {
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		if server.Shutdown(ctx) != nil {
			server.Close()
		}
	}()
	if e = launcher.WriteLock(dd, p.Board.ID, server.Port); e != nil {
		return e
	}
	defer os.Remove(filepath.Join(dd, "lock.json"))
	url := "http://127.0.0.1:" + strconv.Itoa(server.Port)
	if machine {
		json.NewEncoder(os.Stdout).Encode(map[string]any{"ok": true, "data": map[string]any{"url": url, "dataDir": dd, "service": launcher.Service}})
	} else {
		fmt.Println("看板已启动：" + url + "；管理端：" + url + "/admin；按 Ctrl+C 退出。")
	}
	handler.Log.Printf("操作=启动 看板=%s 端口=%d 模式=%s", p.Board.ID, server.Port, mode)
	logf := func(f string, a ...any) {
		handler.Log.Printf(f, a...)
		if !machine {
			fmt.Fprintf(os.Stderr, f+"\n", a...)
		}
	}
	switch mode {
	case "window":
		handler.SetDesktop(true)
		if launcher.OpenUI(url, p.Board.Title, dd, logf) {
			handler.Log.Printf("操作=窗口关闭，服务退出")
			return nil
		}
		handler.SetDesktop(false)
	case "browser":
		launcher.Browser(url)
	}
	waitExit(mode, p.Board.Title, url)
	return nil
}
func emptyServe(port int, mode string, machine bool) error {
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
		io.WriteString(w, "<!doctype html><meta charset=utf-8><h1>无看板</h1><p>此程序尚未打包看板，请使用 project_board.exe pack --dir 工程目录 --out 看板.exe，或使用 preview --dir 预览工程。</p>")
	})
	s, e := launcher.Start(handler, port, false)
	if e != nil {
		return e
	}
	defer s.Close()
	url := "http://127.0.0.1:" + strconv.Itoa(s.Port)
	if machine {
		json.NewEncoder(os.Stdout).Encode(map[string]any{"ok": true, "data": map[string]string{"url": url, "message": "无看板"}})
	} else {
		fmt.Println("无看板，提示页：" + url)
	}
	switch mode {
	case "window":
		dd := filepath.Join(os.TempDir(), "ProjectBoard-empty")
		if launcher.OpenUI(url, "工业看板", dd, func(f string, a ...any) { fmt.Fprintf(os.Stderr, f+"\n", a...) }) {
			return nil
		}
	case "browser":
		launcher.Browser(url)
	}
	waitExit(mode, "工业看板", url)
	return nil
}
