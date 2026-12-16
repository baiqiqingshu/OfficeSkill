//go:build !windows

package launcher

import (
	"fmt"
	"os/exec"
	"runtime"
)

func OpenFile(path string) error {
	switch runtime.GOOS {
	case "darwin":
		return exec.Command("open", path).Start()
	case "linux":
		return exec.Command("xdg-open", path).Start()
	}
	return fmt.Errorf("当前系统不支持自动打开文件")
}
func Browser(url string) error  { return OpenFile(url) }
func Notice(title, text string) {}
