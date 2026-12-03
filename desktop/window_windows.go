//go:build windows

package main

import (
	"log"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
	"unsafe"

	webview2 "github.com/jchv/go-webview2"
	"github.com/jchv/go-webview2/webviewloader"
	"golang.org/x/sys/windows"
)

var (
	user32                  = windows.NewLazySystemDLL("user32.dll")
	procSetDpiAwarenessCtx  = user32.NewProc("SetProcessDpiAwarenessContext")
	procGetDpiForSystem     = user32.NewProc("GetDpiForSystem")
	procGetSystemMetrics    = user32.NewProc("GetSystemMetrics")
	procMessageBoxW         = user32.NewProc("MessageBoxW")
	procFindWindowW         = user32.NewProc("FindWindowW")
	procShowWindow          = user32.NewProc("ShowWindow")
	procIsIconic            = user32.NewProc("IsIconic")
	procSetForegroundWindow = user32.NewProc("SetForegroundWindow")
	procGetWindowRect       = user32.NewProc("GetWindowRect")
	procGetClientRect       = user32.NewProc("GetClientRect")
	procSetWindowPos        = user32.NewProc("SetWindowPos")
	procIsZoomed            = user32.NewProc("IsZoomed")
	procMonitorFromWindow   = user32.NewProc("MonitorFromWindow")
	procGetMonitorInfoW     = user32.NewProc("GetMonitorInfoW")
	procGetWindowLongPtrW   = user32.NewProc("GetWindowLongPtrW")
	procSetWindowLongPtrW   = user32.NewProc("SetWindowLongPtrW")
	procReleaseCapture      = user32.NewProc("ReleaseCapture")
	procPostMessageW        = user32.NewProc("PostMessageW")
	procCallWindowProcW     = user32.NewProc("CallWindowProcW")
	procGetCursorPos        = user32.NewProc("GetCursorPos")
	procGetAsyncKeyState    = user32.NewProc("GetAsyncKeyState")
	procGetDpiForWindow     = user32.NewProc("GetDpiForWindow")
	procGetMetricsForDpi    = user32.NewProc("GetSystemMetricsForDpi")

	dwmapi                    = windows.NewLazySystemDLL("dwmapi.dll")
	procDwmSetWindowAttribute = dwmapi.NewProc("DwmSetWindowAttribute")
	procDwmFlush              = dwmapi.NewProc("DwmFlush")
)

const (
	gwlStyle         = ^uintptr(15) // GWL_STYLE (-16)
	gwlpWndProc      = ^uintptr(3)  // GWLP_WNDPROC (-4)
	wmSize           = 0x0005
	wmClose          = 0x0010
	wmNCCalcSize     = 0x0083
	wmSysCommand     = 0x0112
	scMinimize       = 0xF020
	scMaximize       = 0xF030
	scRestore        = 0xF120
	swpNoZOrder      = 0x0004
	wsCaption        = 0x00C00000
	wsThickFrame     = 0x00040000
	wsMaximizeBox    = 0x00010000
	swpFrameChanged  = 0x0020
	wmNCLButtonDown  = 0x00A1
	dwmaDarkMode     = 20
	dwmaCorner       = 33
	dwmaBorderColor  = 34
	dwmaCaptionColor = 35
	dwmaTextColor    = 36
	dwmColorNone     = 0xFFFFFFFE
)

// 창 테두리·제목 줄 색. 화면 테마가 바뀔 때마다 화면이 알려 준다(0x00BBGGRR).
type frameColors struct {
	caption, text, border uint32
	dark, set             bool
}

var frame frameColors

type winRect struct{ L, T, R, B int32 }

type monitorInfo struct {
	cbSize    uint32
	rcMonitor winRect
	rcWork    winRect
	dwFlags   uint32
}

const (
	hwndTopmost   = ^uintptr(0) // HWND_TOPMOST (-1)
	hwndNoTopmost = ^uintptr(1) // HWND_NOTOPMOST (-2)
	swpNoActivate = 0x0010
	swpShowWindow = 0x0040
	swpNoMove     = 0x0002
	swpNoSize     = 0x0001
)

