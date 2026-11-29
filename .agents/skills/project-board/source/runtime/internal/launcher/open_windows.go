//go:build windows

package launcher

import (
	"fmt"
	"os"
	"syscall"
	"unsafe"
)

func shellExecute(verb, target string) error {
	if os.Getenv("FB_NO_OPEN") == "1" {
		return nil
	}
	v, _ := syscall.UTF16PtrFromString(verb)
	t, e := syscall.UTF16PtrFromString(target)
	if e != nil {
		return e
	}
	r, _, _ := syscall.NewLazyDLL("shell32.dll").NewProc("ShellExecuteW").Call(0, uintptr(unsafe.Pointer(v)), uintptr(unsafe.Pointer(t)), 0, 0, 1)
	if r <= 32 {
		return fmt.Errorf("系统无法打开 %s（错误码 %d）", target, r)
	}
	return nil
}

// OpenFile 用系统关联程序打开文件（ShellExecute open）。
func OpenFile(path string) error { return shellExecute("open", path) }

// Browser 用系统默认浏览器打开地址。
func Browser(url string) error { return shellExecute("open", url) }

// Notice 弹出模态提示框，用户点击确定后返回；用于没有控制台时保持进程可见可退出。
func Notice(title, text string) {
	t, _ := syscall.UTF16PtrFromString(title)
	m, _ := syscall.UTF16PtrFromString(text)
	syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(m)), uintptr(unsafe.Pointer(t)), 0x40|0x40000)
}
