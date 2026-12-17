//go:build !windows

package filebridge

import "os/exec"

// configureProcess 非 Windows 平台无需隐藏控制台窗口。
func configureProcess(cmd *exec.Cmd) {}