// 지금 떠 있는 창. 작은 창 전환과 알람 깨우기에서 쓴다. 창의 일은 모두 창 스레드(Dispatch)에서 한다.
var (
	winMu     sync.Mutex
	mainView  webview2.WebView
	miniOn    bool
	fullRect  winRect
	miniSize  = map[string][2]int32{} // 모양마다 이번에 켜 있는 동안 사용자가 맞춘 작은 창 크기
	miniStyle string                  // 지금 작은 창 모양: classic(기본) | turntable
	penStop   chan struct{}           // 펜·터치로 끄는 중이면 닫아서 멈춘다
	penHint   [2]int32                // 화면이 본 펜 이동량(예비)
	lastMax   bool                    // 화면에 마지막으로 알린 최대화 여부
)

func onUI(f func()) {
	winMu.Lock()
	wv := mainView
	winMu.Unlock()
	if wv == nil {
		return
	}
	done := make(chan struct{})
	wv.Dispatch(func() {
		defer close(done)
		f()
	})
	select {
	case <-done:
	case <-time.After(3 * time.Second):
	}
}

func windowSupported() bool {
	winMu.Lock()
	defer winMu.Unlock()
	return mainView != nil
}

func windowIsMini() bool {
	winMu.Lock()
	defer winMu.Unlock()
	return miniOn
}

func dwmSet(hwnd uintptr, attr uintptr, v uint32) {
	if procDwmSetWindowAttribute.Find() != nil {
		return
	}
	_, _, _ = procDwmSetWindowAttribute.Call(hwnd, attr, uintptr(unsafe.Pointer(&v)), 4)
}

// paintFrame: 큰 창은 제목 줄·테두리를 화면 바탕색에 맞추고(Windows 10 은 밝게/어둡게만), 작은 창은 테두리 없이 둥근 모서리만.
func paintFrame(hwnd uintptr, mini bool) {
	winMu.Lock()
	f := frame
	winMu.Unlock()
	if !f.set {
		return
	}
	dark := uint32(0)
	if f.dark || mini {
		dark = 1
	}
	dwmSet(hwnd, dwmaDarkMode, dark)
	if mini {
		dwmSet(hwnd, dwmaBorderColor, dwmColorNone)
		dwmSet(hwnd, dwmaCorner, 2)
		return
	}
	dwmSet(hwnd, dwmaCorner, 0)
	dwmSet(hwnd, dwmaCaptionColor, f.caption)
	dwmSet(hwnd, dwmaTextColor, f.text)
	dwmSet(hwnd, dwmaBorderColor, f.border)
}

func colorRef(hex string) (uint32, bool) {
	hex = strings.TrimPrefix(strings.TrimSpace(hex), "#")
	if len(hex) != 6 {
		return 0, false
	}
	v, err := strconv.ParseUint(hex, 16, 32)
	if err != nil {
		return 0, false
	}
	r, g, b := uint32(v>>16)&0xff, uint32(v>>8)&0xff, uint32(v)&0xff
	return b<<16 | g<<8 | r, true
}

// setFrameless: 작은 창 모양. 앱이 제목 줄을 그리는 중이면 크기 테두리는 그대로 두어 가장자리로 크기를 바꿀 수 있게 하고,
// 최대화 단추만 떼어 화면 위로 끌어도 꽉 차지 않게 한다. 제목 줄을 못 숨긴 창이면 제목 줄·테두리를 모두 뗀다.
func setFrameless(hwnd uintptr, on bool) {
	bits := uintptr(wsMaximizeBox)
	if origWndProc == 0 {
		bits = wsCaption | wsThickFrame
	}
	st, _, _ := procGetWindowLongPtrW.Call(hwnd, gwlStyle)
	if on {
		st &^= bits
	} else {
		st |= bits
	}
	_, _, _ = procSetWindowLongPtrW.Call(hwnd, gwlStyle, st)
}

