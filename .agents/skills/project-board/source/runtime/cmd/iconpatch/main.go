package main

import (
	"flag"
	"fmt"
	"os"

	"projectboard/internal/peres"
)

func main() {
	exe := flag.String("exe", "", "待写入图标的 Windows exe")
	icon := flag.String("icon", "", ".ico/.png/.jpg 图标文件")
	out := flag.String("out", "", "输出 exe")
	flag.Parse()
	if *exe == "" || *icon == "" || *out == "" {
		fmt.Fprintln(os.Stderr, "用法：iconpatch --exe input.exe --icon icon.ico --out output.exe")
		os.Exit(2)
	}
	if err := peres.PatchFile(*exe, *out, *icon); err != nil {
		fmt.Fprintln(os.Stderr, "错误："+err.Error())
		os.Exit(1)
	}
}
