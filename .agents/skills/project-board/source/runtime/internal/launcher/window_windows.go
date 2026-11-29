//go:build windows

package launcher

import (
	"errors"
	"net/url"
	"os"
	"os/signal"
	"path/filepath"
	"runtime"
	"syscall"
	"unsafe"

	"github.com/jchv/go-webview2"
	"github.com/jchv/go-webview2/webviewloader"
)

var ErrNoWebView2 = errors.New("未检测到 WebView2 运行时")

const externalScript = `(function(){
function ext(u){try{var a=new URL(u,location.href);if(a.protocol==='http:'||a.protocol==='https:')window.fbOpenExternal(a.href)}catch(e){}}
function hostFs(){return !!(document.fullscreenElement||document.webkitFullscreenElement||document.webkitCurrentFullScreenElement)}
function notifyHostFs(){
if(typeof window.fbSetFullscreen!=='function')return;
try{var r=window.fbSetFullscreen(hostFs());if(r&&typeof r.catch==='function')r.catch(function(){})}catch(e){}
}
document.addEventListener('fullscreenchange',notifyHostFs,true);
document.addEventListener('webkitfullscreenchange',notifyHostFs,true);
window.open=function(u){if(u)ext(u);return null};
document.addEventListener('click',function(e){
var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;if(!a||a.hasAttribute('download'))return;
var out=/^https?:$/.test(a.protocol)&&a.origin!==location.origin;
if(out||a.target==='_blank'){e.preventDefault();ext(a.href)}
},true);
document.addEventListener('submit',function(e){var f=e.target;if(f&&f.target==='_blank')e.preventDefault()},true);
})();`

var user32 = syscall.NewLazyDLL("user32.dll")

func metric(i uintptr) int {
	r, _, _ := user32.NewProc("GetSystemMetrics").Call(i)
	return int(r)
}
func prepareDPI() float64 {
	if p := user32.NewProc("SetProcessDpiAwarenessContext"); p.Find() == nil {
		p.Call(^uintptr(3))
	} else {
		user32.NewProc("SetProcessDPIAware").Call()
	}
	if p := user32.NewProc("GetDpiForSystem"); p.Find() == nil {
		if r, _, _ := p.Call(); r >= 96 {
			return float64(r) / 96
		}
	}
	return 1
}

// ---- WebView2 宿主窗口全屏（Win32）----
// WebView2 只改变 DOM fullscreen 状态，不会自动把宿主窗口铺到整个显示器。
// 前端 fullscreenchange 后通过 fbSetFullscreen 通知这里；所有窗口操作必须经 wv.Dispatch 回到 UI 线程。

type winRect struct {
	Left   int32
	Top    int32
	Right  int32
	Bottom int32
}
type winPoint struct {
	X int32
	Y int32
}
type winWindowPlacement struct {
	Length           uint32
	Flags            uint32
	ShowCmd          uint32
	PtMinPosition    winPoint
	PtMaxPosition    winPoint
	RcNormalPosition winRect
}
type winMonitorInfo struct {
	CbSize    uint32
	RcMonitor winRect
	RcWork    winRect
	DwFlags   uint32
}
type hostFullscreenState struct {
	active    bool
	maximized bool
	style     uintptr
	exStyle   uintptr
	placement winWindowPlacement
}

const (
	gwlStyle   = -16
	gwlExStyle = -20

	wsBorder      = 0x00800000
	wsCaption     = 0x00c00000
	wsThickFrame  = 0x00040000
	wsMinimizeBox = 0x00020000
	wsMaximizeBox = 0x00010000
	wsSysMenu     = 0x00080000

	wsExDlgModalFrame = 0x00000001
	wsExWindowEdge    = 0x00000100
	wsExClientEdge    = 0x00000200
	wsExStaticEdge    = 0x00020000

	swpNoSize        = 0x0001
	swpNoMove        = 0x0002
	swpNoActivate    = 0x0010
	swpFrameChanged  = 0x0020
	swpShowWindow    = 0x0040
	swpNoOwnerZOrder = 0x0200

	monitorDefaultToNearest = 2
	swShowNormal            = 1
	swShowMaximized         = 3
)

