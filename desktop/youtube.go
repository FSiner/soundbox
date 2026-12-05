//go:build !android

package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// 유튜브가 "봇이 아닌지 확인" 하며 막을 때 쓰는 로그인 정보(쿠키).
// mode: "" 안 씀 | "browser" 브라우저에서 바로 읽음 | "file" 넣어 둔 쿠키 파일. 이 PC의 설정 폴더에만 둔다.
type Login struct {
	mu   sync.Mutex
	path string
	file string
	cfg  loginConfig
}

type loginConfig struct {
	Mode    string `json:"mode"`
	Browser string `json:"browser,omitempty"`
	At      int64  `json:"at,omitempty"`
}

var loginBrowsers = map[string]string{
	"firefox": "Firefox", "chrome": "Chrome", "edge": "Edge", "whale": "웨일", "brave": "Brave",
	"opera": "Opera", "vivaldi": "Vivaldi", "chromium": "Chromium",
}

const loginTestURL = "https://www.youtube.com/watch?v=jNQXAC9IVRw"

func loadLogin(stateDir string) *Login {
	l := &Login{path: filepath.Join(stateDir, "youtube.json"), file: filepath.Join(stateDir, "youtube-cookies.txt")}
	if b, err := os.ReadFile(l.path); err == nil {
		_ = json.Unmarshal(b, &l.cfg)
	}
	if l.cfg.Mode == "file" {
		if _, err := os.Stat(l.file); err != nil {
			l.cfg = loginConfig{}
		}
	}
	if l.cfg.Mode == "browser" && loginBrowsers[l.cfg.Browser] == "" {
		l.cfg = loginConfig{}
	}
	return l
}

func (l *Login) save() {
	b, _ := json.MarshalIndent(l.cfg, "", "  ")
	tmp := l.path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err == nil {
		_ = os.Rename(tmp, l.path)
	}
}

func (l *Login) mode() string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.cfg.Mode
}

// args: yt-dlp 에 붙일 로그인 정보.
func (l *Login) args() []string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.argsFor(l.cfg)
}

func (l *Login) argsFor(c loginConfig) []string {
	switch c.Mode {
	case "browser":
		return []string{"--cookies-from-browser", c.Browser}
	case "file":
		return []string{"--cookies", l.file}
	}
	return nil
}

func (l *Login) view() map[string]any {
	l.mu.Lock()
	defer l.mu.Unlock()
	return map[string]any{"mode": l.cfg.Mode, "browser": l.cfg.Browser, "browserName": loginBrowsers[l.cfg.Browser], "at": l.cfg.At}
}

// cookieError: 로그인 정보를 읽거나 쓰다 난 문제를 사람이 할 일로 바꾼다. 해당 없으면 "".
func cookieError(raw string) string {
	l := strings.ToLower(raw)
	switch {
	case strings.Contains(l, "could not copy") && strings.Contains(l, "cookie"):
		return "브라우저가 켜져 있어서 로그인 정보를 읽지 못했어요. 그 브라우저 창을 모두 닫고 다시 시도해 주세요."
	case strings.Contains(l, "dpapi") || (strings.Contains(l, "decrypt") && strings.Contains(l, "cookie")):
		return "이 브라우저는 보안 때문에 로그인 정보를 꺼낼 수 없어요. Firefox를 쓰거나 쿠키 파일을 넣어 주세요."
	case strings.Contains(l, "could not find") && strings.Contains(l, "cookies database"):
		return "이 브라우저를 찾지 못했어요. 설치돼 있고 한 번 이상 유튜브에 들어가 본 브라우저를 골라 주세요."
	case strings.Contains(l, "does not look like a netscape format"), strings.Contains(l, "invalid length") && strings.Contains(l, "cookie"):
		return "쿠키 파일 모양이 맞지 않아요. 확장 프로그램으로 youtube.com 쿠키를 다시 저장해 넣어 주세요."
	case strings.Contains(l, "cookies are no longer valid"):
		return "넣어 둔 유튜브 로그인 정보가 만료됐어요. 설정의 「유튜브 로그인」에서 다시 넣어 주세요."
	}
	return ""
}

// test: 로그인 정보로 짧은 영상 하나의 정보만 읽어 본다. 받지는 않는다.
func (a *App) testLogin(ctx context.Context, loginArgs []string) error {
	if !a.tools.Ready() {
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, 60*time.Second)
	defer cancel()
	args := []string{"--ignore-config", "--encoding", "utf-8", "--color", "never", "--socket-timeout", "20", "--no-warnings"}
	if a.tools.has("deno") {
		args = append(args, "--js-runtimes", "deno:"+a.tools.path("deno"))
	}
	args = append(args, loginArgs...)
	args = append(args, "--skip-download", "--no-playlist", "--print", "id", "--", loginTestURL)
	var errs []string
	ok := false
	err := a.tools.runLines(ctx, args, func(line string) {
		line = strings.TrimSpace(line)
		if line == "jNQXAC9IVRw" {
			ok = true
		} else if strings.Contains(line, "ERROR") || strings.Contains(strings.ToLower(line), "cookie") {
			errs = append(errs, line)
		}
	})
	if ok && err == nil {
		return nil
	}
	if ctx.Err() != nil {
		return errors.New("유튜브가 답하지 않아요. 인터넷 연결을 확인하고 다시 시도해 주세요.")
	}
	return errors.New(strings.Join(errs, "\n") + "\n" + errString(err))
}

