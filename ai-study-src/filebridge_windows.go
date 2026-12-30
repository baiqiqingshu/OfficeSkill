package main

import (
	"os/exec"
	"syscall"

	"golang.org/x/sys/windows"
)

// 隐藏 Python 子进程的控制台窗口。
func hideBridgeWindow(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: windows.CREATE_NO_WINDOW}
}
