package api

import (
	"database/sql"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"projectboard/internal/excel"
	"projectboard/internal/filebridge"
	"projectboard/internal/launcher"
	"projectboard/internal/spec"
	"projectboard/internal/store"
	"strconv"
	"strings"
	"time"
)

type quickDataset struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	Rows  int    `json:"rows"`
	Sheet string `json:"sheet"`
	hash  string
}
type quickSession struct {
	ID        string
	Path      string
	Dir       string
	StartedAt time.Time
	Datasets  []quickDataset
	Opened    bool
	OpenError string
}

const quickPrefix = "board-quickedit-"
const maxIssues = 1000

func (s *Server) localOnly(w http.ResponseWriter, r *http.Request) bool {
	if Local(r) {
		return true
	}
	Fail(w, 403, "LOCAL_ONLY", fmt.Errorf("该操作会在运行看板的电脑上打开程序，仅限本机访问"))
	return false
}
func (s *Server) desktopAPI(w http.ResponseWriter, r *http.Request, p *spec.Project, a []string) {
	port := 0
	if s.Port != nil {
		port = s.Port()
	}
	if port == 0 {
		_, h, _ := net.SplitHostPort(r.Host)
		port, _ = strconv.Atoi(h)
	}
	url := "http://127.0.0.1:" + strconv.Itoa(port)
	if !Local(r) {
		url = "http://" + r.Host
	}
	if len(a) == 1 && r.Method == "GET" {
		lan, _ := p.Board.Settings["lan"].(bool)
		urls := []string{}
		if lan {
			addrs, _ := net.InterfaceAddrs()
			for _, addr := range addrs {
				if n, ok := addr.(*net.IPNet); ok && n.IP.To4() != nil && !n.IP.IsLoopback() && !n.IP.IsLinkLocalUnicast() {
					urls = append(urls, "http://"+n.IP.String()+":"+strconv.Itoa(port))
				}
			}
		}
		OK(w, map[string]any{"desktop": s.desktop.Load() && Local(r), "local": Local(r), "url": url, "lan": lan, "lanUrls": urls})
		return
	}
	if len(a) == 2 && a[1] == "open-browser" && r.Method == "POST" {
		if !s.localOnly(w, r) {
			return
		}
		if e := launcher.Browser(url); e != nil {
			Fail(w, 500, "OPEN_FAILED", e)
			return
		}
		OK(w, map[string]any{"opened": true, "url": url})
		return
	}
	Fail(w, 404, "NOT_FOUND", fmt.Errorf("桌面接口不存在或请求方法不正确"))
}
func safeFileName(s string) string {
	s = strings.Map(func(r rune) rune {
		if strings.ContainsRune(`<>:"/\|?*`, r) || r < 32 {
			return '_'
		}
		return r
	}, strings.TrimSpace(s))
	if s == "" {
		s = "看板"
	}
	if r := []rune(s); len(r) > 40 {
		s = string(r[:40])
	}
	return s
}
func (q *quickSession) lockFile() bool {
	for _, pattern := range []string{"~$*", ".~*"} {
		if m, _ := filepath.Glob(filepath.Join(q.Dir, pattern)); len(m) > 0 {
			return true
		}
	}
	return false
}
func (q *quickSession) view() map[string]any {
	out := map[string]any{"active": true, "id": q.ID, "path": q.Path, "datasets": q.Datasets, "startedAt": q.StartedAt.Format(time.RFC3339), "fileModifiedAt": "", "modifiedSinceStart": false, "excelLockFile": q.lockFile(), "opened": q.Opened, "openError": q.OpenError}
	if st, e := os.Stat(q.Path); e == nil {
		out["fileModifiedAt"] = st.ModTime().Format(time.RFC3339)
		out["modifiedSinceStart"] = st.ModTime().After(q.StartedAt)
	} else {
		out["fileMissing"] = true
	}
	return out
}
func removeQuickDir(dir string) {
	if os.RemoveAll(dir) == nil {
		return
	}
	go func() {
		for i := 0; i < 60; i++ {
			time.Sleep(5 * time.Second)
			if os.RemoveAll(dir) == nil {
				return
			}
		}
	}()
}
func purgeStaleQuickDirs(keep string) {
	entries, _ := os.ReadDir(os.TempDir())
	for _, e := range entries {
		if !e.IsDir() || !strings.HasPrefix(e.Name(), quickPrefix) {
			continue
		}
		dir := filepath.Join(os.TempDir(), e.Name())
		if dir == keep {
			continue
		}
		if info, err := e.Info(); err == nil && time.Since(info.ModTime()) > 72*time.Hour {
			os.RemoveAll(dir)
		}
	}
}