func errString(err error) string {
	if err == nil {
		return ""
	}
	return err.Error()
}

func (a *App) getLogin(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, 200, a.login.view())
}

// setLogin: {"browser":"firefox"} 또는 {"cookies":"<cookies.txt 내용>"}. 먼저 시험해 보고, 읽지 못하는 정보면 저장하지 않는다.
func (a *App) setLogin(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Browser string `json:"browser"`
		Cookies string `json:"cookies"`
	}
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, "요청을 읽지 못했어요. 쿠키 파일은 1MB 까지 넣을 수 있어요.")
		return
	}
	c := loginConfig{At: nowMs()}
	var test []string
	switch {
	case in.Browser != "":
		if loginBrowsers[in.Browser] == "" {
			fail(w, 400, "지원하지 않는 브라우저예요.")
			return
		}
		c.Mode, c.Browser = "browser", in.Browser
		test = a.login.argsFor(c)
	case in.Cookies != "":
		text, err := cleanCookies(in.Cookies)
		if err != nil {
			fail(w, 400, err.Error())
			return
		}
		// 시험은 임시 파일로 하고, 통과하면 제자리로 옮긴다.
		tmp := a.login.file + ".new"
		if err := os.WriteFile(tmp, []byte(text), 0o600); err != nil {
			fail(w, 500, "쿠키 파일을 저장하지 못했어요.")
			return
		}
		defer os.Remove(tmp)
		c.Mode = "file"
		test = []string{"--cookies", tmp}
	default:
		fail(w, 400, "브라우저를 고르거나 쿠키 파일을 넣어 주세요.")
		return
	}
	msg, bad := a.checkLogin(r.Context(), test)
	if bad {
		fail(w, 400, msg)
		return
	}
	a.login.mu.Lock()
	defer a.login.mu.Unlock()
	if c.Mode == "file" {
		if err := os.Rename(test[1], a.login.file); err != nil {
			fail(w, 500, "쿠키 파일을 저장하지 못했어요.")
			return
		}
	} else {
		_ = os.Remove(a.login.file)
	}
	a.login.cfg = c
	a.login.save()
	writeJSON(w, 200, map[string]any{"login": map[string]any{"mode": c.Mode, "browser": c.Browser, "browserName": loginBrowsers[c.Browser], "at": c.At}, "warning": msg})
}

// checkLogin: 읽지 못하는 로그인 정보면 bad. 읽었는데 아직 막혀 있으면 저장은 하고 경고를 돌려준다.
func (a *App) checkLogin(ctx context.Context, loginArgs []string) (msg string, bad bool) {
	err := a.testLogin(ctx, loginArgs)
	if err == nil {
		return "", false
	}
	raw := err.Error()
	if m := cookieError(raw); m != "" {
		return m, true
	}
	if isBotCheck(raw) {
		return "로그인 정보는 넣었지만 유튜브가 아직 막고 있어요. 그 브라우저에서 유튜브에 로그인돼 있는지 확인해 주세요.", false
	}
	return "로그인 정보는 넣었지만 시험 삼아 읽어 보기가 되지 않았어요. 노래를 받아 보고 안 되면 다시 넣어 주세요.", false
}

func (a *App) clearLogin(w http.ResponseWriter, r *http.Request) {
	a.login.mu.Lock()
	a.login.cfg = loginConfig{}
	a.login.save()
	_ = os.Remove(a.login.file)
	a.login.mu.Unlock()
	writeJSON(w, 200, map[string]any{"login": a.login.view()})
}

// cleanCookies: 확장 프로그램이 저장한 cookies.txt 를 yt-dlp 가 읽는 모양으로 맞춘다. 유튜브·구글 쿠키만 남긴다.
func cleanCookies(raw string) (string, error) {
	raw = strings.TrimPrefix(raw, "\ufeff")
	var keep []string
	for _, line := range strings.Split(strings.ReplaceAll(raw, "\r\n", "\n"), "\n") {
		line = strings.TrimRight(line, "\r")
		// HttpOnly 쿠키는 #HttpOnly_ 를 앞에 붙여 저장된다. 나머지 # 줄은 설명이다.
		if line == "" || (strings.HasPrefix(line, "#") && !strings.HasPrefix(line, "#HttpOnly_")) {
			continue
		}
		f := strings.Split(line, "\t")
		if len(f) != 7 {
			continue
		}
		d := strings.ToLower(strings.TrimPrefix(f[0], "#HttpOnly_"))
		if strings.HasSuffix(d, "youtube.com") || strings.HasSuffix(d, "google.com") {
			keep = append(keep, line)
		}
	}
	if len(keep) == 0 {
		return "", errors.New("이 파일에서 유튜브 쿠키를 찾지 못했어요. 유튜브에 로그인한 창에서 youtube.com 쿠키를 저장해 넣어 주세요.")
	}
	return "# Netscape HTTP Cookie File\n" + strings.Join(keep, "\n") + "\n", nil
}
