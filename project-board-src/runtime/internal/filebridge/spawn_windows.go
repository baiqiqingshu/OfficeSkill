//go:build windows

package filebridge

import (
	"os/exec"
	"syscall"
)

// configureProcess 在 Windows 下隐藏 Python 子进程的控制台窗口。
func configureProcess(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
}
