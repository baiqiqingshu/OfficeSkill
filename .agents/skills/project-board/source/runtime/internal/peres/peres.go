package peres

import (
	"bytes"
	"errors"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"os"
	"path/filepath"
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
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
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

type resourceRef struct {
	typeID winres.Identifier
	resID  winres.Identifier
	langID uint16
}

// PatchBytes 替换 Windows PE 文件的应用程序图标，返回新的 PE 字节。
// 它不追加或改写看板载荷；payload.Pack 会先修补资源，再追加载荷。
func PatchBytes(src []byte, iconPath string) ([]byte, error) {
	icon, err := LoadIcon(iconPath)
	if err != nil {
		return nil, err
	}
	reader := bytes.NewReader(src)
	rs, err := winres.LoadFromEXE(reader)
	if err != nil {
		if !errors.Is(err, winres.ErrNoResources) {
			return nil, fmt.Errorf("读取 exe 资源失败：%v", err)
		}
	}
	if rs == nil {
		rs = &winres.ResourceSet{}
	}

	var old []resourceRef
	rs.Walk(func(typeID, resID winres.Identifier, langID uint16, _ []byte) bool {
		if typeID == winres.RT_ICON || typeID == winres.RT_GROUP_ICON {
			old = append(old, resourceRef{typeID: typeID, resID: resID, langID: langID})
		}
		return true
	})
	for _, item := range old {
		if err := rs.Set(item.typeID, item.resID, item.langID, nil); err != nil {
			return nil, fmt.Errorf("清理旧图标资源失败：%v", err)
		}
	}
	if err := rs.SetIcon(winres.ID(1), icon); err != nil {
		return nil, fmt.Errorf("写入图标资源失败：%v", err)
	}

	var out bytes.Buffer
	if _, err := reader.Seek(0, 0); err != nil {
		return nil, err
	}
	if err := rs.WriteToEXE(&out, reader); err != nil {
		return nil, fmt.Errorf("重写 exe 资源失败：%v", err)
	}
	return out.Bytes(), nil
}

// PatchFile 供维护者构建脚本使用；最终用户使用 pack --icon，无需调用本工具。
func PatchFile(srcPath, dstPath, iconPath string) error {
	src, err := os.ReadFile(srcPath)
	if err != nil {
		return err
	}
	out, err := PatchBytes(src, iconPath)
	if err != nil {
		return err
	}
	return os.WriteFile(dstPath, out, 0644)
}
