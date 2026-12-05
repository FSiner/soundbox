package main

import (
	"encoding/json"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
)

// 곡마다 가사를 보관함/.lyrics/<곡>.json 에 둔다. 가사는 화면이 LRCLIB 에서 찾아 여기에 맡긴다
// (휴대폰 엔진은 인터넷 이름 찾기가 불안해서 화면이 직접 묻는다). 한 번 맡긴 가사는 인터넷 없이 보인다.
// 엔진은 내용을 해석하지 않고 그대로 보관만 한다.

var songIDRe = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)

func (a *App) lyricsPath(id string) string {
	return filepath.Join(a.paths.Data, ".lyrics", id+".json")
}

func (a *App) songExists(id string) bool {
	for _, s := range a.store.Snapshot().Songs {
		if s.ID == id {
			return true
		}
	}
	return false
}

func (a *App) getLyrics(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !songIDRe.MatchString(id) {
		fail(w, 404, "노래를 찾지 못했어요.")
		return
	}
	b, err := os.ReadFile(a.lyricsPath(id))
	if err != nil || !json.Valid(b) {
		writeJSON(w, 200, map[string]any{"status": "unknown"})
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(b)
}

func (a *App) putLyrics(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !songIDRe.MatchString(id) || !a.songExists(id) {
		fail(w, 404, "노래를 찾지 못했어요.")
		return
	}
	b, err := io.ReadAll(io.LimitReader(r.Body, 512<<10+1))
	if err != nil || len(b) > 512<<10 {
		fail(w, 413, "가사가 너무 길어요.")
		return
	}
	var doc map[string]any
	if json.Unmarshal(b, &doc) != nil || doc["status"] == nil {
		fail(w, 400, "가사를 읽지 못했어요.")
		return
	}
	p := a.lyricsPath(id)
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		fail(w, 500, "가사를 저장하지 못했어요.")
		return
	}
	tmp := p + ".tmp"
	if err := os.WriteFile(tmp, b, 0o644); err != nil {
		fail(w, 500, "가사를 저장하지 못했어요.")
		return
	}
	if err := replaceFile(tmp, p); err != nil {
		_ = os.Remove(tmp)
		fail(w, 500, "가사를 저장하지 못했어요.")
		return
	}
	writeJSON(w, 200, doc)
}

func (a *App) deleteLyrics(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if songIDRe.MatchString(id) {
		_ = os.Remove(a.lyricsPath(id))
	}
	writeJSON(w, 200, map[string]any{"status": "unknown"})
}
