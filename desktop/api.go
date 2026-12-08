package main

import (
	"errors"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"
)

var palette = []string{"#7FA7C9", "#8DB596", "#C9A3D9", "#E0A27A", "#D98C9A", "#6FB3AE", "#D6B85A", "#9AA6C9"}
var hexColor = regexp.MustCompile(`^#[0-9A-Fa-f]{6}$`)

// routes: PC 창과 휴대폰이 함께 쓰는 길 목록. PC 창은 handler(127.0.0.1 전용), 휴대폰은 phoneHandler 를 거친다.
func (a *App) routes() *http.ServeMux {
	m := http.NewServeMux()
	m.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		rm := remoteOf(r)
		writeJSON(w, 200, map[string]any{"app": appID, "version": appVersion, "dev": a.dev, "remote": rm != nil, "paired": rm == nil || rm.paired, "android": androidMode})
	})
	m.HandleFunc("GET /api/library", a.getLibrary)
	m.HandleFunc("POST /api/categories", a.createCategory)
	m.HandleFunc("PATCH /api/categories/{id}", a.updateCategory)
	m.HandleFunc("DELETE /api/categories/{id}", a.deleteCategory)
	m.HandleFunc("POST /api/playlists", a.createPlaylist)
	m.HandleFunc("PATCH /api/playlists/{id}", a.updatePlaylist)
	m.HandleFunc("POST /api/playlists/{id}/songs", a.addToPlaylist)
	m.HandleFunc("DELETE /api/playlists/{id}", a.deletePlaylist)
	m.HandleFunc("PATCH /api/songs/{id}", a.updateSong)
	m.HandleFunc("DELETE /api/songs/{id}", a.deleteSong)
	m.HandleFunc("GET /api/convert", a.getConvert)
	m.HandleFunc("POST /api/convert", a.startConvert)
	m.HandleFunc("GET /api/songs/{id}/lyrics", a.getLyrics)
	m.HandleFunc("PUT /api/songs/{id}/lyrics", a.putLyrics)
	m.HandleFunc("DELETE /api/songs/{id}/lyrics", a.deleteLyrics)
	m.HandleFunc("POST /api/songs/{id}/reveal", a.pcOnly(a.revealSong))
	m.HandleFunc("POST /api/open-folder", a.pcOnly(a.openFolder))
	m.HandleFunc("POST /api/open-url", a.pcOnly(a.openLink))
	m.HandleFunc("GET /api/listen", a.getListen)
	m.HandleFunc("GET /api/listen/year", a.getListenYear)
	m.HandleFunc("POST /api/listen", a.addListen)
	m.HandleFunc("GET /api/jobs", a.listJobs)
	m.HandleFunc("POST /api/jobs", a.createJobs)
	m.HandleFunc("POST /api/jobs/clear", a.clearJobs)
	m.HandleFunc("POST /api/jobs/resume", a.resumeJobs)
	m.HandleFunc("GET /api/youtube-login", a.pcOnly(a.getLogin))
	m.HandleFunc("POST /api/wake", a.pcOnly(a.setWake))
	m.HandleFunc("GET /api/window", a.pcOnly(a.getWindow))
	m.HandleFunc("POST /api/window", a.pcOnly(a.setWindow))
	m.HandleFunc("POST /api/youtube-login", a.pcOnly(a.setLogin))
	m.HandleFunc("DELETE /api/youtube-login", a.pcOnly(a.clearLogin))
	m.HandleFunc("POST /api/jobs/{id}/retry", a.retryJob)
	m.HandleFunc("DELETE /api/jobs/{id}", a.removeJob)
	m.HandleFunc("GET /api/tools", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, 200, a.tools.Status()) })
	m.HandleFunc("POST /api/tools/install", a.installTools)
	m.HandleFunc("POST /api/tools/update", a.updateTools)
	m.HandleFunc("POST /api/pair", a.pairDevice)
	m.HandleFunc("POST /api/unpair", a.unpairDevice)
	m.HandleFunc("GET /api/phone", a.pcOnly(a.phoneStatus))
	m.HandleFunc("POST /api/phone", a.pcOnly(a.setPhone))
	m.HandleFunc("POST /api/phone/code", a.pcOnly(a.newPhoneCode))
	m.HandleFunc("DELETE /api/phone/devices/{id}", a.pcOnly(a.removeDevice))
	m.HandleFunc("POST /api/phone/firewall", a.pcOnly(a.fixFirewall))
	m.HandleFunc("GET /media/song/{id}", a.serveSong)
	m.HandleFunc("GET /media/cover/{id}", a.serveCover)
	m.HandleFunc("GET /download/song/{id}", a.downloadSong)
	m.HandleFunc("GET /download/{kind}/{id}", a.downloadPack)
	m.HandleFunc("GET /download/{kind}", a.downloadPack)
	m.Handle("/", a.static())
	return m
}