// bindWindow: 화면에서 부르는 창 기능. 부름은 창 스레드에서 바로 돈다(onUI 를 쓰면 안 된다).
func bindWindow(wv webview2.WebView) {
	_ = wv.Bind("nsWindowTheme", func(caption, text, border string, dark bool) {
		c, ok1 := colorRef(caption)
		t, ok2 := colorRef(text)
		b, ok3 := colorRef(border)
		if !ok1 || !ok2 || !ok3 {
			return
		}
		winMu.Lock()
		frame = frameColors{caption: c, text: t, border: b, dark: dark, set: true}
		mini := miniOn
		winMu.Unlock()
		paintFrame(uintptr(wv.Window()), mini)
	})
	// 화면이 그린 제목 줄의 최소화·최대화·닫기. 창 메시지로 보내 Windows 의 원래 움직임(애니메이션·스냅)을 그대로 쓴다.
	_ = wv.Bind("nsWindowCmd", func(cmd string) bool {
		hwnd := uintptr(wv.Window())
		zoomed, _, _ := procIsZoomed.Call(hwnd)
		switch cmd {
		case "min":
			_, _, _ = procPostMessageW.Call(hwnd, wmSysCommand, scMinimize, 0)
		case "max":
			if zoomed != 0 {
				_, _, _ = procPostMessageW.Call(hwnd, wmSysCommand, scRestore, 0)
			} else {
				_, _, _ = procPostMessageW.Call(hwnd, wmSysCommand, scMaximize, 0)
			}
			return zoomed == 0
		case "close":
			_, _, _ = procPostMessageW.Call(hwnd, wmClose, 0, 0)
		}
		return zoomed != 0
	})
	_ = wv.Bind("nsWindowState", func() bool {
		z, _, _ := procIsZoomed.Call(uintptr(wv.Window()))
		return z != 0
	})
	_ = wv.Bind("nsWindowPenStart", func(hit int, rx, oy float64) { penBegin(uintptr(wv.Window()), hit, rx, oy) })
	_ = wv.Bind("nsWindowPenEnd", func() { penEnd() })
	_ = wv.Bind("nsWindowPenHint", func(dx, dy int) {
		winMu.Lock()
		penHint = [2]int32{int32(dx), int32(dy)}
		winMu.Unlock()
	})
	// 테두리 없는 작은 창을 끌어 옮기거나(2 = 제목 줄) 가장자리로 크기를 바꾼다(10~17).
	_ = wv.Bind("nsWindowDrag", func(hit int) {
		if hit != 2 && (hit < 10 || hit > 17) {
			return
		}
		hwnd := uintptr(wv.Window())
		_, _, _ = procReleaseCapture.Call()
		_, _, _ = procPostMessageW.Call(hwnd, wmNCLButtonDown, uintptr(hit), 0)
	})
}

// 앱이 제목 줄을 직접 그린다: 창 틀의 윗부분(제목 줄)만 화면 영역으로 돌리고, 양옆·아래 크기 테두리, 그림자, 스냅은 Windows 것을 그대로 둔다.
var origWndProc uintptr

func frameInset(hwnd uintptr) int32 {
	if procGetDpiForWindow.Find() != nil || procGetMetricsForDpi.Find() != nil {
		return int32(scaled(8))
	}
	dpi, _, _ := procGetDpiForWindow.Call(hwnd)
	f, _, _ := procGetMetricsForDpi.Call(33, dpi)   // SM_CYSIZEFRAME
	pad, _, _ := procGetMetricsForDpi.Call(92, dpi) // SM_CXPADDEDBORDER
	return int32(f + pad)
}

func asRect(p uintptr) *winRect { return *(**winRect)(unsafe.Pointer(&p)) }

