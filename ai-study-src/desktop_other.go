//go:build !windows

package main

import "errors"

func runDesktop(string) error {
	return errors.New("桌面窗口仅支持 Windows，请使用 ai-study serve 启动本地服务")
}

// main also writes the error to stderr.
func showStartupError(error) {}