// Close 在进程退出时清理快速编辑临时目录。
func (s *Server) Close() {
	s.quickMu.Lock()
	defer s.quickMu.Unlock()
	if s.quick != nil {
		os.RemoveAll(s.quick.Dir)
		s.quick = nil
	}
}
func (s *Server) quickEdit(w http.ResponseWriter, r *http.Request, p *spec.Project, a []string) {
	if !s.localOnly(w, r) {
		return
	}
	s.quickMu.Lock()
	defer s.quickMu.Unlock()
	q := s.quick
	if len(a) == 0 {
		switch r.Method {
		case "GET":
			if q == nil {
				OK(w, map[string]any{"active": false})
				return
			}
			OK(w, q.view())
		case "POST":
			s.quickStart(w, r, p)
		default:
			Fail(w, 405, "METHOD_NOT_ALLOWED", fmt.Errorf("请求方法不支持"))
		}
		return
	}
	if len(a) != 1 {
		Fail(w, 404, "NOT_FOUND", fmt.Errorf("快速编辑接口不存在"))
		return
	}
	want := map[string]string{"reopen": "POST", "check": "POST", "commit": "POST", "report": "GET", "cancel": "POST"}
	method, known := want[a[0]]
	if !known || r.Method != method {
		Fail(w, 404, "NOT_FOUND", fmt.Errorf("快速编辑接口不存在或请求方法不正确"))
		return
	}
	if q == nil {
		if a[0] == "cancel" {
			OK(w, map[string]any{"active": false})
			return
		}
		Fail(w, 404, "QUICK_EDIT_NONE", fmt.Errorf("当前没有进行中的快速编辑"))
		return
	}
	switch a[0] {
	case "cancel":
		removeQuickDir(q.Dir)
		s.quick = nil
		OK(w, map[string]any{"cancelled": true})
	case "reopen":
		if _, e := os.Stat(q.Path); e != nil {
			Fail(w, 404, "QUICK_EDIT_FILE_MISSING", fmt.Errorf("临时 Excel 文件已不存在，请取消后重新开始"))
			return
		}
		if e := launcher.OpenFile(q.Path); e != nil {
			q.OpenError = e.Error()
			Fail(w, 500, "OPEN_FAILED", fmt.Errorf("无法自动打开 Excel：%w；请手动打开 %s", e, q.Path))
			return
		}
		q.Opened, q.OpenError = true, ""
		OK(w, q.view())
	default:
		s.quickImport(w, p, q, a[0])
	}
}
func (s *Server) quickStart(w http.ResponseWriter, r *http.Request, p *spec.Project) {
	if s.quick != nil {
		FailDetails(w, 409, "QUICK_EDIT_ACTIVE", fmt.Errorf("已有进行中的快速编辑，请先导入更新或放弃"), s.quick.view())
		return
	}
	var req struct {
		Datasets []string `json:"datasets"`
	}
	if r.ContentLength != 0 {
		if e := decode(r, &req); e != nil && !errors.Is(e, io.EOF) {
			Fail(w, 400, "INVALID_REQUEST", e)
			return
		}
	}
	chosen := []spec.Dataset{}
	if len(req.Datasets) == 0 {
		chosen = p.Datasets
	} else {
		want := map[string]bool{}
		for _, id := range req.Datasets {
			if _, e := p.Dataset(id); e != nil {
				Fail(w, 422, "VALIDATION_FAILED", e)
				return
			}
			want[id] = true
		}
		for _, d := range p.Datasets {
			if want[d.ID] {
				chosen = append(chosen, d)
			}
		}
	}
	if len(chosen) == 0 {
		Fail(w, 422, "VALIDATION_FAILED", fmt.Errorf("没有可编辑的数据集"))
		return
	}
	id := random()[:16]
	used := map[string]bool{}
	items := []excel.Item{}
	q := &quickSession{ID: id}
	for _, d := range chosen {
		rows, e := s.Store.AllRows(d.ID)
		if e != nil {
			Fail(w, 500, "STORE_ERROR", e)
			return
		}
		sheet := excel.SheetName(d.Title, d.ID, used)
		items = append(items, excel.Item{Dataset: d, Sheet: sheet, Rows: rows})
		q.Datasets = append(q.Datasets, quickDataset{ID: d.ID, Title: d.Title, Rows: len(rows), Sheet: sheet, hash: excel.SchemaHash(d)})
	}
	f, e := excel.MultiTemplate(p.Board.ID, id, items)
	if e != nil {
		Fail(w, 500, "EXCEL_FAILED", e)
		return
	}
	defer f.Close()
	dir, e := os.MkdirTemp("", quickPrefix)
	if e != nil {
		Fail(w, 500, "TEMP_FAILED", fmt.Errorf("无法创建临时目录：%w", e))
		return
	}
	q.Dir = dir
	q.Path = filepath.Join(dir, safeFileName(p.Board.Title)+"_快速编辑_"+time.Now().Format("20060102_150405")+".xlsx")
	if e = f.SaveAs(q.Path); e != nil {
		os.RemoveAll(dir)
		Fail(w, 500, "EXCEL_FAILED", fmt.Errorf("无法生成 Excel：%w", e))
		return
	}
	q.StartedAt = time.Now()
	if e = launcher.OpenFile(q.Path); e != nil {
		q.OpenError = e.Error()
	} else {
		q.Opened = true
	}
	s.quick = q
	go purgeStaleQuickDirs(dir)
	if s.Log != nil {
		s.Log.Printf("操作=快速编辑开始 数据集=%d", len(q.Datasets))
	}
	OK(w, q.view())
}