var (
	procGetWindowLongW     = user32.NewProc("GetWindowLongW")
	procGetWindowLongPtrW  = user32.NewProc("GetWindowLongPtrW")
	procSetWindowLongW     = user32.NewProc("SetWindowLongW")
	procSetWindowLongPtrW  = user32.NewProc("SetWindowLongPtrW")
	procGetWindowPlacement = user32.NewProc("GetWindowPlacement")
	procSetWindowPlacement = user32.NewProc("SetWindowPlacement")
	procMonitorFromWindow  = user32.NewProc("MonitorFromWindow")
	procGetMonitorInfoW    = user32.NewProc("GetMonitorInfoW")
	procSetWindowPos       = user32.NewProc("SetWindowPos")
	procIsZoomed           = user32.NewProc("IsZoomed")
)

func getWindowLongPtr(hwnd uintptr, index int) uintptr {
	if unsafe.Sizeof(uintptr(0)) == 8 {
		r, _, _ := procGetWindowLongPtrW.Call(hwnd, uintptr(index))
		return r
	}
	r, _, _ := procGetWindowLongW.Call(hwnd, uintptr(index))
	return r
}
func setWindowLongPtr(hwnd uintptr, index int, value uintptr) {
	if unsafe.Sizeof(uintptr(0)) == 8 {
		procSetWindowLongPtrW.Call(hwnd, uintptr(index), value)
		return
	}
	procSetWindowLongW.Call(hwnd, uintptr(index), value)
}

func currentMonitorRect(hwnd uintptr) winRect {
	mon, _, _ := procMonitorFromWindow.Call(hwnd, monitorDefaultToNearest)
	if mon != 0 {
		mi := winMonitorInfo{}
		mi.CbSize = uint32(unsafe.Sizeof(mi))
		if r, _, _ := procGetMonitorInfoW.Call(mon, uintptr(unsafe.Pointer(&mi))); r != 0 {
			return mi.RcMonitor
		}
	}
	// 极端失败时退回主显示器，避免窗口卡在不可恢复状态
	return winRect{Right: int32(metric(0)), Bottom: int32(metric(1))}
}

// setHostWindowFullscreen 只能在 WebView2 宿主窗口的 UI 线程调用。
func setHostWindowFullscreen(hwnd uintptr, enable bool, fs *hostFullscreenState) {
	if enable {
		if fs.active {
			return
		}
		wp := winWindowPlacement{}
		wp.Length = uint32(unsafe.Sizeof(wp))
		if r, _, _ := procGetWindowPlacement.Call(hwnd, uintptr(unsafe.Pointer(&wp))); r == 0 {
			return
		}
		fs.placement = wp
		fs.maximized = func() bool { r, _, _ := procIsZoomed.Call(hwnd); return r != 0 }()
		fs.style = getWindowLongPtr(hwnd, gwlStyle)
		fs.exStyle = getWindowLongPtr(hwnd, gwlExStyle)
		rc := currentMonitorRect(hwnd)

		style := fs.style &^ uintptr(wsBorder|wsCaption|wsThickFrame|wsMinimizeBox|wsMaximizeBox|wsSysMenu)
		exStyle := fs.exStyle &^ uintptr(wsExDlgModalFrame|wsExWindowEdge|wsExClientEdge|wsExStaticEdge)
		setWindowLongPtr(hwnd, gwlStyle, style)
		setWindowLongPtr(hwnd, gwlExStyle, exStyle)
		procSetWindowPos.Call(
			hwnd, ^uintptr(0), // HWND_TOPMOST
			uintptr(rc.Left), uintptr(rc.Top),
			uintptr(rc.Right-rc.Left), uintptr(rc.Bottom-rc.Top),
			swpFrameChanged|swpShowWindow|swpNoOwnerZOrder,
		)
		fs.active = true
		return
	}

	if !fs.active {
		return
	}
	setWindowLongPtr(hwnd, gwlStyle, fs.style)
	setWindowLongPtr(hwnd, gwlExStyle, fs.exStyle)
	// 先取消 topmost 并应用边框样式，再恢复原 WINDOWPLACEMENT（含普通位置与最大化状态）
	procSetWindowPos.Call(
		hwnd, ^uintptr(1), // HWND_NOTOPMOST
		0, 0, 0, 0,
		swpNoMove|swpNoSize|swpNoActivate|swpFrameChanged|swpNoOwnerZOrder,
	)
	wp := fs.placement
	wp.Length = uint32(unsafe.Sizeof(wp))
	if fs.maximized {
		wp.ShowCmd = swShowMaximized
	} else if wp.ShowCmd == swShowMaximized {
		wp.ShowCmd = swShowNormal
	}
	procSetWindowPlacement.Call(hwnd, uintptr(unsafe.Pointer(&wp)))
	fs.active = false
}

