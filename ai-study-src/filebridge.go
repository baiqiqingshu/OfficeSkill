package main

// 内网透明加密（DLP）环境下，未加白的 exe 读到的可能是密文，而本机 Python
// 读取正常。这里用常驻 Python 子进程读取文件内容；写入仍由本程序完成。

import (
	"bufio"
	"bytes"
	"crypto/sha256"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"
)

//go:embed file_bridge.py
var bridgeScript []byte

const (
	bridgePingTimeout = 10 * time.Second
	bridgeReadTimeout = 120 * time.Second
)

type bridgeResponse struct {
	OK    bool   `json:"ok"`
	Data  []byte `json:"data"`
	Error string `json:"error"`
}

// Python 正常返回的失败（如文件不存在），进程仍可继续使用。
type bridgeFileError string

func (e bridgeFileError) Error() string { return "Python 桥读取失败：" + string(e) }

type bridgeProcess struct {
	cmd   *exec.Cmd
	in    *os.File
	out   *os.File
	lines chan []byte
}

var (
	bridgeMu     sync.Mutex
	bridge       *bridgeProcess
	bridgePython []string // 探测成功的解释器及参数
	bridgeProbe  error    // 探测失败后不再重复探测
)

func bridgeDisabled() bool {
	switch strings.ToLower(strings.TrimSpace(os.Getenv("AI_STUDY_FILE_BRIDGE"))) {
	case "off", "0", "false":
		return true
	}
	return false
}

// readFile 默认经 Python 桥读取；桥关闭、不可用或读取失败时回退 os.ReadFile。
func readFile(path string) ([]byte, error) {
	if !bridgeDisabled() {
		if data, err := bridgeRead(path); err == nil {
			return data, nil
		}
	}
	return os.ReadFile(path)
}

func bridgeRead(path string) (data []byte, err error) {
	abs, err := filepath.Abs(path)
	if err != nil {
		return nil, err
	}
	// Python 未必启用长路径支持。
	if runtime.GOOS == "windows" && len(abs) >= 248 && !strings.HasPrefix(abs, `\\`) {
		abs = `\\?\` + abs
	}
	bridgeMu.Lock()
	defer bridgeMu.Unlock()
	// 子进程异常退出时重启一次。
	for range 2 {
		if err = ensureBridgeLocked(); err != nil {
			return nil, err
		}
		var resp bridgeResponse
		if resp, err = bridge.request(map[string]string{"op": "read", "path": abs}, bridgeReadTimeout); err == nil {
			if !resp.OK {
				return nil, bridgeFileError(resp.Error)
			}
			return resp.Data, nil
		}
		bridge.stop()
		bridge = nil
	}
	return nil, err
}

func ensureBridgeLocked() (err error) {
	if bridge != nil {
		return nil
	}
	if bridgeProbe != nil {
		return bridgeProbe
	}
	script, err := ensureBridgeScript()
	if err != nil {
		return err
	}
	if bridgePython != nil {
		bridge, err = startBridge(bridgePython, script)
		return err
	}
	candidates := [][]string{{"python"}, {"python3"}, {"py", "-3"}}
	if exe := strings.Trim(strings.TrimSpace(os.Getenv("AI_STUDY_PYTHON")), `"'`); exe != "" {
		candidates = append([][]string{{exe}}, candidates...)
	}
	var failures []string
	for _, candidate := range candidates {
		exe, err := exec.LookPath(candidate[0])
		if err == nil {
			exe, err = filepath.Abs(exe)
		}
		if err == nil {
			python := append([]string{exe}, candidate[1:]...)
			if bridge, err = startBridge(python, script); err == nil {
				bridgePython = python
				return nil
			}
		}
		failures = append(failures, fmt.Sprintf("%s：%v", candidate[0], err))
	}
	bridgeProbe = fmt.Errorf("未找到可用的 Python 3（%s）", strings.Join(failures, "；"))
	return bridgeProbe
}

func ensureBridgeScript() (string, error) {
	sum := sha256.Sum256(bridgeScript)
	target := filepath.Join(os.TempDir(), fmt.Sprintf("ai-study-file-bridge-%x.py", sum[:6]))
	ready := func() bool {
		info, err := os.Stat(target)
		return err == nil && info.Mode().IsRegular() && info.Size() == int64(len(bridgeScript))
	}
	if ready() {
		return target, nil
	}
	f, err := os.CreateTemp("", "ai-study-file-bridge-*.tmp")
	if err != nil {
		return "", fmt.Errorf("释放 Python 桥脚本失败：%w", err)
	}
	defer os.Remove(f.Name())
	_, err = f.Write(bridgeScript)
	if closeErr := f.Close(); err == nil {
		err = closeErr
	}
	if err == nil {
		err = os.Rename(f.Name(), target)
	}
	// 重命名失败但其他进程刚写完时直接复用。
	if err != nil && !ready() {
		return "", fmt.Errorf("释放 Python 桥脚本失败：%w", err)
	}
	return target, nil
}

