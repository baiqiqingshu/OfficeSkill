package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	_ "modernc.org/sqlite"
	"os"
	"path/filepath"
	"projectboard/internal/filebridge"
	"projectboard/internal/schema"
	"projectboard/internal/spec"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

type Store struct {
	DB       *sql.DB
	Dir      string
	Mu       sync.Mutex
	revision atomic.Int64
	// Mu 保护整个看板的连续编辑批次；从首笔提交起计时，不随每笔编辑延长。
	cellSnapshotID int64
	cellSnapshotAt time.Time
}

const metadata = `CREATE TABLE IF NOT EXISTS _meta_board(key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS _meta_dataset(id TEXT PRIMARY KEY,title TEXT NOT NULL,description TEXT,primary_key TEXT,options TEXT,sort INTEGER,created_at TEXT,updated_at TEXT);
CREATE TABLE IF NOT EXISTS _meta_column(dataset_id TEXT,key TEXT,title TEXT NOT NULL,type TEXT NOT NULL,rules TEXT,display TEXT,indexed INTEGER DEFAULT 0,sort INTEGER,PRIMARY KEY(dataset_id,key));
CREATE TABLE IF NOT EXISTS _meta_page(id TEXT PRIMARY KEY,title TEXT,sort INTEGER,layout TEXT,play TEXT);
CREATE TABLE IF NOT EXISTS _meta_widget(id TEXT PRIMARY KEY,page_id TEXT,type TEXT,title TEXT,grid TEXT,query TEXT,props TEXT,style TEXT,sort INTEGER);
CREATE TABLE IF NOT EXISTS _meta_component(name TEXT PRIMARY KEY,source TEXT,css TEXT,updated_at TEXT);
CREATE TABLE IF NOT EXISTS _audit_log(id INTEGER PRIMARY KEY,ts TEXT,actor TEXT,channel TEXT,action TEXT,target TEXT,summary TEXT,detail TEXT,snapshot_id INTEGER);
CREATE TABLE IF NOT EXISTS _snapshot(id INTEGER PRIMARY KEY,ts TEXT,reason TEXT,file TEXT,size INTEGER);`

