package payload

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"hash/crc32"
	"io"
	"os"
	"path/filepath"
	"projectboard/internal/filebridge"
	"projectboard/internal/peres"
	"projectboard/internal/spec"
	"strings"
	"time"
)

const Magic = "FBPAYLD1"

type File struct {
	Path   string `json:"path"`
	SHA256 string `json:"sha256"`
}
type Manifest struct {
	BoardID     string `json:"boardId"`
	Title       string `json:"title"`
	SpecVersion int    `json:"specVersion"`
	FBVersion   string `json:"fbVersion"`
	ProcessName string `json:"processName,omitempty"`
	CustomIcon  bool   `json:"customIcon,omitempty"`
	CreatedAt   string `json:"createdAt"`
	Files       []File `json:"files"`
}

type PackOptions struct {
	IconPath string
}
type Payload struct {
	Manifest Manifest
	Files    map[string][]byte
	Offset   int64
}

func Hash(b []byte) string { s := sha256.Sum256(b); return hex.EncodeToString(s[:]) }

// Read 读取打包产物中的看板载荷。先直读整文件解析；失败时经 Python 桥
// 重新读取再解析（透明加密环境下 exe 自身可能被加密）。
func Read(path string) (*Payload, error) {
	b, e := os.ReadFile(path)
	if e != nil {
		if fb, fe := filebridge.ReadFile(path); fe == nil {
			if p, pe := parse(fb); pe == nil {
				return p, nil
			}
		}
		return nil, e
	}
	p, pe := parse(b)
	if pe == nil {
		return p, nil
	}
	if fb, fe := filebridge.ReadFile(path); fe == nil {
		if p2, pe2 := parse(fb); pe2 == nil {
			return p2, nil
		}
	}
	return nil, pe
}

