//go:build !windows

package launcher

var HasConsole = true

func Console() {}

// Headless 表示没有控制台可供用户按 Ctrl+C 退出。
func Headless() bool { return false }
