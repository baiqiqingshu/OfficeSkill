package spec

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"projectboard/internal/filebridge"
	"regexp"
	"strings"
)

type Rules struct {
	Required        bool     `json:"required,omitempty"`
	Unique          bool     `json:"unique,omitempty"`
	Enum            []string `json:"enum,omitempty"`
	Min             *float64 `json:"min,omitempty"`
	Max             *float64 `json:"max,omitempty"`
	Pattern         string   `json:"pattern,omitempty"`
	MaxLength       int      `json:"maxLength,omitempty"`
	Default         any      `json:"default,omitempty"`
	CaseInsensitive bool     `json:"caseInsensitive,omitempty"`
}
type Column struct {
	Key     string         `json:"key"`
	Title   string         `json:"title"`
	Type    string         `json:"type"`
	Rules   Rules          `json:"rules"`
	Display map[string]any `json:"display,omitempty"`
	Indexed bool           `json:"indexed,omitempty"`
}
type Dataset struct {
	ID          string         `json:"id"`
	Title       string         `json:"title"`
	Description string         `json:"description,omitempty"`
	PrimaryKey  []string       `json:"primaryKey,omitempty"`
	Columns     []Column       `json:"columns"`
	Excel       map[string]any `json:"excel,omitempty"`
}
type Shift struct {
	Name  string `json:"name"`
	Start string `json:"start"`
	End   string `json:"end"`
}
type Distribution struct {
	ProcessName string `json:"processName,omitempty"`
	Icon        string `json:"icon,omitempty"`
}

type Board struct {
	ID           string         `json:"boardId"`
	Title        string         `json:"title"`
	SpecVersion  int            `json:"specVersion"`
	Theme        string         `json:"theme"`
	Tokens       map[string]any `json:"tokens,omitempty"`
	Settings     map[string]any `json:"settings"`
	Distribution Distribution   `json:"distribution,omitempty"`
	Pages        []string       `json:"pages"`
}
type Widget struct {
	ID      string                     `json:"id"`
	Type    string                     `json:"type"`
	Title   string                     `json:"title"`
	Grid    map[string]any             `json:"grid"`
	Query   json.RawMessage            `json:"query,omitempty"`
	Queries map[string]json.RawMessage `json:"queries,omitempty"`
	Props   map[string]any             `json:"props,omitempty"`
	Style   map[string]any             `json:"style,omitempty"`
}
type Page struct {
	ID      string           `json:"id"`
	Title   string           `json:"title"`
	Layout  map[string]any   `json:"layout,omitempty"`
	Filters []map[string]any `json:"filters,omitempty"`
	Play    map[string]any   `json:"play,omitempty"`
	Widgets []Widget         `json:"widgets"`
}
type Project struct {
	Board    Board     `json:"board"`
	Datasets []Dataset `json:"datasets"`
	Pages    []Page    `json:"pages"`
	Dir      string    `json:"-"`
}

var Ident = regexp.MustCompile(`^[a-z][a-z0-9_]{0,39}$`)
var widgetType = regexp.MustCompile(`^[a-z][a-z0-9-]{0,39}$`)
var boardIdent = regexp.MustCompile(`^[a-z][a-z0-9_-]{0,79}$`)

