//go:build windows

package main

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"unsafe"

	"golang.org/x/sys/windows"
)

const canFixFirewall = true

var (
	procSetThreadExecutionState = windows.NewLazySystemDLL("kernel32.dll").NewProc("SetThreadExecutionState")
	procShellExecuteExW         = windows.NewLazySystemDLL("shell32.dll").NewProc("ShellExecuteExW")
)

// keepAwake: 절전 대기 시간을 처음부터 다시 세게 한다(ES_SYSTEM_REQUIRED). 화면은 꺼져도 된다.
func keepAwake() { _, _, _ = procSetThreadExecutionState.Call(0x00000001) }

type shellExecuteInfo struct {
	cbSize       uint32
	fMask        uint32
	hwnd         uintptr
	lpVerb       *uint16
	lpFile       *uint16
	lpParameters *uint16
	lpDirectory  *uint16
	nShow        int32
	hInstApp     uintptr
	lpIDList     uintptr
	lpClass      *uint16
	hkeyClass    uintptr
	dwHotKey     uint32
	hIcon        uintptr
	hProcess     windows.Handle
}

// allowFirewall: 방화벽 허락 창에서 '취소'를 눌러 막혔거나 공용 네트워크만 막힌 경우를 고친다.
// 이 프로그램에 걸린 규칙을 지우고 '들어오는 연결 허용' 규칙 하나를 새로 만든다. Windows가 관리자 허락을 묻는다.
func allowFirewall() error {
	exe, err := os.Executable()
	if err != nil {
		return errors.New("프로그램 위치를 찾지 못했어요.")
	}
	if p, err := filepath.EvalSymlinks(exe); err == nil {
		exe = p
	}
	cmd := os.Getenv("ComSpec")
	if cmd == "" {
		cmd = "cmd.exe"
	}
	args := fmt.Sprintf(`/c netsh advfirewall firewall delete rule name=all program="%[1]s" & netsh advfirewall firewall add rule name="NoraeSeorap phone" dir=in action=allow program="%[1]s" enable=yes profile=any protocol=TCP`, exe)
	verb, _ := windows.UTF16PtrFromString("runas")
	file, _ := windows.UTF16PtrFromString(cmd)
	params, _ := windows.UTF16PtrFromString(args)
	info := shellExecuteInfo{fMask: 0x40 | 0x100, lpVerb: verb, lpFile: file, lpParameters: params} // NOCLOSEPROCESS | NOASYNC, 창 숨김
	info.cbSize = uint32(unsafe.Sizeof(info))
	if r, _, e := procShellExecuteExW.Call(uintptr(unsafe.Pointer(&info))); r == 0 {
		if errors.Is(e, windows.ERROR_CANCELLED) {
			return errors.New("Windows 허락 창에서 취소했어요. 다시 눌러 「예」를 골라 주세요.")
		}
		return errors.New("방화벽 설정을 바꾸지 못했어요.")
	}
	if info.hProcess == 0 {
		return nil
	}
	defer windows.CloseHandle(info.hProcess)
	if ev, _ := windows.WaitForSingleObject(info.hProcess, 60000); ev != windows.WAIT_OBJECT_0 {
		return errors.New("방화벽 설정이 아직 끝나지 않았어요. 잠시 뒤 휴대폰에서 다시 열어 보세요.")
	}
	var code uint32
	if windows.GetExitCodeProcess(info.hProcess, &code) == nil && code != 0 {
		return errors.New("방화벽 설정을 바꾸지 못했어요. 관리자 계정으로 다시 시도해 주세요.")
	}
	return nil
}
