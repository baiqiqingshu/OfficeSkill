//go:build windows

package launcher

import (
	"os"
	"syscall"
)

var HasConsole bool
var stdoutOK bool

func validHandle(id int) bool {
	h, e := syscall.GetStdHandle(id)
	return e == nil && h != 0 && h != syscall.InvalidHandle
}

// Console 在 GUI 子系统（打包产物）下接管父进程控制台，使 CLI 子命令在终端和管道中都有输出。
func Console() {
	k := syscall.NewLazyDLL("kernel32.dll")
	k.NewProc("AttachConsole").Call(^uintptr(0))
	if w, _, _ := k.NewProc("GetConsoleWindow").Call(); w != 0 {
		HasConsole = true
		k.NewProc("SetConsoleOutputCP").Call(65001)
	}
	stdoutOK = validHandle(syscall.STD_OUTPUT_HANDLE)
	fix := func(id int, f **os.File, console string) {
		if _, err := (*f).Stat(); err == nil {
			return
		}
		if HasConsole {
			if c, e := os.OpenFile(console, os.O_RDWR, 0); e == nil {
				*f = c
				if !validHandle(id) {
					k.NewProc("SetStdHandle").Call(uintptr(uint32(id)), c.Fd())
				}
				return
			}
		}
		if n, e := os.OpenFile(os.DevNull, os.O_WRONLY, 0); e == nil {
			*f = n
		}
	}
	fix(syscall.STD_OUTPUT_HANDLE, &os.Stdout, "CONOUT$")
	fix(syscall.STD_ERROR_HANDLE, &os.Stderr, "CONOUT$")
	writeUTF8BOMIfRedirected()
}

// Windows PowerShell 5.x 捕获原生命令输出时按控制台 ANSI/OEM 代码页解码；
// 若字节流以 UTF-8 BOM 开头则会按 UTF-8 解码。控制台句柄保持纯 UTF-8 输出，
// 只在管道/重定向（非字符设备）开头写一次 BOM。BOM 对 bash/UTF-8 管道无害。
func writeUTF8BOMIfRedirected() {
	if os.Stdout == nil {
		return
	}
	typ, err := syscall.GetFileType(syscall.Handle(os.Stdout.Fd()))
	if err != nil || typ == syscall.FILE_TYPE_CHAR {
		return
	}
	_, _ = os.Stdout.Write([]byte{0xEF, 0xBB, 0xBF})
}

// Headless 为 true 表示双击启动：没有控制台，标准输出也未被重定向。
func Headless() bool { return !HasConsole && !stdoutOK }
