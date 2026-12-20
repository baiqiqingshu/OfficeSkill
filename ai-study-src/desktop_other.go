//go:build !windows

package main

import (
	"context"
	"errors"
	"os/exec"
	"runtime"
)

func openBrowser(url string) error {
	command := "xdg-open"
	if runtime.GOOS == "darwin" {
		command = "open"
	}
	cmd := exec.Command(command, url)
	if err := cmd.Start(); err != nil {
		return err
	}
	go cmd.Wait()
	return nil
}

// main also writes the error to stderr.
func showStartupError(error) {}

func runDesktop(context.Context, string, string, string) error {
	return errors.New("桌面客户端仅支持 Windows，请使用浏览器模式")
}