func frameProc(hwnd, msg, wp, lp uintptr) uintptr {
	switch msg {
	case wmNCCalcSize:
		if wp != 0 {
			rc := asRect(lp)
			top := rc.T
			r, _, _ := procCallWindowProcW.Call(origWndProc, hwnd, msg, wp, lp)
			rc.T = top
			// 최대화하면 창이 화면 밖으로 틀 두께만큼 나간다: 그만큼 안으로 들인다.
			if z, _, _ := procIsZoomed.Call(hwnd); z != 0 {
				rc.T += frameInset(hwnd)
			}
			return r
		}
	case wmSize:
		r, _, _ := procCallWindowProcW.Call(origWndProc, hwnd, msg, wp, lp)
		// 크기를 바꾸는 동안 WM_SIZE 는 1초에 수십 번 온다. 화면에는 최대화 여부가 바뀔 때만 알린다.
		if wp == 1 { // SIZE_MINIMIZED
			return r
		}
		max := wp == 2 // SIZE_MAXIMIZED
		winMu.Lock()
		wv := mainView
		changed := max != lastMax
		lastMax = max
		winMu.Unlock()
		if wv != nil && changed {
			wv.Eval(`window.dispatchEvent(new CustomEvent("ns:window-state",{detail:{max:` + strconv.FormatBool(max) + `}}))`)
		}
		return r
	}
	r, _, _ := procCallWindowProcW.Call(origWndProc, hwnd, msg, wp, lp)
	return r
}

func useAppTitleBar(hwnd uintptr) {
	prev, _, _ := procGetWindowLongPtrW.Call(hwnd, gwlpWndProc)
	if prev == 0 {
		return
	}
	origWndProc = prev
	if r, _, _ := procSetWindowLongPtrW.Call(hwnd, gwlpWndProc, windows.NewCallback(frameProc)); r == 0 {
		return
	}
	_, _, _ = procSetWindowPos.Call(hwnd, 0, 0, 0, 0, 0, swpNoMove|swpNoSize|swpNoZOrder|swpNoActivate|swpFrameChanged)
}

// 펜·터치로 끌 때: Windows 의 끌기(마우스 단추를 보고 움직인다)는 펜에서 바로 끝나 버린다. 그래서 펜을 대고 있는 동안
// 화면 합성 주기(DwmFlush)마다 펜 끝 위치(커서)를 직접 읽어 창을 옮기거나 늘린다. 화면을 거치지 않아 늦거나 튀지 않는다.
// hit 은 2 = 옮기기, 10~17 = 가장자리(왼·오·위·왼위·오위·아래·왼아래·오아래). 펜을 떼면 화면이 nsWindowPenEnd 를 부른다.
type point struct{ X, Y int32 }

func cursorPos() point {
	var pt point
	_, _, _ = procGetCursorPos.Call(uintptr(unsafe.Pointer(&pt)))
	return pt
}

func penBegin(hwnd uintptr, hit int, rx, oy float64) {
	penEnd()
	if z, _, _ := procIsZoomed.Call(hwnd); z != 0 {
		if hit != 2 {
			return
		}
		// 최대화된 창을 끌면 원래 크기로 돌리고, 누른 자리가 펜 밑에 오게 놓는다.
		pt := cursorPos()
		_, _, _ = procShowWindow.Call(hwnd, 9)
		var r winRect
		_, _, _ = procGetWindowRect.Call(hwnd, uintptr(unsafe.Pointer(&r)))
		x := pt.X - int32(float64(r.R-r.L)*rx)
		y := pt.Y - int32(oy)
		_, _, _ = procSetWindowPos.Call(hwnd, 0, uintptr(int(x)), uintptr(int(y)), 0, 0, swpNoSize|swpNoZOrder|swpNoActivate)
	}
	var r winRect
	_, _, _ = procGetWindowRect.Call(hwnd, uintptr(unsafe.Pointer(&r)))
	stop := make(chan struct{})
	winMu.Lock()
	penStop = stop
	penHint = [2]int32{}
	minW, minH := int32(scaled(860)), int32(scaled(560))
	if miniOn {
		_, _, mw, mh := miniDims(miniStyle)
		var cr winRect
		_, _, _ = procGetClientRect.Call(hwnd, uintptr(unsafe.Pointer(&cr)))
		minW = int32(scaled(mw)) + (r.R - r.L) - (cr.R - cr.L)
		minH = int32(scaled(mh)) + (r.B - r.T) - (cr.B - cr.T)
	}
	winMu.Unlock()
	go penTrack(hwnd, hit, r, cursorPos(), [2]int32{minW, minH}, buttonDown(), stop)
}

