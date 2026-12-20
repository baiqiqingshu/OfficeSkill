package main

import (
	"context"
	_ "embed"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"

	"golang.org/x/sys/windows"
)

//go:embed start-background.ps1
var startBackgroundScript string

func (p project) launchBackground(port int) error {
	exe, err := os.Executable()
	if err != nil {
		return fmt.Errorf("无法获取当前程序路径：%w", err)
	}
	systemDir, err := windows.GetSystemDirectory()
	if err != nil {
		return fmt.Errorf("无法定位 Windows 系统目录：%w", err)
	}
	powershell := filepath.Join(systemDir, "WindowsPowerShell", "v1.0", "powershell.exe")
	line := windows.ComposeCommandLine([]string{exe, "--root", string(p), "serve", "--port", strconv.Itoa(port)})

	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, powershell, "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", startBackgroundScript)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: windows.CREATE_NO_WINDOW}
	cmd.Env = append(os.Environ(), "AI_STUDY_BACKGROUND_COMMAND="+line)
	output, err := cmd.CombinedOutput()
	if ctx.Err() != nil {
		return fmt.Errorf("通过 WMI 启动后台服务超时（15 秒），请检查服务是否已启动")
	}
	if err != nil {
		if detail := strings.TrimSpace(string(output)); detail != "" {
			return fmt.Errorf("通过 WMI 启动后台服务失败：%s（%w）", detail, err)
		}
		return fmt.Errorf("调用 Windows PowerShell 启动后台服务失败：%w", err)
	}
	return nil
}
