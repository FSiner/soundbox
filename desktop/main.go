// 사운드박스: 유튜브 링크를 MP3/WAV로 받아 카테고리·재생목록으로 정리해 듣는 Windows 프로그램.
// 이 실행 파일 하나가 화면(web/, 빌드된 React)을 내장하고, 127.0.0.1 에서만 열리는 작은 서버와
// WebView2 창을 띄운다. 노래·보관함은 내 PC에만 저장되고, 인터넷은 유튜브에서 받을 때만 쓴다.
// 휴대폰 연결을 켜면 같은 와이파이의 짝지은 휴대폰만 들어오는 입구가 하나 더 열린다(phone.go).
package main

import (
	"context"
	"embed"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

//go:embed all:web
var webFS embed.FS

const (
	appTitle      = "사운드박스"
	appID         = "noraeseorap"
	preferredPort = 47823
)

var appVersion = "1.6.0"

func main() {
	addr := flag.String("addr", "127.0.0.1:8090", "개발 모드에서 들을 주소")
	dataDir := flag.String("data", "", "보관함 폴더")
	toolsDir := flag.String("tools", "", "변환 도구 폴더")
	dev := flag.Bool("dev", false, "창 없이 서버만 실행 (개발용)")
	phoneHost := flag.String("phone-host", "", "휴대폰 연결이 들을 주소 (기본 0.0.0.0, 개발 모드는 127.0.0.1)")
	songsDir := flag.String("songs", "", "노래 파일 폴더 (기본: 보관함/노래)")
	androidApp := flag.Bool("android", false, "안드로이드 앱 안에서 실행 (android.go)")
	port := flag.Int("port", 0, "-android 에서 먼저 써 볼 포트")
	flag.Parse()

	if *androidApp {
		loadAndroidEnv()
	}
	paths, err := resolvePaths(*dataDir, *toolsDir, *songsDir)
	if err != nil {
		fatal("보관함 폴더를 만들지 못했어요.\n\n" + err.Error())
	}
	if !*dev || androidMode {
		if f, err := openLog(paths.State); err == nil {
			log.SetOutput(f)
			defer f.Close()
		}
	}
	log.Printf("%s %s 시작 (보관함=%s, 도구=%s)", appID, appVersion, paths.Data, paths.Tools)

	if androidMode {
		runAndroid(paths, *port)
		return
	}

	if *dev {
		app, err := newApp(paths, true)
		if err != nil {
			fatal(err.Error())
		}
		app.startPhoneIfEnabled(*phoneHost)
		log.Printf("http://%s 에서 대기 중", *addr)
		srv := &http.Server{Addr: *addr, Handler: app.handler(), ReadHeaderTimeout: 10 * time.Second}
		log.Fatal(srv.ListenAndServe())
	}

	ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", preferredPort))
	if err != nil {
		// 이미 켜져 있으면 그 창을 앞으로 가져오고 끝낸다.
		if pingExisting(preferredPort) {
			if !focusExistingWindow() {
				runWindow(fmt.Sprintf("http://127.0.0.1:%d/", preferredPort), paths)
			}
			return
		}
		ln, err = net.Listen("tcp", "127.0.0.1:0")
		if err != nil {
			fatal("프로그램을 시작하지 못했어요.\n\n" + err.Error())
		}
	}
	app, err := newApp(paths, false)
	if err != nil {
		fatal(err.Error())
	}
	app.port = ln.Addr().(*net.TCPAddr).Port
	srv := &http.Server{Handler: app.handler(), ReadHeaderTimeout: 10 * time.Second}
	go func() { _ = srv.Serve(ln) }()
	app.startPhoneIfEnabled(*phoneHost)

	runWindow(fmt.Sprintf("http://127.0.0.1:%d/", app.port), paths)

	app.shutdown()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
}

// startPhoneIfEnabled: 지난번에 휴대폰 연결을 켜 두었으면 이번에도 켠다(주소가 같아 홈 화면 아이콘이 그대로 열린다).
func (a *App) startPhoneIfEnabled(host string) {
	if host != "" {
		a.phoneHost = host
	}
	if a.phone.enabled() {
		if err := a.phoneStart(); err != nil {
			log.Printf("휴대폰 연결을 켜지 못했어요: %v", err)
		}
	}
}

func pingExisting(port int) bool {
	c := http.Client{Timeout: 1500 * time.Millisecond}
	res, err := c.Get(fmt.Sprintf("http://127.0.0.1:%d/api/health", port))
	if err != nil {
		return false
	}
	defer res.Body.Close()
	var h struct {
		App string `json:"app"`
	}
	return json.NewDecoder(res.Body).Decode(&h) == nil && h.App == appID
}

func openLog(stateDir string) (*os.File, error) {
	p := filepath.Join(stateDir, "app.log")
	if st, err := os.Stat(p); err == nil && st.Size() > 2<<20 {
		_ = os.Rename(p, p+".old")
	}
	return os.OpenFile(p, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
}

// runAndroid: 휴대폰 안에서 화면과 엔진만 띄운다. 창·휴대폰 연결은 없다. 포트는 화면 저장소(테마·재생 상태)가
// 이어지도록 늘 같은 것을 먼저 쓰고, 막혀 있으면 아무 포트나 쓴다. 준비되면 「NSREADY 포트」를 알린다.
func runAndroid(paths Paths, port int) {
	app, err := newApp(paths, false)
	if err != nil {
		fatal(err.Error())
	}
	var ln net.Listener
	if port > 0 {
		ln, err = net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", port))
	}
	if ln == nil {
		ln, err = net.Listen("tcp", "127.0.0.1:0")
	}
	if err != nil {
		fatal("엔진을 시작하지 못했어요: " + err.Error())
	}
	app.port = ln.Addr().(*net.TCPAddr).Port
	exitWithApp(app.shutdown)
	go reportBusy(app)
	srv := &http.Server{Handler: androidGuard(app.handler()), ReadHeaderTimeout: 10 * time.Second}
	tellApp("NSREADY", fmt.Sprint(app.port))
	log.Fatal(srv.Serve(ln))
}

// reportBusy: 받는 중인 곡 수가 바뀌면 앱에 알린다(NSBUSY n). 앱은 그동안 휴대폰이 잠들지 않게 하고 알림에 보여 준다.
func reportBusy(a *App) {
	last := -1
	for {
		n := 0
		for _, j := range a.jobs.snapshot() {
			if j.active() {
				n++
			}
		}
		if n != last {
			last = n
			tellApp("NSBUSY", fmt.Sprint(n))
		}
		time.Sleep(2 * time.Second)
	}
}