func penEnd() {
	winMu.Lock()
	if penStop != nil {
		close(penStop)
		penStop = nil
	}
	winMu.Unlock()
}

// buttonDown: 펜 끝이 왼쪽 단추로 바뀌어 들어오는 기기면 지금 눌려 있는지. 처음에 눌려 있던 기기에서만 뗌을 알아차리는 데 쓴다.
func buttonDown() bool {
	if procGetAsyncKeyState.Find() != nil {
		return false
	}
	v, _, _ := procGetAsyncKeyState.Call(0x01) // VK_LBUTTON
	return v&0x8000 != 0
}

func windowRect(hwnd uintptr) winRect {
	var r winRect
	_, _, _ = procGetWindowRect.Call(hwnd, uintptr(unsafe.Pointer(&r)))
	return r
}

// penTrack: 펜을 대고 있는 동안 창을 따라 움직인다. 이렇게 멈춘다:
//   - 화면이 뗌을 알릴 때(nsWindowPenEnd),
//   - 처음에 눌려 있던 단추가 떨어졌을 때(화면이 뗌을 놓쳐도 펜을 뗀 뒤 떠 있는 펜을 창이 따라 내려가지 않게),
//   - 창이 우리가 놓은 자리에서 다른 까닭으로 옮겨졌을 때(Windows 가 같은 끌기를 직접 하고 있으면 둘이 다투지 않게),
//   - 30초가 지났을 때.
// 크기 바꾸기는 1초에 30번까지만 한다: 화면이 새 크기로 다시 그리는 동안 창이 멈춰 「응답 없음」이 되지 않게.
func penTrack(hwnd uintptr, hit int, from winRect, start point, min [2]int32, btn bool, stop chan struct{}) {
	deadline := time.Now().Add(30 * time.Second)
	last := start
	cursorMoves := false
	var lastHint [2]int32
	placed := from
	var lastSize time.Time
	pending := false
	var want [2]int32
	for time.Now().Before(deadline) {
		select {
		case <-stop:
			return
		default:
		}
		if procDwmFlush.Find() != nil {
			time.Sleep(8 * time.Millisecond)
		} else if hr, _, _ := procDwmFlush.Call(); hr != 0 {
			time.Sleep(8 * time.Millisecond)
		}
		if btn && !buttonDown() {
			return
		}
		if windowRect(hwnd) != placed {
			return
		}
		c := cursorPos()
		moved := false
		if c != last {
			last, cursorMoves = c, true
			want, moved = [2]int32{c.X - start.X, c.Y - start.Y}, true
		} else if !cursorMoves {
			// 펜이 커서를 움직이지 않는 기기면 화면이 보낸 이동량으로 대신 옮긴다.
			winMu.Lock()
			h := penHint
			winMu.Unlock()
			if h != lastHint {
				lastHint = h
				want, moved = h, true
			}
		}
		if moved {
			pending = true
		}
		if !pending {
			continue
		}
		if hit != 2 && time.Since(lastSize) < 33*time.Millisecond {
			continue
		}
		pending, lastSize = false, time.Now()
		penApply(hwnd, hit, from, want[0], want[1], min)
		placed = windowRect(hwnd)
	}
}

