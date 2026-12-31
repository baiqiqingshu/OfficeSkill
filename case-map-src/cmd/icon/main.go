// Command icon 将 app.ico 编译为 Go 链接器自动加载的 Windows 资源。
package main

import (
	"log"
	"os"

	"github.com/tc-hib/winres"
)

func check(err error) {
	if err != nil {
		log.Fatal(err)
	}
}

func main() {
	in, err := os.Open("app.ico")
	check(err)
	icon, err := winres.LoadICO(in)
	check(err)
	check(in.Close())

	// Wails v2.16.0 的窗口使用 winc.AppIconID，窗口类使用 IDI_APPLICATION。
	// 两个图标组共用同一套多尺寸图像。
	const appIcon, classIcon = winres.ID(3), winres.ID(32512)
	var rs winres.ResourceSet
	check(rs.SetIcon(appIcon, icon))
	group := rs.Get(winres.RT_GROUP_ICON, appIcon, winres.LCIDNeutral)
	check(rs.Set(winres.RT_GROUP_ICON, classIcon, winres.LCIDNeutral, group))

	out, err := os.Create(os.Args[1])
	check(err)
	check(rs.WriteObject(out, winres.ArchAMD64))
	check(out.Close())
}