func (a *App) handler() http.Handler { return a.guard(a.mux) }

type songView struct {
	Song
	Missing  bool `json:"missing"`
	HasCover bool `json:"hasCover"`
}

func (a *App) getLibrary(w http.ResponseWriter, r *http.Request) {
	rev := a.store.Rev() // 목록보다 먼저 읽는다: 사이에 바뀌면 다음 확인 때 한 번 더 읽을 뿐이다
	lib := a.store.Snapshot()
	songs := make([]songView, 0, len(lib.Songs))
	for _, s := range lib.Songs {
		_, err := os.Stat(filepath.Join(a.paths.Songs, s.File))
		songs = append(songs, songView{Song: s, Missing: err != nil, HasCover: s.Cover != ""})
	}
	out := map[string]any{
		"categories": lib.Categories, "songs": songs, "playlists": lib.Playlists,
		"dataDir": a.paths.Data, "songsDir": a.paths.Songs, "pcName": pcName(), "remote": false, "android": androidMode, "rev": rev,
	}
	if rm := remoteOf(r); rm != nil {
		out["remote"] = true
		out["device"] = map[string]string{"id": rm.device.ID, "name": rm.device.Name}
	}
	writeJSON(w, 200, out)
}

func cleanName(s string, max int) (string, error) {
	s = strings.Join(strings.Fields(s), " ")
	if s == "" {
		return "", errors.New("이름을 입력해 주세요.")
	}
	if utf8.RuneCountInString(s) > max {
		return "", errors.New("이름이 너무 길어요.")
	}
	return s, nil
}

func (a *App) createCategory(w http.ResponseWriter, r *http.Request) {
	var in struct{ Name, Color string }
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, "요청을 읽지 못했어요.")
		return
	}
	name, err := cleanName(in.Name, 30)
	if err != nil {
		fail(w, 400, err.Error())
		return
	}
	var out Category
	err = a.store.Update(func(l *Library) error {
		for _, c := range l.Categories {
			if sameName(c.Name, name) {
				return errors.New("같은 이름의 카테고리가 이미 있어요.")
			}
		}
		color := in.Color
		if !hexColor.MatchString(color) {
			color = palette[len(l.Categories)%len(palette)]
		}
		out = Category{ID: newID("c_"), Name: name, Color: color, CreatedAt: nowMs()}
		l.Categories = append(l.Categories, out)
		return nil
	})
	if err != nil {
		fail(w, 409, err.Error())
		return
	}
	writeJSON(w, 201, out)
}

func (a *App) updateCategory(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	var in struct{ Name, Color *string }
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, "요청을 읽지 못했어요.")
		return
	}
	err := a.store.Update(func(l *Library) error {
		for i := range l.Categories {
			c := &l.Categories[i]
			if c.ID != id {
				continue
			}
			if in.Name != nil {
				name, err := cleanName(*in.Name, 30)
				if err != nil {
					return err
				}
				for _, o := range l.Categories {
					if o.ID != id && sameName(o.Name, name) {
						return errors.New("같은 이름의 카테고리가 이미 있어요.")
					}
				}
				c.Name = name
			}
			if in.Color != nil && hexColor.MatchString(*in.Color) {
				c.Color = *in.Color
			}
			return nil
		}
		return errors.New("카테고리를 찾지 못했어요.")
	})
	if err != nil {
		fail(w, 409, err.Error())
		return
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
}

