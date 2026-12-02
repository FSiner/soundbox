//go:build windows

package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"syscall"

	"golang.org/x/sys/windows"
)

const exeExt = ".exe"

func stateDir() string {
	base := os.Getenv("LOCALAPPDATA")
	if base == "" {
		base, _ = os.UserCacheDir()
	}
	return filepath.Join(base, "NoraeSeorap")
}

// 기본 보관함: 내 PC > 음악 > 사운드박스 (OneDrive 로 옮겨진 음악 폴더도 따라간다).
func defaultDataDir() string {
	music, err := windows.KnownFolderPath(windows.FOLDERID_Music, 0)
	if err != nil || music == "" {
		home, _ := os.UserHomeDir()
		music = filepath.Join(home, "Music")
	}
	dir := filepath.Join(music, appTitle)
	// 예전 이름(노래서랍)으로 쓰던 보관함이 있으면 새 이름으로 옮긴다. 옮기지 못하면 예전 폴더를 그대로 쓴다.
	old := filepath.Join(music, "노래서랍")
	if _, err := os.Stat(dir); os.IsNotExist(err) {
		if st, err := os.Stat(old); err == nil && st.IsDir() {
			if os.Rename(old, dir) != nil {
				return old
			}
		}
	}
	return dir
}

const createNoWindow = 0x08000000

// prepCmd: 콘솔 프로그램(yt-dlp·ffmpeg)을 검은 창 없이 실행한다.
func prepCmd(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: createNoWindow}
}

// killTree: yt-dlp 가 띄운 ffmpeg·deno 까지 함께 끝낸다.
func killTree(p *os.Process) {
	if p == nil {
		return
	}
	k := exec.Command("taskkill", "/T", "/F", "/PID", strconv.Itoa(p.Pid))
	prepCmd(k)
	if k.Run() != nil {
		_ = p.Kill()
	}
}

func openFolder(dir string) error { return exec.Command("explorer", dir).Start() }

func revealInFolder(path string) error {
	cmd := exec.Command("explorer")
	cmd.SysProcAttr = &syscall.SysProcAttr{CmdLine: `explorer /select,"` + path + `"`}
	return cmd.Start()
}

func openURL(u string) error {
	return exec.Command("rundll32", "url.dll,FileProtocolHandler", u).Start()
}

func hideFile(path string) {
	p, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return
	}
	if attrs, err := windows.GetFileAttributes(p); err == nil {
		_ = windows.SetFileAttributes(p, attrs|windows.FILE_ATTRIBUTE_HIDDEN)
	}
}
