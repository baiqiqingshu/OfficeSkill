package peres

import (
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"testing"
)

func TestLoadIconFromPNG(t *testing.T) {
	path := filepath.Join(t.TempDir(), "icon.png")
	img := image.NewRGBA(image.Rect(0, 0, 64, 64))
	for y := 0; y < 64; y++ {
		for x := 0; x < 64; x++ {
			img.Set(x, y, color.RGBA{R: 30, G: 120, B: 180, A: 255})
		}
	}
	f, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := png.Encode(f, img); err != nil {
		f.Close()
		t.Fatal(err)
	}
	if err := f.Close(); err != nil {
		t.Fatal(err)
	}
	if _, err := LoadIcon(path); err != nil {
		t.Fatalf("PNG 图标应可加载：%v", err)
	}
}

func TestLoadIconRejectsUnsupportedFile(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "icon.txt")
	if err := os.WriteFile(path, []byte("not an icon"), 0644); err != nil {
		t.Fatal(err)
	}
	if _, err := LoadIcon(path); err == nil {
		t.Fatal("不支持的图标格式应失败")
	}
}