func (a *App) deleteCategory(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	err := a.store.Update(func(l *Library) error {
		cats := l.Categories[:0]
		for _, c := range l.Categories {
			if c.ID != id {
				cats = append(cats, c)
			}
		}
		l.Categories = cats
		for i := range l.Songs {
			if l.Songs[i].CategoryID == id {
				l.Songs[i].CategoryID = ""
			}
		}
		return nil
	})
	if err != nil {
		fail(w, 500, err.Error())
		return
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
}

func (a *App) createPlaylist(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Name    string
		SongIDs []string `json:"songIds"`
	}
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, "요청을 읽지 못했어요.")
		return
	}
	name, err := cleanName(in.Name, 40)
	if err != nil {
		fail(w, 400, err.Error())
		return
	}
	var out Playlist
	err = a.store.Update(func(l *Library) error {
		for _, p := range l.Playlists {
			if sameName(p.Name, name) {
				return errors.New("같은 이름의 재생목록이 이미 있어요.")
			}
		}
		out = Playlist{ID: newID("p_"), Name: name, SongIDs: existingSongs(l, in.SongIDs, nil), CreatedAt: nowMs()}
		l.Playlists = append(l.Playlists, out)
		return nil
	})
	if err != nil {
		fail(w, 409, err.Error())
		return
	}
	writeJSON(w, 201, out)
}

// existingSongs 는 보관함에 있는 곡만, 중복 없이 남긴다.
func existingSongs(l *Library, ids []string, already []string) []string {
	have := map[string]bool{}
	for _, s := range l.Songs {
		have[s.ID] = true
	}
	seen := map[string]bool{}
	for _, id := range already {
		seen[id] = true
	}
	out := []string{}
	for _, id := range ids {
		if have[id] && !seen[id] {
			seen[id] = true
			out = append(out, id)
		}
	}
	return out
}

func (a *App) updatePlaylist(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	var in struct {
		Name    *string
		SongIDs *[]string `json:"songIds"`
	}
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, "요청을 읽지 못했어요.")
		return
	}
	err := a.store.Update(func(l *Library) error {
		for i := range l.Playlists {
			p := &l.Playlists[i]
			if p.ID != id {
				continue
			}
			if in.Name != nil {
				name, err := cleanName(*in.Name, 40)
				if err != nil {
					return err
				}
				for _, o := range l.Playlists {
					if o.ID != id && sameName(o.Name, name) {
						return errors.New("같은 이름의 재생목록이 이미 있어요.")
					}
				}
				p.Name = name
			}
			if in.SongIDs != nil {
				p.SongIDs = existingSongs(l, *in.SongIDs, nil)
			}
			return nil
		}
		return errors.New("재생목록을 찾지 못했어요.")
	})
	if err != nil {
		fail(w, 409, err.Error())
		return
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
}

func (a *App) addToPlaylist(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	var in struct {
		SongIDs []string `json:"songIds"`
	}
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, "요청을 읽지 못했어요.")
		return
	}
	added := 0
	err := a.store.Update(func(l *Library) error {
		for i := range l.Playlists {
			p := &l.Playlists[i]
			if p.ID == id {
				more := existingSongs(l, in.SongIDs, p.SongIDs)
				added = len(more)
				p.SongIDs = append(p.SongIDs, more...)
				return nil
			}
		}
		return errors.New("재생목록을 찾지 못했어요.")
	})
	if err != nil {
		fail(w, 404, err.Error())
		return
	}
	writeJSON(w, 200, map[string]int{"added": added})
}

func (a *App) deletePlaylist(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	_ = a.store.Update(func(l *Library) error {
		ps := l.Playlists[:0]
		for _, p := range l.Playlists {
			if p.ID != id {
				ps = append(ps, p)
			}
		}
		l.Playlists = ps
		return nil
	})
	writeJSON(w, 200, map[string]bool{"ok": true})
}

func (a *App) updateSong(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	var in struct {
		Title, Artist, CategoryID *string
	}
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, "요청을 읽지 못했어요.")
		return
	}
	if in.CategoryID != nil && !a.store.CategoryExists(*in.CategoryID) {
		fail(w, 404, "카테고리를 찾지 못했어요.")
		return
	}
	err := a.store.Update(func(l *Library) error {
		for i := range l.Songs {
			s := &l.Songs[i]
			if s.ID != id {
				continue
			}
			if in.Title != nil {
				t, err := cleanName(*in.Title, 200)
				if err != nil {
					return errors.New("제목을 입력해 주세요.")
				}
				s.Title = t
			}
			if in.Artist != nil {
				s.Artist = strings.Join(strings.Fields(*in.Artist), " ")
			}
			if in.CategoryID != nil {
				s.CategoryID = *in.CategoryID
			}
			return nil
		}
		return errors.New("노래를 찾지 못했어요.")
	})
	if err != nil {
		fail(w, 400, err.Error())
		return
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
}

