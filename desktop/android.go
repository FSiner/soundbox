package main

import (
	"bufio"
	"crypto/subtle"
	"fmt"
	"net/http"
	"os"
	"strings"
	"sync"
)

// 안드로이드 앱 안에서 돌 때(-android). 앱(Kotlin)이 이 엔진을 자식 프로세스로 띄우고, 같은 휴대폰의 WebView 가 화면을 연다.
// 받기 도구는 앱에 들어 있는 것(youtubedl-android 의 파이썬·yt-dlp·ffmpeg·QuickJS)을 쓰고, 그 경로는 환경 변수로 받는다.
// 휴대폰의 127.0.0.1 은 다른 앱도 열 수 있어서, 앱이 정해 준 열쇠(쿠키)가 있는 요청만 받는다.
type androidEnv struct {
	python, ytdlp, ffmpeg, qjs string
	token                      string
}

var (
	androidMode bool
	android     androidEnv
	stdoutMu    sync.Mutex
)

func loadAndroidEnv() {
	androidMode = true
	android = androidEnv{
		python: os.Getenv("NS_PYTHON"),
		ytdlp:  os.Getenv("NS_YTDLP"),
		ffmpeg: os.Getenv("NS_FFMPEG"),
		qjs:    os.Getenv("NS_QJS"),
		token:  os.Getenv("NS_TOKEN"),
	}
}

// tellApp: 앱에게 한 줄 알린다(NSREADY 포트, NSSCAN 파일 경로). 앱은 엔진의 표준 출력을 읽는다.
func tellApp(kind, value string) {
	if !androidMode {
		return
	}
	stdoutMu.Lock()
	defer stdoutMu.Unlock()
	fmt.Fprintf(os.Stdout, "%s %s\n", kind, strings.ReplaceAll(value, "\n", " "))
}

// mediaChanged: 노래 파일이 생기거나 없어지면 휴대폰의 음악 목록(미디어 저장소)에 반영되게 앱에 알린다.
func mediaChanged(path string) { tellApp("NSSCAN", path) }

// exitWithApp: 앱이 꺼지면 표준 입력이 닫힌다. 그때 엔진도 끝내서 혼자 남아 보관함을 붙잡지 않게 한다.
func exitWithApp(onExit func()) {
	go func() {
		r := bufio.NewReader(os.Stdin)
		for {
			if _, err := r.ReadString('\n'); err != nil {
				onExit()
				os.Exit(0)
			}
		}
	}()
}

// androidGuard: 앱의 WebView 가 가진 열쇠 쿠키(또는 앱이 직접 부를 때의 머리글)가 맞는 요청만 통과시킨다.
func androidGuard(next http.Handler) http.Handler {
	if android.token == "" {
		return next
	}
	want := []byte(android.token)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got := r.Header.Get("X-Soundbox-Token")
		if c, err := r.Cookie("ns_token"); err == nil && got == "" {
			got = c.Value
		}
		if subtle.ConstantTimeCompare([]byte(got), want) != 1 {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	})
}