// RunWindow 打开 WebView2 原生窗口并阻塞到窗口关闭。运行时缺失返回 ErrNoWebView2。
func RunWindow(target, title, dataDir string) error {
	if v, e := webviewloader.GetInstalledVersion(); e != nil || v == "" {
		return ErrNoWebView2
	}
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	scale := prepareDPI()
	w, h := int(1440*scale), int(900*scale)
	if sw := metric(0); sw > 0 && w > sw*92/100 {
		w = sw * 92 / 100
	}
	if sh := metric(1); sh > 0 && h > sh*92/100 {
		h = sh * 92 / 100
	}
	data := filepath.Join(dataDir, "webview2")
	if e := os.MkdirAll(data, 0755); e != nil {
		return e
	}
	wv := webview2.NewWithOptions(webview2.WebViewOptions{Debug: os.Getenv("FB_DEBUG") == "1", DataPath: data, AutoFocus: true, WindowOptions: webview2.WindowOptions{Title: title, Width: uint(w), Height: uint(h), Center: true}})
	if wv == nil {
		closeOrphan()
		return ErrNoWebView2
	}
	wv.Bind("fbOpenExternal", func(u string) {
		if p, e := url.Parse(u); e == nil && (p.Scheme == "http" || p.Scheme == "https") {
			Browser(p.String())
		}
	})
	fullscreenState := &hostFullscreenState{}
	wv.Bind("fbSetFullscreen", func(enable bool) {
		// WebMessage 回调不一定运行在窗口 UI 线程；Win32 窗口样式和位置必须派发回 UI 线程修改。
		wv.Dispatch(func() { setHostWindowFullscreen(uintptr(wv.Window()), enable, fullscreenState) })
	})
	wv.Init(externalScript)
	stop := make(chan os.Signal, 1)
	done := make(chan struct{})
	signal.Notify(stop, os.Interrupt)
	defer signal.Stop(stop)
	defer close(done)
	go func() {
		select {
		case <-stop:
			wv.Destroy()
		case <-done:
		}
	}()
	wv.Navigate(target)
	user32.NewProc("SetForegroundWindow").Call(uintptr(wv.Window()))
	wv.Run()
	return nil
}
func closeOrphan() {
	class, _ := syscall.UTF16PtrFromString("webview")
	if h, _, _ := user32.NewProc("FindWindowW").Call(uintptr(unsafe.Pointer(class)), 0); h != 0 {
		user32.NewProc("DestroyWindow").Call(h)
	}
	var msg [64]byte
	user32.NewProc("PeekMessageW").Call(uintptr(unsafe.Pointer(&msg[0])), 0, 0x12, 0x12, 1)
}
