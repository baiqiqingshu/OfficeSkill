package peres

import (
	"bytes"
	"encoding/binary"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"os"
	"path/filepath"
	"projectboard/internal/filebridge"
	"strings"

	"github.com/tc-hib/winres"
)

const maxIconFileSize = 4 << 20

// LoadIcon 读取自定义 exe 图标。推荐提供 .ico；png/jpg 会离线缩放为多尺寸图标。
func LoadIcon(path string) (*winres.Icon, error) {
	info, err := os.Stat(path)
	if err != nil {
		return nil, fmt.Errorf("图标文件不存在：%s", path)
	}
	if info.IsDir() {
		return nil, fmt.Errorf("图标路径是目录：%s", path)
	}
	if info.Size() == 0 {
		return nil, fmt.Errorf("图标文件为空：%s", path)
	}
	if info.Size() > maxIconFileSize {
		return nil, fmt.Errorf("图标文件超过 4MB，请先压缩：%s", path)
	}
	b, err := filebridge.ReadFile(path)
	if err != nil {
		return nil, err
	}
	f := bytes.NewReader(b)
	switch strings.ToLower(filepath.Ext(path)) {
	case ".ico":
		icon, err := winres.LoadICO(f)
		if err != nil {
			return nil, fmt.Errorf("ICO 文件无效：%v", err)
		}
		return icon, nil
	case ".png", ".jpg", ".jpeg":
		img, _, err := image.Decode(f)
		if err != nil {
			return nil, fmt.Errorf("图片无法解码（支持 PNG/JPG）：%v", err)
		}
		icon, err := winres.NewIconFromResizedImage(img, nil)
		if err != nil {
			return nil, fmt.Errorf("图片转换为图标失败：%v", err)
		}
		return icon, nil
	default:
		return nil, fmt.Errorf("图标格式不支持：%s（请使用 .ico、.png、.jpg）", filepath.Ext(path))
	}
}

// icoImage 是 ICO 文件中的单个图像帧。
type icoImage struct {
	width, height, colors byte
	planes, bitcount      uint16
	data                  []byte
}

// iconToICO 把 winres 图标序列化为标准 .ico 字节。
func iconToICO(icon *winres.Icon) ([]byte, error) {
	var buf bytes.Buffer
	if err := icon.SaveICO(&buf); err != nil {
		return nil, fmt.Errorf("图标序列化失败：%v", err)
	}
	return buf.Bytes(), nil
}

// parseICO 解析 .ico 字节，拆出各尺寸图像帧。图像数据作为不透明块原样传递。
func parseICO(b []byte) ([]icoImage, error) {
	if len(b) < 6 || binary.LittleEndian.Uint16(b[0:2]) != 0 || binary.LittleEndian.Uint16(b[2:4]) != 1 {
		return nil, fmt.Errorf("ICO 文件头无效")
	}
	n := int(binary.LittleEndian.Uint16(b[4:6]))
	if n == 0 || n > 64 {
		return nil, fmt.Errorf("ICO 图像数量异常：%d", n)
	}
	imgs := make([]icoImage, 0, n)
	for i := 0; i < n; i++ {
		e := 6 + i*16
		if e+16 > len(b) {
			return nil, fmt.Errorf("ICO 目录截断")
		}
		size := binary.LittleEndian.Uint32(b[e+8 : e+12])
		off := binary.LittleEndian.Uint32(b[e+12 : e+16])
		if size == 0 || off > uint32(len(b)) || size > uint32(len(b))-off {
			return nil, fmt.Errorf("ICO 图像数据越界")
		}
		imgs = append(imgs, icoImage{
			width: b[e], height: b[e+1], colors: b[e+2],
			planes:   binary.LittleEndian.Uint16(b[e+4 : e+6]),
			bitcount: binary.LittleEndian.Uint16(b[e+6 : e+8]),
			data:     b[off : off+size],
		})
	}
	return imgs, nil
}

// groupIconDir 构建 PE 资源中的 GRPICONDIR 数据（RT_GROUP_ICON）。
// nID 从 1 开始顺序引用各 RT_ICON 图像资源。
func groupIconDir(imgs []icoImage) []byte {
	buf := bytes.NewBuffer(make([]byte, 0, 6+14*len(imgs)))
	binary.Write(buf, binary.LittleEndian, uint16(0))         // reserved
	binary.Write(buf, binary.LittleEndian, uint16(1))         // type: icon
	binary.Write(buf, binary.LittleEndian, uint16(len(imgs))) // count
	for i, im := range imgs {
		buf.WriteByte(im.width)
		buf.WriteByte(im.height)
		buf.WriteByte(im.colors)
		buf.WriteByte(0) // reserved
		binary.Write(buf, binary.LittleEndian, im.planes)
		binary.Write(buf, binary.LittleEndian, im.bitcount)
		binary.Write(buf, binary.LittleEndian, uint32(len(im.data)))
		binary.Write(buf, binary.LittleEndian, uint16(i+1)) // nID
	}
	return buf.Bytes()
}

// patchExeIcon 把图标写入 exe 文件的 PE 资源。实现按平台拆分：
// Windows 使用系统资源更新 API（兼容 UPX 压缩二进制），其他平台返回错误。
// 见 patch_windows.go / patch_other.go。

// PatchFileInPlace 就地替换 exePath 的应用程序图标。
// exePath 会被原地改写；调用方需保证文件未被占用。
func PatchFileInPlace(exePath, iconPath string) error {
	icon, err := LoadIcon(iconPath)
	if err != nil {
		return err
	}
	ico, err := iconToICO(icon)
	if err != nil {
		return err
	}
	imgs, err := parseICO(ico)
	if err != nil {
		return err
	}
	return writeIconResources(exePath, imgs)
}

// PatchFile 供维护者构建脚本使用；最终用户使用 pack --icon，无需调用本工具。
func PatchFile(srcPath, dstPath, iconPath string) error {
	src, err := os.ReadFile(srcPath)
	if err != nil {
		return err
	}
	if err := os.WriteFile(dstPath, src, 0644); err != nil {
		return err
	}
	if err := PatchFileInPlace(dstPath, iconPath); err != nil {
		os.Remove(dstPath)
		return err
	}
	return nil
}