func (a *App) deleteSong(w http.ResponseWriter, r *http.Request) {
	s, ok := a.store.Song(r.PathValue("id"))
	if !ok {
		writeJSON(w, 200, map[string]bool{"ok": true})
		return
	}
	// 재생이 막 끝난 파일은 Windows가 잠깐 잡고 있을 수 있어 몇 번 다시 시도한다.
	if s.File != "" {
		var err error
		for i := 0; i < 8; i++ {
			err = os.Remove(filepath.Join(a.paths.Songs, s.File))
			if err == nil {
				mediaChanged(filepath.Join(a.paths.Songs, s.File))
			}
			if err == nil || errors.Is(err, os.ErrNotExist) {
				err = nil
				break
			}
			time.Sleep(250 * time.Millisecond)
		}
		if err != nil {
			fail(w, 409, "파일이 사용 중이라 지우지 못했어요. 재생을 멈추고 다시 시도해 주세요.")
			return
		}
	}
	if s.Cover != "" {
		_ = os.Remove(filepath.Join(a.paths.Covers, s.Cover))
	}
	_ = os.Remove(a.lyricsPath(s.ID))
	_ = a.store.Update(func(l *Library) error {
		songs := l.Songs[:0]
		for _, x := range l.Songs {
			if x.ID != s.ID {
				songs = append(songs, x)
			}
		}
		l.Songs = songs
		for i := range l.Playlists {
			ids := l.Playlists[i].SongIDs[:0]
			for _, x := range l.Playlists[i].SongIDs {
				if x != s.ID {
					ids = append(ids, x)
				}
			}
			l.Playlists[i].SongIDs = ids
		}
		return nil
	})
	writeJSON(w, 200, map[string]bool{"ok": true})
}

func (a *App) revealSong(w http.ResponseWriter, r *http.Request) {
	s, ok := a.store.Song(r.PathValue("id"))
	if !ok {
		fail(w, 404, "노래를 찾지 못했어요.")
		return
	}
	p := filepath.Join(a.paths.Songs, s.File)
	if _, err := os.Stat(p); err != nil {
		_ = openFolder(a.paths.Songs)
	} else {
		_ = revealInFolder(p)
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
}

func (a *App) openFolder(w http.ResponseWriter, r *http.Request) {
	if err := openFolder(a.paths.Songs); err != nil {
		fail(w, 500, "폴더를 열지 못했어요.")
		return
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
}

func (a *App) openLink(w http.ResponseWriter, r *http.Request) {
	var in struct{ URL string }
	_ = readJSON(r, &in)
	u, err := url.Parse(in.URL)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") {
		fail(w, 400, "열 수 없는 주소예요.")
		return
	}
	_ = openURL(u.String())
	writeJSON(w, 200, map[string]bool{"ok": true})
}

func (a *App) serveSong(w http.ResponseWriter, r *http.Request) {
	s, ok := a.store.Song(r.PathValue("id"))
	if !ok {
		http.NotFound(w, r)
		return
	}
	// 듣는 도중 MP3 로 바뀐 곡은 재생기가 처음 열었던 파일(f)을 끝까지 준다.
	if f := r.URL.Query().Get("f"); f != "" && f != s.File {
		if p, ok := a.conv.retiredFile(f); ok {
			a.serveFile(w, r, p, "no-cache")
			return
		}
	}
	a.serveFile(w, r, filepath.Join(a.paths.Songs, s.File), "no-cache")
}

func (a *App) serveCover(w http.ResponseWriter, r *http.Request) {
	s, ok := a.store.Song(r.PathValue("id"))
	if !ok || s.Cover == "" {
		http.NotFound(w, r)
		return
	}
	a.serveFile(w, r, filepath.Join(a.paths.Covers, s.Cover), "max-age=86400")
}

func (a *App) serveFile(w http.ResponseWriter, r *http.Request, p, cache string) {
	f, err := os.Open(p)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", cache)
	http.ServeContent(w, r, filepath.Base(p), st.ModTime(), f)
}
