//go:build !windows

package launcher

import "errors"

var ErrNoWebView2 = errors.New("当前系统不支持原生窗口")

func RunWindow(url, title, dataDir string) error { return ErrNoWebView2 }
