package main

import (
	"encoding/json"
	"os"
	"path/filepath"
)

// Paths: 보관함(노래·표지·library.json)은 사용자가 찾기 쉬운 곳에, 도구와 창 데이터는 앱 전용 폴더에 둔다.
type Paths struct {
	Data    string // 보관함 폴더
	Songs   string // 보관함/노래 : MP3·WAV 파일
	Covers  string // 보관함/.covers : 표지 이미지
	Work    string // 보관함/.work : 받는 중인 임시 파일
	Tools   string // yt-dlp, ffmpeg, deno
	State   string // 설정·로그
	WebView string // WebView2 창 데이터
}

type config struct {
	DataDir string `json:"dataDir,omitempty"`
}

func resolvePaths(dataOverride, toolsOverride, songsOverride string) (Paths, error) {
	var p Paths
	p.State = stateDir()
	if err := os.MkdirAll(p.State, 0o755); err != nil {
		return p, err
	}
	p.Tools = toolsOverride
	if p.Tools == "" {
		p.Tools = filepath.Join(p.State, "tools")
	}
	p.WebView = filepath.Join(p.State, "WebView2")

	p.Data = dataOverride
	if p.Data == "" {
		var c config
		if b, err := os.ReadFile(filepath.Join(p.State, "config.json")); err == nil {
			_ = json.Unmarshal(b, &c)
		}
		p.Data = c.DataDir
	}
	if p.Data == "" {
		p.Data = defaultDataDir()
	}
	p.Songs = filepath.Join(p.Data, "노래")
	if songsOverride != "" {
		p.Songs = songsOverride
	}
	p.Covers = filepath.Join(p.Data, ".covers")
	p.Work = filepath.Join(p.Data, ".work")
	for _, d := range []string{p.Tools, p.Songs, p.Covers, p.Work} {
		if err := os.MkdirAll(d, 0o755); err != nil {
			return p, err
		}
	}
	hideFile(p.Covers)
	hideFile(p.Work)
	return p, nil
}
