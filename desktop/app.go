package main

import (
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"mime"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
)

type App struct {
	paths     Paths
	dev       bool
	port      int
	store     *Store
	tools     *Tools
	jobs      *Jobs
	phone     *Phone
	login     *Login
	wake      *Wake
	listen    *Listening
	conv      converter
	phoneHost string
	mux       *http.ServeMux
	loudKick  chan struct{}
}

func newApp(paths Paths, dev bool) (*App, error) {
	store, err := openStore(filepath.Join(paths.Data, "library.json"))
	if err != nil {
		return nil, err
	}
	// 지난번에 받다 만 임시 파일은 정리한다.
	if entries, err := os.ReadDir(paths.Work); err == nil {
		for _, e := range entries {
			_ = os.RemoveAll(filepath.Join(paths.Work, e.Name()))
		}
	}
	// Windows 레지스트리의 MIME 값이 틀린 PC가 있어 화면 파일 형식은 직접 정한다.
	for ext, typ := range map[string]string{
		".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".html": "text/html; charset=utf-8",
		".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/json", ".png": "image/png",
		".jpg": "image/jpeg", ".ico": "image/x-icon", ".mp3": "audio/mpeg", ".wav": "audio/wav",
		".opus": "audio/ogg", ".ogg": "audio/ogg", ".m4a": "audio/mp4", ".aac": "audio/aac", ".webm": "audio/webm",
		".webmanifest": "application/manifest+json",
	} {
		_ = mime.AddExtensionType(ext, typ)
	}
	a := &App{paths: paths, dev: dev, store: store, phoneHost: "0.0.0.0"}
	if dev {
		a.phoneHost = "127.0.0.1"
	}
	a.tools = newTools(paths.Tools)
	a.login = loadLogin(paths.State)
	a.wake = newWake()
	a.listen = loadListening(paths.Data)
	a.tools.extra = a.login.args
	a.jobs = newJobs(a)
	a.phone = loadPhone(paths.State)
	a.mux = a.routes()
	a.startLoudness()
	return a, nil
}

func (a *App) shutdown() {
	a.jobs.stopAll()
	a.phoneStop()
	a.phone.flush()
}

// guard: 다른 웹사이트가 이 PC의 사운드박스에 몰래 요청하지 못하게 막는다.
func (a *App) guard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !a.dev && a.port != 0 {
			h := r.Host
			if h != fmt.Sprintf("127.0.0.1:%d", a.port) && h != fmt.Sprintf("localhost:%d", a.port) {
				http.Error(w, "forbidden", http.StatusForbidden)
				return
			}
		}
		if strings.HasPrefix(r.URL.Path, "/api/") && r.Method != http.MethodGet && r.Header.Get("X-Noraeseorap") != "1" {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (a *App) static() http.Handler {
	sub, _ := fs.Sub(webFS, "web")
	files := http.FileServerFS(sub)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
		if p != "" && p != "index.html" {
			if st, err := fs.Stat(sub, p); err == nil && !st.IsDir() {
				if strings.HasPrefix(p, "assets/") {
					w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
				}
				files.ServeHTTP(w, r)
				return
			}
		}
		w.Header().Set("Cache-Control", "no-cache")
		b, err := fs.ReadFile(sub, "index.html")
		if err != nil {
			http.Error(w, "화면 파일이 없어요", http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write(b)
	})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func fail(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func readJSON(r *http.Request, v any) error {
	b, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if err != nil {
		return err
	}
	if len(b) == 0 {
		return nil
	}
	return json.Unmarshal(b, v)
}
