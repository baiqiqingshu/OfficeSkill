package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"

	"github.com/jchv/go-webview2"
	"github.com/jchv/go-webview2/webviewloader"
	"golang.org/x/sys/windows"
)

func showStartupError(err error) {
	title, _ := windows.UTF16PtrFromString("AI 伴学启动失败")
	message, _ := windows.UTF16PtrFromString(strings.ReplaceAll(err.Error(), "\x00", ""))
	windows.MessageBox(0, message, title, windows.MB_ICONERROR|windows.MB_SETFOREGROUND)
}

func openBrowser(url string) error {
	target, err := windows.UTF16PtrFromString(url)
	if err != nil {
		return err
	}
	return windows.ShellExecute(0, nil, target, nil, nil, windows.SW_SHOWNORMAL)
}

func runDesktop(ctx context.Context, origin, title, cacheKey string) (err error) {
	if ctx.Err() != nil {
		return nil
	}
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	defer func() {
		if v := recover(); v != nil {
			err = fmt.Errorf("无法打开 AI 伴学窗口，请尝试修复 Microsoft Edge WebView2 运行时。\n\n%v", v)
		}
	}()
	if version, e := webviewloader.GetInstalledVersion(); e != nil || version == "" {
		return errors.New("未检测到可用的 Microsoft Edge WebView2 运行时。请从微软官网下载并安装 Evergreen 运行时后重试：\nhttps://developer.microsoft.com/microsoft-edge/webview2/")
	}
	cache, err := os.UserCacheDir()
	if err != nil {
		return fmt.Errorf("无法获取用户缓存目录：%w", err)
	}
	data := filepath.Join(cache, "ai-study", "WebView2", cacheKey)
	if err := os.MkdirAll(data, 0700); err != nil {
		return fmt.Errorf("无法创建窗口缓存目录：%w", err)
	}

	user32 := windows.NewLazySystemDLL("user32.dll")
	user32.NewProc("SetProcessDPIAware").Call()
	metric := user32.NewProc("GetSystemMetrics")
	width, _, _ := metric.Call(0)
	height, _, _ := metric.Call(1)
	view := webview2.NewWithOptions(webview2.WebViewOptions{
		DataPath:  data,
		AutoFocus: true,
		WindowOptions: webview2.WindowOptions{
			Title: title, Center: true,
			Width: min(1440, uint(width)*92/100), Height: min(900, uint(height)*92/100),
			// cmd/iconpatch writes RT_GROUP_ICON #1. WebView2 uses it for both class icons.
			IconId: 1,
		},
	})
	if view == nil || view.Window() == nil {
		return errors.New("无法创建 AI 伴学窗口。请检查用户缓存目录的写入权限，或修复 Microsoft Edge WebView2 运行时后重试。")
	}
	// Queue WM_CLOSE on the UI thread without waiting for the message loop.
	stop := context.AfterFunc(ctx, func() { view.Dispatch(view.Destroy) })
	defer stop()
	if ctx.Err() == nil {
		view.Navigate(origin)
	}
	view.Run()
	return nil
}
