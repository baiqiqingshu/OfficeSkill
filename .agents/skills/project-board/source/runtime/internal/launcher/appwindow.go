package launcher

import (
	"errors"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
)

var ErrNoBrowser = errors.New("未找到 Edge 或 Chrome")

func FindBrowser() string {
	if runtime.GOOS != "windows" {
		for _, n := range []string{"microsoft-edge", "google-chrome", "chromium"} {
			if p, e := exec.LookPath(n); e == nil {
				return p
			}
		}
		return ""
	}
	bases := []string{os.Getenv("ProgramFiles(x86)"), os.Getenv("ProgramFiles"), os.Getenv("LOCALAPPDATA")}
	for _, rel := range []string{`Microsoft\Edge\Application\msedge.exe`, `Google\Chrome\Application\chrome.exe`} {
		for _, b := range bases {
			if b == "" {
				continue
			}
			p := filepath.Join(b, rel)
			if st, e := os.Stat(p); e == nil && !st.IsDir() {
				return p
			}
		}
	}
	return ""
}

// RunAppWindow 用 Edge/Chrome 的 --app 独立窗口打开地址，并阻塞到窗口关闭。
func RunAppWindow(target, dataDir string) error {
	exe := FindBrowser()
	if exe == "" {
		return ErrNoBrowser
	}
	profile := filepath.Join(dataDir, "browser")
	if e := os.MkdirAll(profile, 0755); e != nil {
		return e
	}
	cmd := exec.Command(exe, "--app="+target, "--user-data-dir="+profile, "--no-first-run", "--no-default-browser-check", "--disable-background-mode", "--window-size=1440,900")
	if e := cmd.Start(); e != nil {
		return e
	}
	done := make(chan error, 1)
	go func() { done <- cmd.Wait() }()
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt)
	defer signal.Stop(stop)
	select {
	case <-done:
	case <-stop:
		cmd.Process.Kill()
		<-done
	}
	return nil
}

// OpenUI 依次尝试 WebView2 原生窗口、Edge/Chrome 独立窗口；返回 true 表示窗口已展示并已关闭，
// 返回 false 表示已回退到默认浏览器，调用方需要自行保持服务运行。
func OpenUI(target, title, dataDir string, logf func(string, ...any)) bool {
	e := ErrNoWebView2
	if os.Getenv("FB_WINDOW_MODE") != "app" {
		if e = RunWindow(target, title, dataDir); e == nil {
			return true
		}
	}
	logf("原生窗口不可用：%v；尝试独立浏览器窗口", e)
	if e = RunAppWindow(target, dataDir); e == nil {
		return true
	}
	logf("独立浏览器窗口不可用：%v；回退到默认浏览器", e)
	if e = Browser(target); e != nil {
		logf("无法打开默认浏览器：%v", e)
	}
	return false
}