func penApply(hwnd uintptr, hit int, r winRect, dx, dy int32, min [2]int32) {
	const flags = swpNoZOrder | swpNoActivate
	if hit == 2 {
		_, _, _ = procSetWindowPos.Call(hwnd, 0, uintptr(int(r.L+dx)), uintptr(int(r.T+dy)), 0, 0, flags|swpNoSize)
		return
	}
	left := hit == 10 || hit == 13 || hit == 16
	right := hit == 11 || hit == 14 || hit == 17
	top := hit == 12 || hit == 13 || hit == 14
	bottom := hit == 15 || hit == 16 || hit == 17
	switch {
	case left:
		r.L += dx
	case right:
		r.R += dx
	}
	switch {
	case top:
		r.T += dy
	case bottom:
		r.B += dy
	}
	minW, minH := min[0], min[1]
	if r.R-r.L < minW {
		if left {
			r.L = r.R - minW
		} else {
			r.R = r.L + minW
		}
	}
	if r.B-r.T < minH {
		if top {
			r.T = r.B - minH
		} else {
			r.B = r.T + minH
		}
	}
	_, _, _ = procSetWindowPos.Call(hwnd, 0, uintptr(int(r.L)), uintptr(int(r.T)), uintptr(int(r.R-r.L)), uintptr(int(r.B-r.T)), flags)
}

// 작은 창 모양별 처음 크기(화면 영역)와 가장 작은 크기.
func miniDims(style string) (w, h, minW, minH int) {
	if style == "turntable" {
		return 320, 420, 240, 250
	}
	return 380, 148, 260, 110
}

// setMiniMin: 작은 창의 가장 작은 크기(화면 영역 기준, 보이지 않는 테두리 두께를 더해 창 크기로). go-webview2 의 SetSize 는
// 최대화 단추를 다시 붙여 버리므로 바로 다시 뗀다(붙어 있으면 화면 위로 끌거나 두 번 누를 때 작은 창이 꽉 찬다).
func setMiniMin(wv webview2.WebView, hwnd uintptr, minW, minH int) {
	var wr, cr winRect
	_, _, _ = procGetWindowRect.Call(hwnd, uintptr(unsafe.Pointer(&wr)))
	_, _, _ = procGetClientRect.Call(hwnd, uintptr(unsafe.Pointer(&cr)))
	wv.SetSize(scaled(minW)+int((wr.R-wr.L)-(cr.R-cr.L)), scaled(minH)+int((wr.B-wr.T)-(cr.B-cr.T)), webview2.HintMin)
	setFrameless(hwnd, true)
}

