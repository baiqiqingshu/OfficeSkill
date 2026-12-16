//go:build windows

package peres

import (
	"fmt"
	"syscall"
	"unsafe"
)

// Windows 原生资源更新 API。
//
// 为什么不能使用 winres.WriteToEXE：发布产物经 UPX 压缩以控制体积，
// UPX 会把原始资源保留在压缩外壳特定布局中，winres 重写 PE 会破坏该布局，
// 产物无法启动（段错误）。Windows 资源更新 API 是操作系统级实现，
// 能正确重建 PE 结构；配合「无资源编译 → UPX 压缩 → 事后新增 .rsrc」的
// 构建顺序，压缩外壳不携带任何自有资源，新增/替换图标与压缩数据完全正交。
//
// 注意：调用方需保证被写入的 exe 未在运行。

var (
	kernel32           = syscall.NewLazyDLL("kernel32.dll")
	procBeginUpdateRes = kernel32.NewProc("BeginUpdateResourceW")
	procUpdateRes      = kernel32.NewProc("UpdateResourceW")
	procEndUpdateRes   = kernel32.NewProc("EndUpdateResourceW")
)

const (
	rtIcon      = 3
	rtGroupIcon = 14
)

func writeIconResources(exePath string, imgs []icoImage) error {
	name, err := syscall.UTF16PtrFromString(exePath)
	if err != nil {
		return err
	}
	// deleteExisting=TRUE：本工具链构建的 exe 资源只含图标（无清单/版本信息），
	// 整体清除再写入可避免旧尺寸帧残留。
	h, _, err := procBeginUpdateRes.Call(uintptr(unsafe.Pointer(name)), 1)
	if h == 0 {
		return fmt.Errorf("打开 exe 资源句柄失败：%w", err)
	}
	committed := false
	defer func() {
		if !committed {
			procEndUpdateRes.Call(h, 1)
		}
	}()
	for i, im := range imgs {
		if err := updateResourceRaw(h, rtIcon, uintptr(i+1), im.data); err != nil {
			return fmt.Errorf("写入图标图像失败：%w", err)
		}
	}
	if err := updateResourceRaw(h, rtGroupIcon, 1, groupIconDir(imgs)); err != nil {
		return fmt.Errorf("写入图标组失败：%w", err)
	}
	r, _, err := procEndUpdateRes.Call(h, 0)
	if r == 0 {
		return fmt.Errorf("提交资源更新失败：%w", err)
	}
	committed = true
	return nil
}

func updateResourceRaw(h uintptr, typ, name uintptr, data []byte) error {
	var ptr uintptr
	if len(data) > 0 {
		ptr = uintptr(unsafe.Pointer(&data[0]))
	}
	// 语言 0（中性）；类型与名称均使用整数 ID（MAKEINTRESOURCE 形式）。
	r, _, err := procUpdateRes.Call(h, typ, name, 0, ptr, uintptr(len(data)))
	if r == 0 {
		return err
	}
	return nil
}
