//go:build windows

package peres

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"testing"

	"github.com/tc-hib/winres"
)

// 用测试程序自身（有效 Windows PE）验证图标写入可被正确读回。
func TestPatchFileInPlaceRoundTrip(t *testing.T) {
	self, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	target := filepath.Join(t.TempDir(), "target.exe")
	data, err := os.ReadFile(self)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(target, data, 0644); err != nil {
		t.Fatal(err)
	}

	iconPath := filepath.Join(t.TempDir(), "icon.png")
	img := image.NewRGBA(image.Rect(0, 0, 64, 64))
	for y := 0; y < 64; y++ {
		for x := 0; x < 64; x++ {
			img.Set(x, y, color.RGBA{R: 200, G: 40, B: 40, A: 255})
		}
	}
	f, err := os.Create(iconPath)
	if err != nil {
		t.Fatal(err)
	}
	if err := png.Encode(f, img); err != nil {
		f.Close()
		t.Fatal(err)
	}
	f.Close()

	if err := PatchFileInPlace(target, iconPath); err != nil {
		t.Fatalf("写入图标失败：%v", err)
	}

	rf, err := os.Open(target)
	if err != nil {
		t.Fatal(err)
	}
	defer rf.Close()
	rs, err := winres.LoadFromEXE(rf)
	if err != nil {
		t.Fatalf("回读资源失败：%v", err)
	}
	var groups, images int
	var groupErr error
	rs.Walk(func(typeID, resID winres.Identifier, langID uint16, data []byte) bool {
		switch typeID {
		case winres.RT_GROUP_ICON:
			groups++
			if len(data) < 6 || !bytes.Equal(data[:4], []byte{0, 0, 1, 0}) {
				groupErr = errInvalidGroup
			}
		case winres.RT_ICON:
			images++
		}
		return true
	})
	if groupErr != nil {
		t.Fatalf("组图标数据异常：%v", groupErr)
	}
	if groups == 0 || images == 0 {
		t.Fatalf("回读结果缺少图标：组 %d 图像 %d", groups, images)
	}
}

var errInvalidGroup = errorString("组图标头无效")

type errorString string

func (e errorString) Error() string { return string(e) }
