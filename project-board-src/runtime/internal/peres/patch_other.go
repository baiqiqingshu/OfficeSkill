//go:build !windows

package peres

import "fmt"

// 自定义图标依赖 Windows 资源更新 API，仅 Windows 主机可用。
// 看板产物本身只面向 Windows，跨平台打包时省略 --icon 仍可出包（使用默认图标）。
func writeIconResources(exePath string, imgs []icoImage) error {
	return fmt.Errorf("自定义 exe 图标仅支持在 Windows 上写入；请在 Windows 环境执行 pack")
}
