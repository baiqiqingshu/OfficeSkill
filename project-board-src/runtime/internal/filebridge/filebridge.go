// Package filebridge 把文件内容读取转接给本机 Python 子进程。
//
// 背景：企业内网透明加密（DLP）环境下，未加白的 exe 直接读取文本/Office
// 文件只能得到密文，而本机 Python 读取正常。这里内嵌一个常驻 Python 脚本，
// 由它执行真正的读取并把内容以 base64 传回。
package filebridge

import (
	"bufio"
	"bytes"
	"crypto/sha256"
	_ "embed"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

//go:embed fb_file_bridge.py
var embeddedScript []byte

const (
	pingTimeout = 3 * time.Second
	readTimeout = 120 * time.Second
)

type bridgeResponse struct {
	OK    bool   `json:"ok"`
	Data  string `json:"data"`
	Size  int64  `json:"size"`
	Error string `json:"error"`
	Pong  bool   `json:"pong"`
}

type lineResult struct {
	line []byte
	err  error
}

type capBuffer struct {
	mu  sync.Mutex
	buf bytes.Buffer
	max int
}

func (c *capBuffer) Write(p []byte) (int, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.buf.Len() < c.max {
		remain := c.max - c.buf.Len()
		if len(p) > remain {
			p = p[:remain]
		}
		c.buf.Write(p)
	}
	return len(p), nil
}

func (c *capBuffer) String() string {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.buf.String()
}

type bridgeProcess struct {
	cmd      *exec.Cmd
	in       *os.File
	out      *os.File
	stderr   *capBuffer
	lines    chan lineResult
	done     chan struct{}
	stopOnce sync.Once
}

var (
	bridgeMu     sync.Mutex
	active       *bridgeProcess
	pythonProbed bool
	pythonFound  bool
	pythonExe    string
	pythonArgs   []string
)

func bridgeDisabled() bool {
	switch strings.ToLower(strings.TrimSpace(os.Getenv("FB_FILE_BRIDGE"))) {
	case "off", "0", "false":
		return true
	}
	return false
}

// ReadFile 读取文件内容。默认通过 Python 桥读取；桥不可用或调用失败时
// 回退到 os.ReadFile。FB_FILE_BRIDGE=off/0/false 时完全禁用转接层。
func ReadFile(path string) ([]byte, error) {
	if bridgeDisabled() {
		return os.ReadFile(path)
	}
	if b, err := bridgeRead(path); err == nil {
		return b, nil
	}
	b, err := os.ReadFile(path)
	if err == nil {
		return b, nil
	}
	return nil, err
}

// responseError 表示 Python 桥正常返回了 ok=false（例如文件不存在），
// 进程本身仍然健康，无需重启重试。
type responseError struct{ msg string }

func (e *responseError) Error() string { return e.msg }

func bridgeRead(path string) ([]byte, error) {
	bridgeMu.Lock()
	defer bridgeMu.Unlock()
	var lastErr error
	for attempt := 0; attempt < 2; attempt++ {
		p, err := ensureProcessLocked()
		if err != nil {
			return nil, err
		}
		b, err := p.read(path)
		if err == nil {
			return b, nil
		}
		var respErr *responseError
		if errors.As(err, &respErr) {
			return nil, err
		}
		lastErr = err
		stopProcessLocked()
	}
	return nil, lastErr
}

func ensureProcessLocked() (*bridgeProcess, error) {
	if active != nil {
		return active, nil
	}
	if !pythonProbed {
		script, err := ensureScriptLocked()
		if err != nil {
			return nil, err
		}
		if err := probePythonLocked(script); err != nil {
			return nil, err
		}
	}
	if !pythonFound {
		return nil, fmt.Errorf("未找到可用的 Python 3")
	}
	script, err := ensureScriptLocked()
	if err != nil {
		return nil, err
	}
	p, err := startProcess(pythonExe, pythonArgs, script)
	if err != nil {
		return nil, err
	}
	active = p
	return p, nil
}

func pythonCandidates() [][]string {
	out := [][]string{}
	if raw := strings.TrimSpace(os.Getenv("FB_PYTHON")); raw != "" {
		if v := strings.Trim(strings.TrimSpace(raw), `"'`); v != "" {
			out = append(out, []string{v})
		}
	}
	out = append(out, []string{"python"}, []string{"python3"}, []string{"py", "-3"})
	return out
}

func probePythonLocked(script string) error {
	pythonProbed = true
	pythonFound = false
	failures := []string{}
	for _, candidate := range pythonCandidates() {
		exe, err := exec.LookPath(candidate[0])
		if err != nil {
			failures = append(failures, fmt.Sprintf("%s：%v", candidate[0], err))
			continue
		}
		args := append([]string{}, candidate[1:]...)
		p, err := startProcess(exe, args, script)
		if err != nil {
			failures = append(failures, fmt.Sprintf("%s：%v", candidate[0], err))
			continue
		}
		pythonFound = true
		pythonExe = exe
		pythonArgs = args
		active = p
		return nil
	}
	if len(failures) == 0 {
		return fmt.Errorf("未找到可用的 Python 3")
	}
	return fmt.Errorf("未找到可用的 Python 3（%s）", strings.Join(failures, "；"))
}

func ensureScriptLocked() (string, error) {
	if raw := strings.TrimSpace(os.Getenv("FB_FILE_BRIDGE_SCRIPT")); raw != "" {
		return strings.Trim(raw, `"'`), nil
	}
	sum := sha256.Sum256(embeddedScript)
	hash := hex.EncodeToString(sum[:])[:12]
	target := filepath.Join(os.TempDir(), "fb-file-bridge-"+hash+".py")
	if st, err := os.Stat(target); err == nil && !st.IsDir() && st.Size() == int64(len(embeddedScript)) {
		return target, nil
	}
	f, err := os.CreateTemp(os.TempDir(), "fb-file-bridge-*.tmp")
	if err != nil {
		return "", fmt.Errorf("释放 Python 桥脚本失败：%w", err)
	}
	tmp := f.Name()
	cleanup := func() { os.Remove(tmp) }
	if _, err = f.Write(embeddedScript); err != nil {
		f.Close()
		cleanup()
		return "", fmt.Errorf("释放 Python 桥脚本失败：%w", err)
	}
	if err = f.Close(); err != nil {
		cleanup()
		return "", fmt.Errorf("释放 Python 桥脚本失败：%w", err)
	}
	if err = os.Rename(tmp, target); err != nil {
		// 目标已存在且内容大小一致（其他进程刚写完）时直接复用。
		if st, statErr := os.Stat(target); statErr == nil && !st.IsDir() && st.Size() == int64(len(embeddedScript)) {
			cleanup()
			return target, nil
		}
		os.Remove(target)
		if err = os.Rename(tmp, target); err != nil {
			cleanup()
			return "", fmt.Errorf("释放 Python 桥脚本失败：%w", err)
		}
	}
	return target, nil
}

func startProcess(exe string, args []string, script string) (*bridgeProcess, error) {
	inR, inW, err := os.Pipe()
	if err != nil {
		return nil, err
	}
	outR, outW, err := os.Pipe()
	if err != nil {
		inR.Close()
		inW.Close()
		return nil, err
	}
	fullArgs := append([]string{}, args...)
	fullArgs = append(fullArgs, "-u", script)
	cmd := exec.Command(exe, fullArgs...)
	cmd.Stdin = inR
	cmd.Stdout = outW
	stderr := &capBuffer{max: 8192}
	cmd.Stderr = stderr
	configureProcess(cmd)
	if err = cmd.Start(); err != nil {
		inR.Close()
		inW.Close()
		outR.Close()
		outW.Close()
		return nil, err
	}
	inR.Close()
	outW.Close()
	p := &bridgeProcess{
		cmd:    cmd,
		in:     inW,
		out:    outR,
		stderr: stderr,
		lines:  make(chan lineResult, 8),
		done:   make(chan struct{}),
	}
	go p.readLoop()
	resp, err := p.request(map[string]any{"op": "ping"}, pingTimeout)
	if err != nil {
		msg := strings.TrimSpace(stderr.String())
		p.stop()
		if msg != "" {
			return nil, fmt.Errorf("Python 桥启动失败：%v（%s）", err, msg)
		}
		return nil, fmt.Errorf("Python 桥启动失败：%v", err)
	}
	if !resp.OK {
		p.stop()
		return nil, fmt.Errorf("Python 桥 ping 失败：%s", resp.Error)
	}
	return p, nil
}

func (p *bridgeProcess) readLoop() {
	reader := bufio.NewReaderSize(p.out, 64*1024)
	for {
		line, err := reader.ReadBytes('\n')
		if trimmed := bytes.TrimRight(line, "\r\n"); len(trimmed) > 0 {
			select {
			case p.lines <- lineResult{line: trimmed}:
			case <-p.done:
				return
			}
		}
		if err != nil {
			select {
			case p.lines <- lineResult{err: err}:
			case <-p.done:
			}
			return
		}
	}
}

func (p *bridgeProcess) request(req map[string]any, timeout time.Duration) (*bridgeResponse, error) {
	payload, err := json.Marshal(req)
	if err != nil {
		return nil, err
	}
	payload = append(payload, '\n')
	if _, err = p.in.Write(payload); err != nil {
		return nil, fmt.Errorf("写入 Python 桥失败：%w", err)
	}
	timer := time.NewTimer(timeout)
	defer timer.Stop()
	select {
	case res := <-p.lines:
		if res.err != nil {
			if msg := strings.TrimSpace(p.stderr.String()); msg != "" {
				return nil, fmt.Errorf("Python 桥已退出：%v（%s）", res.err, msg)
			}
			return nil, fmt.Errorf("Python 桥已退出：%v", res.err)
		}
		var resp bridgeResponse
		if err = json.Unmarshal(res.line, &resp); err != nil {
			return nil, fmt.Errorf("Python 桥响应格式错误：%w", err)
		}
		return &resp, nil
	case <-timer.C:
		return nil, fmt.Errorf("Python 桥调用超时（%s）", timeout)
	}
}

func (p *bridgeProcess) read(path string) ([]byte, error) {
	abs, err := filepath.Abs(path)
	if err != nil {
		abs = path
	}
	resp, err := p.request(map[string]any{"op": "read", "path": abs, "offset": 0, "limit": 0}, readTimeout)
	if err != nil {
		return nil, err
	}
	if !resp.OK {
		return nil, &responseError{msg: fmt.Sprintf("Python 桥读取失败：%s", resp.Error)}
	}
	b, err := base64.StdEncoding.DecodeString(resp.Data)
	if err != nil {
		return nil, fmt.Errorf("Python 桥返回数据无法解码：%w", err)
	}
	return b, nil
}

func (p *bridgeProcess) stop() {
	p.stopOnce.Do(func() {
		close(p.done)
		if p.in != nil {
			p.in.Close() // stdin EOF，脚本自行退出
		}
		wait := make(chan struct{})
		go func() {
			_ = p.cmd.Wait()
			close(wait)
		}()
		select {
		case <-wait:
		case <-time.After(500 * time.Millisecond):
			if p.cmd.Process != nil {
				_ = p.cmd.Process.Kill()
			}
			<-wait
		}
		if p.out != nil {
			p.out.Close()
		}
	})
}

func stopProcessLocked() {
	if active != nil {
		active.stop()
		active = nil
	}
}
