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
