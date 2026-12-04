//go:build windows

package main

import (
	"log"
	"reflect"
	"syscall"
	"unsafe"

	webview2 "github.com/jchv/go-webview2"
	"golang.org/x/sys/windows"
)

// 위 바를 Windows 의 진짜 제목 줄로 만든다: WebView2 의 app-region 기능(ICoreWebView2Settings9.IsNonClientRegionSupportEnabled,
// 런타임 1.0.2420.47 이상)을 켜면, 화면에서 `app-region: drag` 로 표시한 곳을 Windows 가 제목 줄로 여겨 마우스·펜·터치 끌기,
// 스냅, 두 번 눌러 최대화, 오른쪽 눌러 창 메뉴를 그대로 해 준다. go-webview2 가 이 설정을 드러내지 않아 COM 으로 직접 부른다.
var iidSettings9 = windows.GUID{Data1: 0x0528a73b, Data2: 0xe92d, Data3: 0x49f4, Data4: [8]byte{0x92, 0x7a, 0xe5, 0x47, 0xdd, 0xda, 0xa3, 0x7d}}

// comMethod: COM 객체 p 의 가상 함수 표에서 i 번째 함수.
func comMethod(p uintptr, i int) uintptr {
	obj := *(**[64]uintptr)(unsafe.Pointer(&p))
	vtbl := *(**[64]uintptr)(unsafe.Pointer(&obj[0]))
	return vtbl[i]
}

// unexported: 구조체의 숨은 필드 값을 꺼낸다(go-webview2 의 브라우저 객체에 닿으려고).
func unexported(v reflect.Value, name string) (reflect.Value, bool) {
	for v.Kind() == reflect.Ptr || v.Kind() == reflect.Interface {
		if v.IsNil() {
			return reflect.Value{}, false
		}
		v = v.Elem()
	}
	if v.Kind() != reflect.Struct {
		return reflect.Value{}, false
	}
	f := v.FieldByName(name)
	if !f.IsValid() || !f.CanAddr() {
		return reflect.Value{}, false
	}
	return reflect.NewAt(f.Type(), unsafe.Pointer(f.UnsafeAddr())).Elem(), true
}

func enableNativeDrag(wv webview2.WebView) (ok bool) {
	defer func() {
		if r := recover(); r != nil {
			log.Printf("제목 줄 끌기 설정 실패: %v", r)
			ok = false
		}
	}()
	b, found := unexported(reflect.ValueOf(wv), "browser")
	if !found {
		return false
	}
	core, found := unexported(b, "webview")
	if !found || core.Kind() != reflect.Ptr || core.IsNil() {
		return false
	}
	cw := core.Pointer()
	var settings uintptr
	if hr, _, _ := syscall.SyscallN(comMethod(cw, 3), cw, uintptr(unsafe.Pointer(&settings))); hr != 0 || settings == 0 { // get_Settings
		return false
	}
	defer syscall.SyscallN(comMethod(settings, 2), settings) // Release
	var s9 uintptr
	if hr, _, _ := syscall.SyscallN(comMethod(settings, 0), settings, uintptr(unsafe.Pointer(&iidSettings9)), uintptr(unsafe.Pointer(&s9))); hr != 0 || s9 == 0 {
		log.Printf("WebView2 런타임이 오래돼 제목 줄 끌기를 못 씀: 예전 방식으로")
		return false
	}
	defer syscall.SyscallN(comMethod(s9, 2), s9)
	// S펜·터치로 화면 전체가 확대되거나(두 손가락) 옆으로 밀어 이전 화면으로 넘어가지 않게.
	_, _, _ = syscall.SyscallN(comMethod(s9, 30), s9, 0) // put_IsPinchZoomEnabled(FALSE)
	_, _, _ = syscall.SyscallN(comMethod(s9, 32), s9, 0) // put_IsSwipeNavigationEnabled(FALSE)
	hr, _, _ := syscall.SyscallN(comMethod(s9, 38), s9, 1) // put_IsNonClientRegionSupportEnabled(TRUE)
	return hr == 0
}
