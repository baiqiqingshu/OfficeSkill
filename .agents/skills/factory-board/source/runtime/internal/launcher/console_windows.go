//go:build windows

package launcher

import (
	"os"
	"syscall"
)

func Console() {
	k := syscall.NewLazyDLL("kernel32.dll")
	k.NewProc("AttachConsole").Call(^uintptr(0))
	k.NewProc("SetConsoleOutputCP").Call(65001)
	if _, err := os.Stdout.Stat(); err != nil {
		if h, e := syscall.GetStdHandle(syscall.STD_OUTPUT_HANDLE); e == nil && h != 0 && h != syscall.InvalidHandle {
			os.Stdout = os.NewFile(uintptr(h), "标准输出")
		}
	}
	if _, err := os.Stderr.Stat(); err != nil {
		if h, e := syscall.GetStdHandle(syscall.STD_ERROR_HANDLE); e == nil && h != 0 && h != syscall.InvalidHandle {
			os.Stderr = os.NewFile(uintptr(h), "标准错误")
		}
	}
}