func JSON(v any) string { b, _ := json.Marshal(v); return string(b) }
func Open(dir string) (*Store, error) {
	for _, sub := range []string{"", "backups", "exports", "logs"} {
		if e := os.MkdirAll(filepath.Join(dir, sub), 0755); e != nil {
			return nil, e
		}
	}
	db, e := sql.Open("sqlite", filepath.Join(dir, "board.db"))
	if e != nil {
		return nil, e
	}
	db.SetMaxOpenConns(1)
	if _, e = db.Exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;` + metadata); e != nil {
		db.Close()
		return nil, e
	}
	s := &Store{DB: db, Dir: dir}
	// 重启后也让仍打开的页面感知变化；微秒时间戳可由 JS 整数精确表示。
	s.revision.Store(time.Now().UnixMicro())
	return s, nil
}
func (s *Store) Revision() int64 { return s.revision.Load() }
func (s *Store) Close() error    { return s.DB.Close() }
func (s *Store) Project() (*spec.Project, error) {
	return readProject(s.DB)
}

func readProject(db interface{ QueryRow(string, ...any) *sql.Row }) (*spec.Project, error) {
	var raw string
	e := db.QueryRow(`SELECT value FROM _meta_board WHERE key='project'`).Scan(&raw)
	if e != nil {
		return nil, e
	}
	var p spec.Project
	e = json.Unmarshal([]byte(raw), &p)
	return &p, e
}

// EnsureEnumOption 与单元格更新共用事务，不能用请求开始时的项目副本覆盖最新配置。
func EnsureEnumOption(tx *sql.Tx, dataset, key, option string) (any, error) {
	option = strings.TrimSpace(option)
	if option == "" {
		return nil, fmt.Errorf("新增枚举选项不能为空")
	}
	p, err := readProject(tx)
	if err != nil {
		return nil, err
	}
	d, err := p.Dataset(dataset)
	if err != nil {
		return nil, err
	}
	for i := range d.Columns {
		col := &d.Columns[i]
		if col.Key != key {
			continue
		}
		if col.Type != "enum" {
			return nil, fmt.Errorf("仅枚举字段支持新增选项")
		}
		// 复用枚举匹配规则，包括全半角转换及忽略大小写时的原选项拼写。
		if value, err := schema.Value(*col, option); err == nil {
			return value, nil
		}
		col.Rules.Enum = append(col.Rules.Enum, option)
		value, err := schema.Value(*col, option)
		if err != nil {
			return nil, fmt.Errorf("%s：%w", col.Title, err)
		}
		return value, SaveProject(tx, p)
	}
	return nil, fmt.Errorf("数据集中不存在字段 %s", key)
}

// Settings 与 project 由 SaveProject 在同一事务更新，无需缓存或解析页面和数据集。
func (s *Store) Settings() (map[string]any, error) {
	var raw []byte
	if e := s.DB.QueryRow(`SELECT value FROM _meta_board WHERE key='settings'`).Scan(&raw); e != nil {
		return nil, e
	}
	var settings map[string]any
	e := json.Unmarshal(raw, &settings)
	return settings, e
}

func SaveProject(tx *sql.Tx, p *spec.Project) error {
	_, e := tx.Exec(`INSERT OR REPLACE INTO _meta_board(key,value) VALUES('project',?)`, JSON(p))
	if e != nil {
		return e
	}
	for k, v := range map[string]any{"boardId": p.Board.ID, "title": p.Board.Title, "appliedSpecVersion": p.Board.SpecVersion, "settings": p.Board.Settings} {
		if _, e = tx.Exec(`INSERT OR REPLACE INTO _meta_board VALUES(?,?)`, k, JSON(v)); e != nil {
			return e
		}
	}
	for _, table := range []string{"_meta_dataset", "_meta_column", "_meta_page", "_meta_widget"} {
		if _, e = tx.Exec("DELETE FROM " + table); e != nil {
			return e
		}
	}
	for i, d := range p.Datasets {
		if _, e = tx.Exec(`INSERT INTO _meta_dataset VALUES(?,?,?,?,?,?,?,?)`, d.ID, d.Title, d.Description, JSON(d.PrimaryKey), JSON(d.Excel), i, time.Now().Format(time.RFC3339), time.Now().Format(time.RFC3339)); e != nil {
			return e
		}
		for j, c := range d.Columns {
			if _, e = tx.Exec(`INSERT INTO _meta_column VALUES(?,?,?,?,?,?,?,?)`, d.ID, c.Key, c.Title, c.Type, JSON(c.Rules), JSON(c.Display), c.Indexed, j); e != nil {
				return e
			}
		}
	}
	for i, pg := range p.Pages {
		if _, e = tx.Exec(`INSERT INTO _meta_page VALUES(?,?,?,?,?)`, pg.ID, pg.Title, i, JSON(map[string]any{"layout": pg.Layout, "filters": pg.Filters}), JSON(pg.Play)); e != nil {
			return e
		}
		for j, w := range pg.Widgets {
			q := string(w.Query)
			if len(w.Queries) > 0 {
				q = JSON(map[string]any{"queries": w.Queries})
			}
			if _, e = tx.Exec(`INSERT INTO _meta_widget VALUES(?,?,?,?,?,?,?,?,?)`, w.ID, pg.ID, w.Type, w.Title, JSON(w.Grid), q, JSON(w.Props), JSON(w.Style), j); e != nil {
				return e
			}
		}
	}
	return nil
}
func SQLType(t string) string {
	switch t {
	case "int", "bool":
		return "INTEGER"
	case "number":
		return "REAL"
	}
	return "TEXT"
}
func CreateDataset(tx *sql.Tx, d spec.Dataset) error {
	cols := []string{`_rid INTEGER PRIMARY KEY`, `_updated_at TEXT NOT NULL`, `_updated_by TEXT NOT NULL`}
	for _, c := range d.Columns {
		cols = append(cols, spec.Quote(c.Key)+" "+SQLType(c.Type))
	}
	if _, e := tx.Exec("CREATE TABLE " + spec.Quote("ds_"+d.ID) + " (" + strings.Join(cols, ",") + ")"); e != nil {
		return e
	}
	return Indexes(tx, d)
}
func Indexes(tx *sql.Tx, d spec.Dataset) error {
	for _, c := range d.Columns {
		if c.Indexed || c.Type == "date" || c.Type == "datetime" || c.Rules.Unique {
			unique := ""
			if c.Rules.Unique {
				unique = "UNIQUE "
			}
			if _, e := tx.Exec("CREATE " + unique + "INDEX IF NOT EXISTS " + `"idx_` + d.ID + "_" + c.Key + `" ON ` + spec.Quote("ds_"+d.ID) + "(" + spec.Quote(c.Key) + ")"); e != nil {
				return e
			}
		}
	}
	if len(d.PrimaryKey) > 0 {
		keys := []string{}
		for _, k := range d.PrimaryKey {
			keys = append(keys, spec.Quote(k))
		}
		_, e := tx.Exec(`CREATE UNIQUE INDEX IF NOT EXISTS "pk_` + d.ID + `" ON ` + spec.Quote("ds_"+d.ID) + "(" + strings.Join(keys, ",") + ")")
		return e
	}
	return nil
}
func (s *Store) Init(p *spec.Project, seeds map[string][]map[string]any) error {
	old, e := s.Project()
	if e == nil {
		if old.Board.ID != p.Board.ID {
			return fmt.Errorf("数据目录属于另一个看板，请使用 --data-dir 指定新目录")
		}
		return nil
	}
	return s.Write("system", "initialize", "board", false, func(tx *sql.Tx) error {
		for _, d := range p.Datasets {
			if e := CreateDataset(tx, d); e != nil {
				return e
			}
			rows, issues := schema.Rows(d, seeds[d.ID])
			if len(issues) > 0 {
				return fmt.Errorf("种子数据校验失败：%s", JSON(issues))
			}
			if _, e := WriteRows(tx, d, WriteRequest{Mode: "insert", Rows: rows}, "system"); e != nil {
				return e
			}
		}
		files, _ := filepath.Glob(filepath.Join(p.Dir, "components", "*.js"))
		for _, file := range files {
			b, e := filebridge.ReadFile(file)
			if e != nil {
				return e
			}
			name := strings.TrimSuffix(filepath.Base(file), ".js")
			if _, e = tx.Exec(`INSERT OR REPLACE INTO _meta_component(name,source,css,updated_at) VALUES(?,?,?,?)`, name, string(b), "", time.Now().Format(time.RFC3339)); e != nil {
				return e
			}
		}
		return SaveProject(tx, p)
	})
}

// Snapshot 由已持有 Mu 的恢复流程调用。
func (s *Store) Snapshot(reason string) (int64, error) {
	id, e := s.createSnapshot(reason)
	if e == nil {
		s.cellSnapshotID = 0
		s.pruneSnapshots()
	}
	return id, e
}

const snapshotName = "20060102_150405.000000000.db"

func (s *Store) createSnapshot(reason string) (int64, error) {
	name := time.Now().Format(snapshotName)
	file := filepath.Join(s.Dir, "backups", name)
	if _, e := s.DB.Exec(`VACUUM INTO ?`, file); e != nil {
		return 0, e
	}
	info, e := os.Stat(file)
	if e != nil {
		return 0, e
	}
	res, e := s.DB.Exec(`INSERT INTO _snapshot(ts,reason,file,size) VALUES(?,?,?,?)`, time.Now().Format(time.RFC3339), reason, name, info.Size())
	if e != nil {
		os.Remove(file)
		return 0, e
	}
	return res.LastInsertId()
}

func (s *Store) pruneSnapshots() {
	count := 20
	max := int64(2 << 30)
	if settings, e := s.Settings(); e == nil {
		if n, ok := settings["snapshotRetention"].(float64); ok && n >= 1 {
			count = int(n)
		}
		if n, ok := settings["snapshotMaxBytes"].(float64); ok && n > 0 {
			max = int64(n)
		}
	}
	entries, _ := os.ReadDir(filepath.Join(s.Dir, "backups"))
	sort.Slice(entries, func(i, j int) bool { return entries[i].Name() > entries[j].Name() })
	var total int64
	kept := 0
	for _, f := range entries {
		if _, e := time.Parse(snapshotName, f.Name()); e != nil || !f.Type().IsRegular() {
			continue
		}
		inf, e := f.Info()
		if e != nil {
			continue
		}
		total += inf.Size()
		// 即使单库超过容量限制，也保留最新的恢复点。
		if kept > 0 && (kept >= count || total > max) {
			if os.Remove(filepath.Join(s.Dir, "backups", f.Name())) == nil {
				s.DB.Exec(`DELETE FROM _snapshot WHERE file=?`, f.Name())
			}
			continue
		}
		kept++
	}
}

func (s *Store) Write(channel, action, target string, snapshot bool, fn func(*sql.Tx) error) error {
	_, e := s.WriteWithRevision(channel, action, target, snapshot, fn)
	return e
}

func (s *Store) WriteWithRevision(channel, action, target string, snapshot bool, fn func(*sql.Tx) error) (int64, error) {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	cell := snapshot && action == "cell-update"
	var sid, created int64
	var e error
	if cell && s.cellSnapshotID != 0 && time.Since(s.cellSnapshotAt) < time.Minute {
		sid = s.cellSnapshotID
	} else if snapshot {
		created, e = s.createSnapshot(action)
		if e != nil {
			return 0, e
		}
		sid = created
	}
	tx, e := s.DB.BeginTx(context.Background(), nil)
	if e != nil {
		s.dropSnapshot(created)
		return 0, e
	}
	defer tx.Rollback()
	if e = fn(tx); e != nil {
		tx.Rollback()
		s.dropSnapshot(created)
		return 0, e
	}
	if _, e = tx.Exec(`INSERT INTO _audit_log(ts,actor,channel,action,target,summary,snapshot_id) VALUES(?,?,?,?,?,?,?)`, time.Now().Format(time.RFC3339), channel, channel, action, target, "操作完成（不记录数据行）", sid); e != nil {
		tx.Rollback()
		s.dropSnapshot(created)
		return 0, e
	}
	if e = tx.Commit(); e != nil {
		s.dropSnapshot(created)
		return 0, e
	}
	revision := s.revision.Add(1)
	if !cell {
		s.cellSnapshotID = 0
	} else if created != 0 {
		s.cellSnapshotID = created
		s.cellSnapshotAt = time.Now()
	}
	// 提交后再按保留策略清理，避免冲突或回滚挤掉旧备份。
	if created != 0 {
		s.pruneSnapshots()
	}
	return revision, nil
}

// dropSnapshot 删除写入失败时预先生成的快照，避免失败的重试把真实备份挤出保留名额。
func (s *Store) dropSnapshot(id int64) {
	if id == 0 {
		return
	}
	var name string
	if s.DB.QueryRow(`SELECT file FROM _snapshot WHERE id=?`, id).Scan(&name) == nil {
		os.Remove(filepath.Join(s.Dir, "backups", filepath.Base(name)))
	}
	s.DB.Exec(`DELETE FROM _snapshot WHERE id=?`, id)
}

type WriteRequest struct {
	Mode         string           `json:"mode"`
	MatchBy      []string         `json:"matchBy,omitempty"`
	Rows         []map[string]any `json:"rows"`
	DryRun       bool             `json:"dryRun"`
	ConfirmToken string           `json:"confirmToken,omitempty"`
}
type Summary struct {
	Insert    int `json:"insert"`
	Update    int `json:"update"`
	Delete    int `json:"delete"`
	Unchanged int `json:"unchanged"`
}

func WriteRows(tx *sql.Tx, d spec.Dataset, r WriteRequest, actor string) (Summary, error) {
	var sum Summary
	maxRows := 50000
	if actor == "excel" {
		maxRows = 100000
	}
	if actor == "system" {
		maxRows = 1000000
	}
	if len(r.Rows) > maxRows {
		return sum, fmt.Errorf("单次最多 %d 行，请分批提交", maxRows)
	}
	switch r.Mode {
	case "insert", "upsert", "replace", "delete":
	default:
		return sum, fmt.Errorf("mode 请选择 insert/upsert/replace/delete")
	}
	keys := r.MatchBy
	if len(keys) == 0 {
		keys = d.PrimaryKey
	}
	if (r.Mode == "upsert" || r.Mode == "delete") && len(keys) == 0 {
		if len(r.Rows) > 0 && r.Rows[0]["_rid"] != nil {
			keys = []string{"_rid"}
		} else {
			return sum, fmt.Errorf("没有业务主键，请提供 matchBy")
		}
	}
	for _, k := range keys {
		if k != "_rid" {
			if _, ok := d.Column(k); !ok {
				return sum, fmt.Errorf("匹配列 %s 不存在", k)
			}
		}
	}
	table := spec.Quote("ds_" + d.ID)
	if r.Mode == "replace" {
		res, e := tx.Exec("DELETE FROM " + table)
		if e != nil {
			return sum, e
		}
		n, _ := res.RowsAffected()
		sum.Delete = int(n)
	}
	for _, row := range r.Rows {
		where := []string{}
		args := []any{}
		for _, k := range keys {
			if row[k] == nil {
				return sum, fmt.Errorf("匹配字段 %s 不能为空", k)
			}
			q := `"_rid"`
			if k != "_rid" {
				q = spec.Quote(k)
			}
			where = append(where, q+" IS ?")
			args = append(args, row[k])
		}
		var rid int64
		found := false
		if len(where) > 0 {
			e := tx.QueryRow("SELECT _rid FROM "+table+" WHERE "+strings.Join(where, " AND ")+" LIMIT 1", args...).Scan(&rid)
			if e != nil && e != sql.ErrNoRows {
				return sum, e
			}
			found = e == nil
		}
		if r.Mode == "delete" {
			if found {
				if _, e := tx.Exec("DELETE FROM "+table+" WHERE _rid=?", rid); e != nil {
					return sum, e
				}
				sum.Delete++
			}
			continue
		}
		cols := []string{}
		values := []any{}
		marks := []string{}
		sets := []string{}
		for _, c := range d.Columns {
			cols = append(cols, spec.Quote(c.Key))
			values = append(values, row[c.Key])
			marks = append(marks, "?")
			sets = append(sets, spec.Quote(c.Key)+"=?")
		}
		if found && r.Mode == "upsert" {
			previous := make([]any, len(cols))
			pointers := make([]any, len(cols))
			for i := range previous {
				pointers[i] = &previous[i]
			}
			if e := tx.QueryRow("SELECT "+strings.Join(cols, ",")+" FROM "+table+" WHERE _rid=?", rid).Scan(pointers...); e != nil {
				return sum, e
			}
			same := true
			for i, v := range previous {
				if fmt.Sprint(v) != fmt.Sprint(values[i]) {
					same = false
					break
				}
			}
			if same {
				sum.Unchanged++
				continue
			}
		}
		values = append(values, time.Now().Format("2006-01-02 15:04:05"), actor)
		if found && r.Mode == "upsert" {
			sets = append(sets, "_updated_at=?", "_updated_by=?")
			values = append(values, rid)
			res, e := tx.Exec("UPDATE "+table+" SET "+strings.Join(sets, ",")+" WHERE _rid=?", values...)
			if e != nil {
				return sum, e
			}
			n, _ := res.RowsAffected()
			sum.Update += int(n)
		} else {
			cols = append(cols, "_updated_at", "_updated_by")
			marks = append(marks, "?", "?")
			if _, e := tx.Exec("INSERT INTO "+table+"("+strings.Join(cols, ",")+") VALUES("+strings.Join(marks, ",")+")", values...); e != nil {
				return sum, fmt.Errorf("写入失败，请检查唯一键和数据类型：%w", e)
			}
			sum.Insert++
		}
	}
	_, e := tx.Exec(`INSERT INTO _audit_log(ts,actor,channel,action,target,summary) VALUES(?,?,?,?,?,?)`, time.Now().Format(time.RFC3339), actor, actor, "rows-"+r.Mode, d.ID, JSON(sum))
	return sum, e
}
func (s *Store) AllRows(id string) ([]map[string]any, error) {
	if !spec.Ident.MatchString(id) {
		return nil, fmt.Errorf("数据集 id 非法")
	}
	rows, e := s.DB.Query("SELECT * FROM " + spec.Quote("ds_"+id) + " ORDER BY _rid")
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	return ReadRows(rows)
}
func ReadRows(rows *sql.Rows) ([]map[string]any, error) {
	cols, e := rows.Columns()
	if e != nil {
		return nil, e
	}
	out := []map[string]any{}
	for rows.Next() {
		vals := make([]any, len(cols))
		ptr := make([]any, len(cols))
		for i := range vals {
			ptr[i] = &vals[i]
		}
		if e = rows.Scan(ptr...); e != nil {
			return nil, e
		}
		r := map[string]any{}
		for i, k := range cols {
			r[k] = vals[i]
		}
		out = append(out, r)
	}
	return out, rows.Err()
}
func (s *Store) Export(dir string) error {
	p, e := s.Project()
	if e != nil {
		return e
	}
	if e = spec.WriteJSON(filepath.Join(dir, "board.json"), p.Board); e != nil {
		return e
	}
	for _, d := range p.Datasets {
		if e = spec.WriteJSON(filepath.Join(dir, "datasets", d.ID+".json"), d); e != nil {
			return e
		}
		rows, e := s.AllRows(d.ID)
		if e != nil {
			return e
		}
		for _, r := range rows {
			delete(r, "_updated_at")
			delete(r, "_updated_by")
			delete(r, "_rid")
		}
		if e = spec.WriteJSON(filepath.Join(dir, "seed", d.ID+".json"), rows); e != nil {
			return e
		}
	}
	for _, pg := range p.Pages {
		if e = spec.WriteJSON(filepath.Join(dir, "pages", pg.ID+".json"), pg); e != nil {
			return e
		}
	}
	return nil
}