func Quote(s string) string {
	valid := Ident.MatchString(s)
	for _, prefix := range []string{"ds_", "old_"} {
		if strings.HasPrefix(s, prefix) && Ident.MatchString(strings.TrimPrefix(s, prefix)) {
			valid = true
		}
	}
	if !valid {
		panic("非法标识符")
	}
	return `"` + s + `"`
}
func ReadJSON(path string, v any) error {
	b, e := filebridge.ReadFile(path)
	if e != nil {
		return e
	}
	kind := ""
	if filepath.Base(path) == "board.json" {
		kind = "board"
	} else {
		switch filepath.Base(filepath.Dir(path)) {
		case "datasets":
			kind = "dataset"
		case "pages":
			kind = "page"
		}
	}
	if kind != "" {
		if e = ValidateJSON(kind, b); e != nil {
			return fmt.Errorf("%s：%w", path, e)
		}
	}
	if e = json.Unmarshal(b, v); e != nil {
		return fmt.Errorf("%s：JSON 格式错误：%w", path, e)
	}
	return nil
}
func WriteJSON(path string, v any) error {
	b, e := json.MarshalIndent(v, "", "  ")
	if e != nil {
		return e
	}
	if e = os.MkdirAll(filepath.Dir(path), 0755); e != nil {
		return e
	}
	return os.WriteFile(path, b, 0644)
}
func Load(dir string) (*Project, error) {
	p := &Project{Dir: dir}
	if e := ReadJSON(filepath.Join(dir, "board.json"), &p.Board); e != nil {
		return nil, e
	}
	for _, kind := range []string{"datasets", "pages"} {
		files, e := filepath.Glob(filepath.Join(dir, kind, "*.json"))
		if e != nil {
			return nil, e
		}
		for _, f := range files {
			if kind == "datasets" {
				var d Dataset
				if e = ReadJSON(f, &d); e != nil {
					return nil, e
				}
				p.Datasets = append(p.Datasets, d)
			} else {
				var page Page
				if e = ReadJSON(f, &page); e != nil {
					return nil, e
				}
				p.Pages = append(p.Pages, page)
			}
		}
	}
	return p, p.Validate()
}
func (p *Project) Dataset(id string) (Dataset, error) {
	for _, d := range p.Datasets {
		if d.ID == id {
			return d, nil
		}
	}
	return Dataset{}, fmt.Errorf("数据集 %s 不存在，请检查 datasets 文件", id)
}
func (d Dataset) Column(key string) (Column, bool) {
	for _, c := range d.Columns {
		if c.Key == key {
			return c, true
		}
	}
	return Column{}, false
}
func (p *Project) Validate() error {
	if !boardIdent.MatchString(p.Board.ID) || p.Board.Title == "" || p.Board.SpecVersion < 1 {
		return fmt.Errorf("board.json：请填写合法 boardId、中文标题及大于零的 specVersion")
	}
	seen := map[string]bool{}
	for _, d := range p.Datasets {
		if !Ident.MatchString(d.ID) || seen[d.ID] {
			return fmt.Errorf("数据集 %s：id 非法或重复", d.ID)
		}
		seen[d.ID] = true
		cols := map[string]bool{}
		for _, c := range d.Columns {
			if !Ident.MatchString(c.Key) || cols[c.Key] {
				return fmt.Errorf("数据集 %s：列 %s 非法或重复，请使用小写字母数字下划线", d.ID, c.Key)
			}
			cols[c.Key] = true
			switch c.Type {
			case "string", "int", "number", "date", "datetime", "bool", "enum":
			default:
				return fmt.Errorf("列 %s：类型 %s 不支持", c.Key, c.Type)
			}
			if c.Rules.Pattern != "" {
				if _, e := regexp.Compile(c.Rules.Pattern); e != nil {
					return fmt.Errorf("列 %s：正则表达式错误", c.Key)
				}
			}
			if c.Type == "enum" && len(c.Rules.Enum) == 0 {
				return fmt.Errorf("列 %s：enum 类型必须在 rules.enum 中提供取值", c.Key)
			}
		}
		pk := map[string]bool{}
		for _, k := range d.PrimaryKey {
			if !cols[k] || pk[k] {
				return fmt.Errorf("数据集 %s：主键列 %s 不存在或重复", d.ID, k)
			}
			pk[k] = true
		}
	}
	seen = map[string]bool{}
	pageSeen := map[string]bool{}
	for _, pg := range p.Pages {
		if !Ident.MatchString(pg.ID) || pageSeen[pg.ID] || pg.Title == "" {
			return fmt.Errorf("页面 %s：id 非法、重复或标题为空", pg.ID)
		}
		pageSeen[pg.ID] = true
		for _, w := range pg.Widgets {
			if !Ident.MatchString(w.ID) || seen[w.ID] {
				return fmt.Errorf("控件 %s：id 非法或重复", w.ID)
			}
			if !widgetType.MatchString(w.Type) {
				return fmt.Errorf("控件 %s：类型 %s 非法，请使用小写字母、数字和连字符", w.ID, w.Type)
			}
			seen[w.ID] = true
		}
	}
	for _, id := range p.Board.Pages {
		found := false
		for _, pg := range p.Pages {
			found = found || pg.ID == id
		}
		if !found {
			return fmt.Errorf("board.json：页面 %s 不存在", id)
		}
	}
	return nil
}

var external = regexp.MustCompile(`https?://[^\s"'<>\x60)]+`)

func Scan(dir string) error {
	return filepath.WalkDir(dir, func(path string, d os.DirEntry, e error) error {
		if e != nil {
			return e
		}
		if d.IsDir() {
			return nil
		}
		if d.Type()&os.ModeSymlink != 0 {
			return fmt.Errorf("工程不能含符号链接：%s", path)
		}
		info, e := d.Info()
		if e != nil {
			return e
		}
		relative, _ := filepath.Rel(dir, path)
		if strings.HasPrefix(filepath.ToSlash(relative), "assets/") && info.Size() > 2<<20 {
			return fmt.Errorf("素材 %s 超过 2MB，请压缩后重试", path)
		}
		if info.Size() > 512<<20 {
			return fmt.Errorf("文件 %s 超过 512MB，请拆分", path)
		}
		ext := strings.ToLower(filepath.Ext(path))
		if ext == ".xlsx" || ext == ".db" || ext == ".ico" || ext == ".png" || ext == ".jpg" || ext == ".jpeg" || ext == ".gif" || ext == ".webp" || ext == ".exe" {
			return nil
		}
		b, e := filebridge.ReadFile(path)
		if e != nil {
			return e
		}
		for _, u := range external.FindAllString(string(b), -1) {
			if u != "http://www.w3.org/2000/svg" && u != "http://www.w3.org/1999/xlink" && u != "http://www.w3.org/XML/1998/namespace" {
				return fmt.Errorf("%s：发现外链 %s，请改为本地资源", path, u)
			}
		}
		return nil
	})
}