func startBridge(python []string, script string) (*bridgeProcess, error) {
	inR, inW, err := os.Pipe()
	if err != nil {
		return nil, err
	}
	defer inR.Close()
	outR, outW, err := os.Pipe()
	if err != nil {
		inW.Close()
		return nil, err
	}
	defer outW.Close()
	// -I 避免临时目录中的同名模块被导入。
	cmd := exec.Command(python[0], append(python[1:len(python):len(python)], "-I", "-u", script)...)
	cmd.Stdin, cmd.Stdout = inR, outW
	cmd.Dir = os.TempDir() // 常驻进程不占用当前目录
	cmd.WaitDelay = time.Second
	hideBridgeWindow(cmd)
	if err := cmd.Start(); err != nil {
		inW.Close()
		outR.Close()
		return nil, err
	}
	p := &bridgeProcess{cmd: cmd, in: inW, out: outR, lines: make(chan []byte, 1)}
	go func() {
		defer close(p.lines)
		reader := bufio.NewReader(outR)
		for {
			line, err := reader.ReadBytes('\n')
			if err != nil {
				return
			}
			select {
			case p.lines <- line:
			default: // 协议外的多余输出
				return
			}
		}
	}()
	resp, err := p.request(map[string]string{"op": "ping"}, bridgePingTimeout)
	if err == nil && !resp.OK {
		err = errors.New(resp.Error)
	}
	if err != nil {
		p.stop()
		return nil, fmt.Errorf("Python 桥启动失败：%w", err)
	}
	return p, nil
}

func (p *bridgeProcess) request(req map[string]string, timeout time.Duration) (resp bridgeResponse, err error) {
	payload, err := json.Marshal(req)
	if err != nil {
		return resp, err
	}
	if _, err = p.in.Write(append(payload, '\n')); err != nil {
		return resp, err
	}
	select {
	case line, ok := <-p.lines:
		if !ok {
			return resp, errors.New("Python 桥已退出")
		}
		return resp, json.Unmarshal(line, &resp)
	case <-time.After(timeout):
		return resp, errors.New("Python 桥调用超时")
	}
}

func (p *bridgeProcess) stop() {
	p.in.Close() // stdin EOF，脚本自行退出
	timer := time.AfterFunc(500*time.Millisecond, func() { p.cmd.Process.Kill() })
	p.cmd.Wait()
	timer.Stop()
	p.out.Close()
}

type doctorReport struct {
	Bridge    string   `json:"bridge"`
	Python    string   `json:"python"`
	Error     string   `json:"error"`
	Checked   int      `json:"checked"`
	Encrypted []string `json:"encrypted"`
}

// doctor 只读比对直接读取与 Python 读取，不解析知识库；桥关闭时也照常比对。
func (p project) doctor() (*doctorReport, error) {
	const limit = 200 // 每个目录最多检查的文件数
	report := &doctorReport{Bridge: "on", Encrypted: []string{}}
	bridgeMu.Lock()
	err := ensureBridgeLocked()
	report.Python = strings.Join(bridgePython, " ")
	bridgeMu.Unlock()
	if err != nil {
		report.Bridge, report.Error = "unavailable", err.Error()
	}
	if bridgeDisabled() {
		report.Bridge = "off"
	}
	if err != nil {
		return report, nil
	}
	for _, name := range []string{"knowledge", "attachments", "images", "assets"} {
		dir := filepath.Join(string(p), name)
		if err := checkDir(dir); os.IsNotExist(err) {
			continue
		} else if err != nil {
			return nil, err
		}
		count := 0
		err := filepath.WalkDir(dir, func(path string, d fs.DirEntry, err error) error {
			if err != nil || !d.Type().IsRegular() ||
				strings.HasSuffix(d.Name(), ".lock") || strings.HasSuffix(d.Name(), ".tmp") {
				return err
			}
			if count == limit {
				return fs.SkipAll
			}
			count++
			direct, err := os.ReadFile(path)
			if err != nil {
				return err
			}
			bridged, err := bridgeRead(path)
			if err != nil {
				if report.Error == "" {
					report.Error = fmt.Sprintf("%s: %v", path, err)
				}
				return nil
			}
			report.Checked++
			if !bytes.Equal(direct, bridged) {
				rel, err := filepath.Rel(string(p), path)
				if err != nil {
					return err
				}
				report.Encrypted = append(report.Encrypted, filepath.ToSlash(rel))
			}
			return nil
		})
		if err != nil {
			return nil, err
		}
	}
	return report, nil
}