// setWindowMini: 작은 창이면 모양에 맞는 크기(기본 380x148, 턴테이블 320x420, 또는 지난번에 맞춘 크기)로 줄여
// 그 화면의 오른쪽 아래 구석에 늘 위로 띄운다. 작은 창인 채로 모양만 바꾸면 오른쪽 아래 모서리를 그대로 두고 크기만 바꾼다.
// 돌아오면 원래 자리·크기로.
func setWindowMini(on bool, style string) {
	if style != "turntable" {
		style = "classic"
	}
	onUI(func() {
		winMu.Lock()
		wv, was, oldStyle := mainView, miniOn, miniStyle
		winMu.Unlock()
		hwnd := uintptr(wv.Window())
		if on && was && style != oldStyle {
			var cur, cc winRect
			_, _, _ = procGetWindowRect.Call(hwnd, uintptr(unsafe.Pointer(&cur)))
			_, _, _ = procGetClientRect.Call(hwnd, uintptr(unsafe.Pointer(&cc)))
			dw, dh, minW, minH := miniDims(style)
			w := scaled(dw) + int((cur.R-cur.L)-(cc.R-cc.L))
			h := scaled(dh) + int((cur.B-cur.T)-(cc.B-cc.T))
			winMu.Lock()
			miniSize[oldStyle] = [2]int32{cur.R - cur.L, cur.B - cur.T}
			if s, ok := miniSize[style]; ok {
				w, h = int(s[0]), int(s[1])
			}
			miniStyle = style
			winMu.Unlock()
			setMiniMin(wv, hwnd, minW, minH)
			_, _, _ = procSetWindowPos.Call(hwnd, hwndTopmost, uintptr(int(cur.R)-w), uintptr(int(cur.B)-h), uintptr(w), uintptr(h), swpShowWindow)
			return
		}
		if on == was {
			return
		}
		if on {
			if r, _, _ := procIsZoomed.Call(hwnd); r != 0 {
				_, _, _ = procShowWindow.Call(hwnd, 9)
			}
			if r, _, _ := procIsIconic.Call(hwnd); r != 0 {
				_, _, _ = procShowWindow.Call(hwnd, 9)
			}
			var wr winRect
			_, _, _ = procGetWindowRect.Call(hwnd, uintptr(unsafe.Pointer(&wr)))
			setFrameless(hwnd, true)
			paintFrame(hwnd, true)
			_, _, _ = procSetWindowPos.Call(hwnd, 0, 0, 0, 0, 0, swpNoMove|swpNoSize|swpNoZOrder|swpNoActivate|swpFrameChanged)
			// 화면 영역이 모양의 크기가 되게: 보이지 않는 크기 테두리 두께를 더한다.
			var ow, oc winRect
			_, _, _ = procGetWindowRect.Call(hwnd, uintptr(unsafe.Pointer(&ow)))
			_, _, _ = procGetClientRect.Call(hwnd, uintptr(unsafe.Pointer(&oc)))
			dw, dh, minW, minH := miniDims(style)
			w := scaled(dw) + int((ow.R-ow.L)-(oc.R-oc.L))
			h := scaled(dh) + int((ow.B-ow.T)-(oc.B-oc.T))
			winMu.Lock()
			if s, ok := miniSize[style]; ok {
				w, h = int(s[0]), int(s[1])
			}
			miniStyle = style
			winMu.Unlock()
			mi := monitorInfo{cbSize: uint32(unsafe.Sizeof(monitorInfo{}))}
			mon, _, _ := procMonitorFromWindow.Call(hwnd, 2)
			_, _, _ = procGetMonitorInfoW.Call(mon, uintptr(unsafe.Pointer(&mi)))
			x := int(mi.rcWork.R) - w - scaled(16)
			y := int(mi.rcWork.B) - h - scaled(16)
			winMu.Lock()
			fullRect, miniOn = wr, true
			winMu.Unlock()
			setMiniMin(wv, hwnd, minW, minH)
			_, _, _ = procSetWindowPos.Call(hwnd, hwndTopmost, uintptr(x), uintptr(y), uintptr(w), uintptr(h), swpShowWindow|swpFrameChanged)
			return
		}
		var mr winRect
		_, _, _ = procGetWindowRect.Call(hwnd, uintptr(unsafe.Pointer(&mr)))
		winMu.Lock()
		r := fullRect
		miniOn = false
		miniSize[miniStyle] = [2]int32{mr.R - mr.L, mr.B - mr.T}
		winMu.Unlock()
		wv.SetSize(scaled(860), scaled(560), webview2.HintMin)
		setFrameless(hwnd, false)
		paintFrame(hwnd, false)
		_, _, _ = procSetWindowPos.Call(hwnd, hwndNoTopmost, uintptr(int(r.L)), uintptr(int(r.T)), uintptr(int(r.R-r.L)), uintptr(int(r.B-r.T)), swpShowWindow|swpFrameChanged)
	})
}

// wakeWindow: 알람 시각. 창을 펴서 맨 앞으로 가져오고 화면에 바로 알린다.
func wakeWindow() {
	onUI(func() {
		winMu.Lock()
		wv, mini := mainView, miniOn
		winMu.Unlock()
		hwnd := uintptr(wv.Window())
		if r, _, _ := procIsIconic.Call(hwnd); r != 0 {
			_, _, _ = procShowWindow.Call(hwnd, 9)
		}
		// 다른 프로그램 뒤에 있어도 보이게: 잠깐 늘 위로 올렸다가 내린다.
		_, _, _ = procSetWindowPos.Call(hwnd, hwndTopmost, 0, 0, 0, 0, swpNoMove|swpNoSize|swpShowWindow)
		if !mini {
			_, _, _ = procSetWindowPos.Call(hwnd, hwndNoTopmost, 0, 0, 0, 0, swpNoMove|swpNoSize|swpShowWindow|swpNoActivate)
		}
		_, _, _ = procSetForegroundWindow.Call(hwnd)
		wv.Eval(`window.dispatchEvent(new Event("ns:alarm-tick"))`)
	})
}