func parse(b []byte) (*Payload, error) {
	if len(b) < 32 {
		return nil, fmt.Errorf("无看板载荷")
	}
	tail := b[len(b)-32:]
	if string(tail[:8]) != Magic {
		return nil, fmt.Errorf("无看板载荷")
	}
	off, n := binary.LittleEndian.Uint64(tail[8:16]), binary.LittleEndian.Uint64(tail[16:24])
	if off > uint64(len(b)-32) || n != uint64(len(b)-32)-off || n > 512<<20 {
		return nil, fmt.Errorf("载荷长度损坏，请重新打包")
	}
	start := int(off)
	body := b[start : start+int(n)]
	if crc32.ChecksumIEEE(body) != binary.LittleEndian.Uint32(tail[24:28]) {
		return nil, fmt.Errorf("载荷 CRC 校验失败，请重新获取文件")
	}
	zr, e := zip.NewReader(bytes.NewReader(body), int64(n))
	if e != nil {
		return nil, e
	}
	p := &Payload{Files: map[string][]byte{}, Offset: int64(off)}
	var size, read uint64
	for _, file := range zr.File {
		clean := filepath.ToSlash(filepath.Clean(file.Name))
		if clean != file.Name || clean == "." || clean == ".." || strings.HasPrefix(clean, "../") || strings.HasPrefix(clean, "/") || filepath.IsAbs(clean) || strings.ContainsAny(clean, ":\\\x00") || strings.HasSuffix(clean, ".") || strings.HasSuffix(clean, " ") {
			return nil, fmt.Errorf("载荷包含不安全路径")
		}
		size += file.UncompressedSize64
		if size > 1<<30 || len(zr.File) > 20000 {
			return nil, fmt.Errorf("载荷解压大小或文件数超过限制")
		}
		rc, e := file.Open()
		if e != nil {
			return nil, e
		}
		data, e := io.ReadAll(io.LimitReader(rc, int64(1<<30)-int64(read)+1))
		rc.Close()
		if e != nil {
			return nil, e
		}
		read += uint64(len(data))
		if read > 1<<30 {
			return nil, fmt.Errorf("载荷解压大小超过限制")
		}
		if _, exists := p.Files[file.Name]; exists {
			return nil, fmt.Errorf("载荷包含重复文件 %s", file.Name)
		}
		p.Files[file.Name] = data
	}
	if e = json.Unmarshal(p.Files["manifest.json"], &p.Manifest); e != nil {
		return nil, e
	}
	if len(p.Manifest.Files)+1 != len(p.Files) {
		return nil, fmt.Errorf("载荷清单与文件数量不符")
	}
	listed := map[string]bool{}
	for _, f := range p.Manifest.Files {
		if listed[f.Path] {
			return nil, fmt.Errorf("载荷清单存在重复文件")
		}
		listed[f.Path] = true
		b, ok := p.Files[f.Path]
		if !ok || Hash(b) != f.SHA256 {
			return nil, fmt.Errorf("文件 %s SHA256 校验失败", f.Path)
		}
	}
	return p, nil
}
func (p *Payload) Extract(dir string) error {
	root, e := filepath.Abs(dir)
	if e != nil {
		return e
	}
	for name, b := range p.Files {
		if name == "manifest.json" {
			continue
		}
		f := filepath.Join(root, filepath.FromSlash(name))
		if !strings.HasPrefix(f, root+string(os.PathSeparator)) {
			return fmt.Errorf("载荷包含不安全路径：%s", name)
		}
		if e := os.MkdirAll(filepath.Dir(f), 0755); e != nil {
			return e
		}
		if e := os.WriteFile(f, b, 0644); e != nil {
			return e
		}
	}
	return nil
}
func Pack(exe, dir, out, version string, opts PackOptions) (*Manifest, error) {
	p, e := spec.Load(dir)
	if e != nil {
		return nil, e
	}
	m := Manifest{BoardID: p.Board.ID, Title: p.Board.Title, SpecVersion: p.Board.SpecVersion, FBVersion: version, ProcessName: filepath.Base(out), CustomIcon: opts.IconPath != "", CreatedAt: time.Now().Format(time.RFC3339), Files: []File{}}
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	e = filepath.WalkDir(dir, func(path string, d os.DirEntry, e error) error {
		if e != nil {
			return e
		}
		if d.IsDir() {
			return nil
		}
		if d.Type()&os.ModeSymlink != 0 {
			return fmt.Errorf("工程不能含符号链接：%s", path)
		}
		rel, _ := filepath.Rel(dir, path)
		rel = filepath.ToSlash(rel)
		if rel == "manifest.json" {
			return nil
		}
		b, e := filebridge.ReadFile(path)
		if e != nil {
			return e
		}
		m.Files = append(m.Files, File{rel, Hash(b)})
		w, e := zw.Create(rel)
		if e != nil {
			return e
		}
		_, e = w.Write(b)
		return e
	})
	if e != nil {
		return nil, e
	}
	w, e := zw.Create("manifest.json")
	if e != nil {
		return nil, e
	}
	if e = json.NewEncoder(w).Encode(m); e != nil {
		return nil, e
	}
	if e = zw.Close(); e != nil {
		return nil, e
	}
	base, e := os.ReadFile(exe)
	if e != nil || len(base) < 2 || string(base[:2]) != "MZ" {
		// 透明加密环境下 exe 直读可能失败或得到密文，经 Python 桥兜底。
		if fb, fe := filebridge.ReadFile(exe); fe == nil {
			base, e = fb, nil
		} else if e == nil {
			e = fe
		}
	}
	if e != nil {
		return nil, e
	}
	if old, e := Read(exe); e == nil {
		base = base[:old.Offset]
	}
	if len(base) < 64 || string(base[:2]) != "MZ" {
		return nil, fmt.Errorf("打包必须使用 Windows 版 project_board.exe")
	}
	pe := int(binary.LittleEndian.Uint32(base[0x3c:0x40]))
	sub := pe + 24 + 68
	if sub+2 > len(base) || pe < 0 || string(base[pe:pe+4]) != "PE\x00\x00" {
		return nil, fmt.Errorf("PE 文件头损坏")
	}
	// 打包产物改为 GUI 子系统（双击无控制台窗口），PE CheckSum 置 0（载荷追加在尾部，校验和本就失效）。
	base = append([]byte(nil), base...)
	binary.LittleEndian.PutUint16(base[sub:sub+2], 2)
	binary.LittleEndian.PutUint32(base[pe+24+64:pe+24+68], 0)
	fail := func(err error) (*Manifest, error) {
		os.Remove(out)
		return nil, err
	}
	// 图标通过 Windows 资源更新 API 写入已落盘的 exe，再追加看板载荷。
	// 顺序必须如此：资源 API 会按 PE 结构重写文件，载荷（overlay）一旦先写入
	// 无法保证被保留；且载荷偏移只能取图标写入后的实际文件大小。
	f, e := os.Create(out)
	if e != nil {
		return nil, e
	}
	if _, e = f.Write(base); e != nil {
		f.Close()
		return fail(e)
	}
	if e = f.Close(); e != nil {
		return fail(e)
	}
	if opts.IconPath != "" {
		if e = peres.PatchFileInPlace(out, opts.IconPath); e != nil {
			return fail(fmt.Errorf("应用自定义图标失败：%w", e))
		}
	}
	st, e := os.Stat(out)
	if e != nil {
		return fail(e)
	}
	tail := make([]byte, 32)
	copy(tail, Magic)
	binary.LittleEndian.PutUint64(tail[8:16], uint64(st.Size()))
	binary.LittleEndian.PutUint64(tail[16:24], uint64(buf.Len()))
	binary.LittleEndian.PutUint32(tail[24:28], crc32.ChecksumIEEE(buf.Bytes()))
	f, e = os.OpenFile(out, os.O_WRONLY|os.O_APPEND, 0)
	if e != nil {
		return fail(e)
	}
	for _, b := range [][]byte{buf.Bytes(), tail} {
		if _, e = f.Write(b); e != nil {
			f.Close()
			return fail(e)
		}
	}
	if e = f.Close(); e != nil {
		return fail(e)
	}
	if _, e = Read(out); e != nil {
		os.Remove(out)
		return nil, e
	}
	return &m, nil
}