type rower interface {
	Query(string, ...any) (*sql.Rows, error)
}

func diffRows(db rower, d spec.Dataset, rows []map[string]any) (store.Summary, error) {
	var sum store.Summary
	rs, e := db.Query("SELECT * FROM " + spec.Quote("ds_"+d.ID) + " ORDER BY _rid")
	if e != nil {
		return sum, e
	}
	existing, e := store.ReadRows(rs)
	rs.Close()
	if e != nil {
		return sum, e
	}
	byRid := map[int64]map[string]any{}
	for _, row := range existing {
		if rid, ok := row["_rid"].(int64); ok {
			byRid[rid] = row
		}
	}
	matched := map[int64]bool{}
	for _, row := range rows {
		rid, ok := row["_rid"].(int64)
		old, found := byRid[rid]
		if !ok || !found || matched[rid] {
			sum.Insert++
			continue
		}
		matched[rid] = true
		same := true
		for _, c := range d.Columns {
			if fmt.Sprint(old[c.Key]) != fmt.Sprint(row[c.Key]) {
				same = false
				break
			}
		}
		if same {
			sum.Unchanged++
		} else {
			sum.Update++
		}
	}
	sum.Delete = len(existing) - len(matched)
	return sum, nil
}
func (s *Server) quickItems(p *spec.Project, q *quickSession) ([]excel.Item, error) {
	items := []excel.Item{}
	for _, qd := range q.Datasets {
		d, e := p.Dataset(qd.ID)
		if e != nil {
			return nil, fmt.Errorf("数据集 %s 已被删除，请放弃本次快速编辑后重新开始", qd.ID)
		}
		if excel.SchemaHash(d) != qd.hash {
			return nil, fmt.Errorf("数据集 %s 的列定义在编辑期间已变更，请放弃本次快速编辑后重新开始", qd.Title)
		}
		items = append(items, excel.Item{Dataset: d, Sheet: qd.Sheet})
	}
	return items, nil
}
func (s *Server) quickImport(w http.ResponseWriter, p *spec.Project, q *quickSession, action string) {
	items, e := s.quickItems(p, q)
	if e != nil {
		Fail(w, 409, "QUICK_EDIT_STALE", e)
		return
	}
	st, e := os.Stat(q.Path)
	if e != nil {
		Fail(w, 404, "QUICK_EDIT_FILE_MISSING", fmt.Errorf("临时 Excel 文件已不存在，请放弃后重新开始"))
		return
	}
	if st.Size() > excel.MaxFileBytes {
		Fail(w, 422, "IMPORT_INVALID", fmt.Errorf("文件超过 50MB，请减少数据量"))
		return
	}
	b, e := filebridge.ReadFile(q.Path)
	if e != nil {
		Fail(w, 409, "QUICK_EDIT_FILE_UNREADABLE", fmt.Errorf("无法读取 Excel 文件，请先在 Excel 中保存并关闭后重试：%w", e))
		return
	}
	res, e := excel.ParseMulti(b, p.Board.ID, items)
	if e != nil {
		Fail(w, 422, "IMPORT_INVALID", e)
		return
	}
	issues := res.Issues
	if action == "report" {
		f, e := excel.ReportMulti(b, issues)
		if e != nil {
			Fail(w, 500, "EXCEL_FAILED", e)
			return
		}
		xlsx(w, f, "快速编辑错误标注.xlsx")
		return
	}
	shown := issues
	if len(shown) > maxIssues {
		shown = shown[:maxIssues]
	}
	if shown == nil {
		shown = []excel.CellIssue{}
	}
	if len(issues) > 0 {
		details := map[string]any{"errors": shown, "errorCount": len(issues)}
		if action == "commit" {
			FailDetails(w, 422, "IMPORT_INVALID", fmt.Errorf("发现 %d 处问题，请修正后重新保存，或下载错误标注版", len(issues)), details)
			return
		}
		OK(w, map[string]any{"valid": false, "perDataset": map[string]store.Summary{}, "errors": shown, "errorCount": len(issues), "warnings": res.Warnings})
		return
	}
	warnings := append([]string{}, res.Warnings...)
	if q.lockFile() {
		warnings = append(warnings, "Excel 仍打开着该文件，请确认已保存最新修改")
	}
	if !st.ModTime().After(q.StartedAt) {
		warnings = append(warnings, "文件自导出后尚未保存过，导入后数据不会有变化")
	}
	per := map[string]store.Summary{}
	if action == "check" {
		for _, sh := range res.Sheets {
			sum, e := diffRows(s.Store.DB, sh.Dataset, sh.Rows)
			if e != nil {
				Fail(w, 500, "STORE_ERROR", e)
				return
			}
			per[sh.Dataset.ID] = sum
		}
		OK(w, map[string]any{"valid": true, "perDataset": per, "errors": []any{}, "errorCount": 0, "warnings": warnings})
		return
	}
	e = s.Store.Write("excel", "quick-edit-commit", "board", true, func(tx *sql.Tx) error {
		for _, sh := range res.Sheets {
			sum, e := diffRows(tx, sh.Dataset, sh.Rows)
			if e != nil {
				return e
			}
			if _, e = store.WriteRows(tx, sh.Dataset, store.WriteRequest{Mode: "replace", Rows: sh.Rows}, "excel"); e != nil {
				return fmt.Errorf("数据集 %s 写入失败：%w", sh.Dataset.Title, e)
			}
			per[sh.Dataset.ID] = sum
		}
		return nil
	})
	if e != nil {
		Fail(w, 422, "COMMIT_FAILED", e)
		return
	}
	total := store.Summary{}
	for _, sum := range per {
		total.Insert += sum.Insert
		total.Update += sum.Update
		total.Delete += sum.Delete
		total.Unchanged += sum.Unchanged
	}
	removeQuickDir(q.Dir)
	s.quick = nil
	if s.Log != nil {
		s.Log.Printf("操作=快速编辑导入 新增=%d 更新=%d 删除=%d", total.Insert, total.Update, total.Delete)
	}
	OK(w, map[string]any{"summary": per, "perDataset": per, "total": total, "warnings": warnings})
}
