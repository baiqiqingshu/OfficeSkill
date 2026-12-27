package main

import (
	"context"
	"net/url"
	"runtime"
	"strings"
	"unsafe"

	"golang.org/x/sys/windows"
)

var trayUser = windows.NewLazySystemDLL("user32.dll")

// Native WNDCLASSW, MSG and NOTIFYICONDATAW layouts.
type trayClass struct {
	style                   uint32
	proc                    uintptr
	classExtra, windowExtra int32
	instance, icon, cursor  uintptr
	background              uintptr
	menuName, className     *uint16
}

type trayMessage struct {
	window         uintptr
	message        uint32
	wParam, lParam uintptr
	time           uint32
	x, y           int32
	private        uint32
}

type trayIcon struct {
	size               uint32
	window             uintptr
	id, flags, message uint32
	icon               uintptr
	tip                [128]uint16
	state, stateMask   uint32
	info               [256]uint16
	version            uint32
	title              [64]uint16
	infoFlags          uint32
	guid               windows.GUID
	balloonIcon        uintptr
}

func trayText(s string) *uint16 {
	p, _ := windows.UTF16PtrFromString(strings.ReplaceAll(s, "\x00", ""))
	return p
}

func runTray(ctx context.Context, origin string, cat *catalog, stop context.CancelFunc) {
	if ctx.Err() != nil {
		return
	}
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()

	const (
		trayEvent = 0x8001 // WM_APP + 1
		wmClose   = 0x0010
	)
	user := trayUser.NewProc
	notify := windows.NewLazySystemDLL("shell32.dll").NewProc("Shell_NotifyIconW")
	instance, _, _ := windows.NewLazySystemDLL("kernel32.dll").NewProc("GetModuleHandleW").Call(0)
	// iconpatch embeds RT_GROUP_ICON #1. LoadIconW returns a shared icon.
	icon, _, _ := user("LoadIconW").Call(instance, 1)
	if icon == 0 {
		icon, _, _ = user("LoadIconW").Call(0, 32512) // IDI_APPLICATION for unpatched builds
	}
	data := trayIcon{id: 1, flags: 7, message: trayEvent, icon: icon} // NIF_MESSAGE | NIF_ICON | NIF_TIP
	data.size = uint32(unsafe.Sizeof(data))
	tip, _ := windows.UTF16FromString("AI 伴学")
	copy(data.tip[:], tip)
	taskbarCreated, _, _ := user("RegisterWindowMessageW").Call(uintptr(unsafe.Pointer(trayText("TaskbarCreated"))))
	defProc := user("DefWindowProcW")
	var menuOpen bool
	proc := windows.NewCallback(func(hwnd, msg, wp, lp uintptr) uintptr {
		switch {
		case msg == wmClose:
			if menuOpen {
				user("EndMenu").Call()
			}
			user("PostQuitMessage").Call(0)
		case msg == trayEvent && !menuOpen && ctx.Err() == nil:
			switch lp {
			case 0x0202: // WM_LBUTTONUP
				go openBrowser(origin)
			case 0x0205: // WM_RBUTTONUP
				menuOpen = true
				target := trayMenu(hwnd, origin, cat, stop)
				menuOpen = false
				if target != "" && ctx.Err() == nil {
					go openBrowser(target)
				}
			}
		case taskbarCreated != 0 && msg == taskbarCreated && data.window != 0:
			notify.Call(0, uintptr(unsafe.Pointer(&data))) // Explorer restarted
		default:
			result, _, _ := defProc.Call(hwnd, msg, wp, lp)
			return result
		}
		return 0
	})
	class := trayClass{proc: proc, instance: instance, className: trayText("AIStudyTray")}
	atom, _, _ := user("RegisterClassW").Call(uintptr(unsafe.Pointer(&class)))
	if atom == 0 {
		return
	}
	defer user("UnregisterClassW").Call(atom, instance)
	// A hidden top-level window receives TaskbarCreated broadcasts.
	hwnd, _, _ := user("CreateWindowExW").Call(0, atom, 0, 0, 0, 0, 0, 0, 0, 0, instance, 0)
	if hwnd == 0 {
		return
	}
	defer user("DestroyWindow").Call(hwnd)
	data.window = hwnd
	notify.Call(0, uintptr(unsafe.Pointer(&data)))       // NIM_ADD
	defer notify.Call(2, uintptr(unsafe.Pointer(&data))) // NIM_DELETE
	cancel := context.AfterFunc(ctx, func() {
		user("PostMessageW").Call(hwnd, wmClose, 0, 0)
	})
	defer cancel()

	get, dispatch := user("GetMessageW"), user("DispatchMessageW")
	var msg trayMessage
	for {
		result, _, _ := get.Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0)
		if int32(result) <= 0 {
			return
		}
		dispatch.Call(uintptr(unsafe.Pointer(&msg)))
	}
}

func trayMenu(hwnd uintptr, origin string, cat *catalog, stop context.CancelFunc) string {
	user := trayUser.NewProc
	menu, _, _ := user("CreatePopupMenu").Call()
	if menu == 0 {
		return ""
	}
	defer user("DestroyMenu").Call(menu)
	appendItem := user("AppendMenuW")
	add := func(id uintptr, text string) {
		label := trayText(strings.ReplaceAll(text, "&", "&&"))
		appendItem.Call(menu, 0, id, uintptr(unsafe.Pointer(label)))
	}
	const home, exit, firstLibrary = 1, 2, 3
	add(home, "打开主页")
	libs := cat.list()
	if len(libs) > 0 {
		appendItem.Call(menu, 0x800, 0, 0) // MF_SEPARATOR
		nameCount := make(map[string]int, len(libs))
		for _, lib := range libs {
			nameCount[lib.Name]++
		}
		for i, lib := range libs {
			label := lib.Name
			if nameCount[lib.Name] > 1 {
				label += " — " + lib.Path
			}
			add(firstLibrary+uintptr(i), label)
		}
	}
	appendItem.Call(menu, 0x800, 0, 0)
	add(exit, "退出 AI 伴学")

	var point struct{ x, y int32 }
	user("GetCursorPos").Call(uintptr(unsafe.Pointer(&point)))
	user("SetForegroundWindow").Call(hwnd)
	// TPM_RETURNCMD | TPM_NONOTIFY | TPM_RIGHTBUTTON
	id, _, _ := user("TrackPopupMenu").Call(menu, 0x182, uintptr(point.x), uintptr(point.y), 0, hwnd, 0)
	user("PostMessageW").Call(hwnd, 0, 0, 0) // WM_NULL dismisses the popup cleanly
	switch {
	case id == home:
		return origin
	case id == exit:
		stop()
	case id >= firstLibrary && id-firstLibrary < uintptr(len(libs)):
		lib := libs[id-firstLibrary]
		return origin + "/?kb=" + url.QueryEscape(lib.ID)
	}
	return ""
}
