//go:build !windows

package main

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
)

// Windows 가 아닌 곳(개발·미리보기)에서는 창 없이 서버만 돈다.
const exeExt = ""

func stateDir() string {
	if d := os.Getenv("NS_STATE"); d != "" {
		return d
	}
	base, err := os.UserCacheDir()
	if err != nil {
		base = os.TempDir()
	}
	return filepath.Join(base, "noraeseorap")
}

func defaultDataDir() string { return filepath.Join(stateDir(), "library") }

func prepCmd(cmd *exec.Cmd) { cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true} }

func killTree(p *os.Process) {
	if p != nil {
		_ = syscall.Kill(-p.Pid, syscall.SIGKILL)
	}
}

func openFolder(dir string) error      { return exec.Command("xdg-open", dir).Start() }
func revealInFolder(path string) error { return openFolder(filepath.Dir(path)) }
func openURL(u string) error           { return exec.Command("xdg-open", u).Start() }
func hideFile(string)                  {}
func focusExistingWindow() bool        { return false }
func runWindow(url string, _ Paths)    { println("사운드박스: " + url); select {} }
func fatal(msg string)                 { println(msg); os.Exit(1) }

const canFixFirewall = false

func allowFirewall() error {
	return errors.New("방화벽 허용은 Windows에서만 할 수 있어요.")
}
func keepAwake() {}

// 개발·미리보기에는 창이 없다: 작은 창은 화면 모양만 바뀐다.
var devMini bool

func windowSupported() bool               { return false }
func windowIsMini() bool                  { return devMini }
func setWindowMini(on bool, style string) { devMini = on }
func wakeWindow()                         {}