func init() {
	// 고해상도 화면에서 글자가 흐릿하지 않게: 창을 만들기 전에 DPI 인식을 켠다 (PER_MONITOR_AWARE_V2 = -4).
	if procSetDpiAwarenessCtx.Find() == nil {
		_, _, _ = procSetDpiAwarenessCtx.Call(^uintptr(3))
	}
}

func scaled(px int) int {
	dpi := 96
	if procGetDpiForSystem.Find() == nil {
		if r, _, _ := procGetDpiForSystem.Call(); r > 0 {
			dpi = int(r)
		}
	}
	return px * dpi / 96
}

func runWindow(url string, paths Paths) {
	if v, err := webviewloader.GetInstalledVersion(); err != nil || v == "" {
		log.Printf("WebView2 런타임 없음(%v): 기본 브라우저로 연다", err)
		browserFallback(url)
		return
	}
	sw, _, _ := procGetSystemMetrics.Call(0)
	sh, _, _ := procGetSystemMetrics.Call(1)
	w, h := scaled(1280), scaled(820)
	if max := int(sw) * 92 / 100; w > max {
		w = max
	}
	if max := int(sh) * 88 / 100; h > max {
		h = max
	}
	// 알람이 손대지 않아도 소리를 내고, 창이 가려져 있어도 시계가 제때 돌게 한다.
	args := os.Getenv("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS")
	for _, f := range []string{"--autoplay-policy=no-user-gesture-required", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"} {
		if !strings.Contains(args, f) {
			args = strings.TrimSpace(args + " " + f)
		}
	}
	_ = os.Setenv("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", args)
	wv := webview2.NewWithOptions(webview2.WebViewOptions{
		Debug:     true, // 마우스 오른쪽 메뉴(붙여넣기 등)를 쓸 수 있게 둔다.
		AutoFocus: true,
		DataPath:  paths.WebView,
		WindowOptions: webview2.WindowOptions{
			Title: appTitle, Width: uint(w), Height: uint(h), IconId: 1, Center: true,
		},
	})
	if wv == nil {
		log.Printf("WebView2 창을 만들지 못함: 기본 브라우저로 연다")
		browserFallback(url)
		return
	}
	defer wv.Destroy()
	wv.SetSize(scaled(860), scaled(560), webview2.HintMin)
	winMu.Lock()
	mainView = wv
	winMu.Unlock()
	defer func() {
		winMu.Lock()
		mainView = nil
		winMu.Unlock()
	}()
	bindWindow(wv)
	if enableNativeDrag(wv) {
		wv.Init("window.nsNativeDrag = true;")
	}
	useAppTitleBar(uintptr(wv.Window()))
	wv.Navigate(url)
	wv.Run()
}

func browserFallback(url string) {
	_ = openURL(url)
	messageBox("사운드박스를 기본 브라우저에서 열었어요.\n\n이 알림의 [확인]을 누르면 프로그램이 종료돼요.\n전용 창으로 쓰려면 Microsoft Edge WebView2 런타임을 설치해 주세요.", 0x40)
}

func focusExistingWindow() bool {
	cls, _ := windows.UTF16PtrFromString("webview")
	title, _ := windows.UTF16PtrFromString(appTitle)
	h, _, _ := procFindWindowW.Call(uintptr(unsafe.Pointer(cls)), uintptr(unsafe.Pointer(title)))
	if h == 0 {
		return false
	}
	if r, _, _ := procIsIconic.Call(h); r != 0 {
		_, _, _ = procShowWindow.Call(h, 9) // SW_RESTORE
	}
	_, _, _ = procSetForegroundWindow.Call(h)
	return true
}

func messageBox(text string, flags uintptr) {
	t, _ := windows.UTF16PtrFromString(text)
	c, _ := windows.UTF16PtrFromString(appTitle)
	_, _, _ = procMessageBoxW.Call(0, uintptr(unsafe.Pointer(t)), uintptr(unsafe.Pointer(c)), flags)
}

func fatal(msg string) {
	log.Print(msg)
	messageBox(msg, 0x10)
	os.Exit(1)
}
