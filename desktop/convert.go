package main

import (
	"context"
	"errors"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// MP3 로 바꾸기: 원본(Opus·AAC)으로 받은 곡을 인터넷 없이 ffmpeg 로 MP3 320kbps 로 바꾼다.
// 휴대폰 음악 앱이나 차에서 Opus 를 못 여는 경우를 위한 것. 하나씩 차례로 바꾸고 화면은 진행 상황을 묻는다.

type converter struct {
	mu      sync.Mutex
	queue   []string
	running bool
	total   int
	done    int
	failed  int
	current string
	lastErr string
	// 바꾸기 전 파일: 그 곡을 듣던 재생기가 끝까지 들을 수 있게 다음에 켤 때까지 임시 폴더에 둔다.
	retired map[string]string
}

func (c *converter) retiredFile(name string) (string, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	p, ok := c.retired[name]
	return p, ok
}

type convertStatus struct {
	Running bool   `json:"running"`
	Total   int    `json:"total"`
	Done    int    `json:"done"`
	Failed  int    `json:"failed"`
	Current string `json:"current"`
	Error   string `json:"error"`
}

func (c *converter) status() convertStatus {
	c.mu.Lock()
	defer c.mu.Unlock()
	return convertStatus{Running: c.running, Total: c.total, Done: c.done, Failed: c.failed, Current: c.current, Error: c.lastErr}
}

func (a *App) getConvert(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, 200, a.conv.status())
}

func (a *App) startConvert(w http.ResponseWriter, r *http.Request) {
	var in struct {
		IDs []string `json:"ids"`
	}
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, "요청을 읽지 못했어요.")
		return
	}
	if a.ffmpegBin() == "" {
		fail(w, 409, "변환 도구가 아직 없어요. 노래를 한 곡 받으면 함께 준비돼요.")
		return
	}
	var ids []string
	for _, id := range in.IDs {
		if s, ok := a.store.Song(id); ok && s.Format != "mp3" && s.Format != "wav" && s.File != "" {
			ids = append(ids, id)
		}
	}
	c := &a.conv
	c.mu.Lock()
	if !c.running {
		c.total, c.done, c.failed, c.lastErr = 0, 0, 0, ""
	}
	have := map[string]bool{c.current: true}
	for _, id := range c.queue {
		have[id] = true
	}
	added := 0
	for _, id := range ids {
		if !have[id] {
			c.queue = append(c.queue, id)
			have[id] = true
			added++
		}
	}
	c.total += added
	start := !c.running && len(c.queue) > 0
	if start {
		c.running = true
	}
	c.mu.Unlock()
	if start {
		go a.runConvert()
	}
	st := c.status()
	writeJSON(w, 200, map[string]any{"added": added, "status": st})
}

func (a *App) runConvert() {
	c := &a.conv
	for {
		c.mu.Lock()
		if len(c.queue) == 0 {
			c.running, c.current = false, ""
			c.mu.Unlock()
			return
		}
		id := c.queue[0]
		c.queue = c.queue[1:]
		c.current = id
		c.mu.Unlock()

		err := a.convertSong(id)
		c.mu.Lock()
		c.done++
		if err != nil {
			c.failed++
			c.lastErr = err.Error()
		}
		c.mu.Unlock()
	}
}

func (a *App) convertSong(id string) error {
	s, ok := a.store.Song(id)
	if !ok || s.Format == "mp3" || s.File == "" {
		return nil
	}
	bin := a.ffmpegBin()
	if bin == "" {
		return errors.New("변환 도구가 없어요.")
	}
	src := filepath.Join(a.paths.Songs, s.File)
	base := strings.TrimSuffix(s.File, filepath.Ext(s.File))
	tmp := filepath.Join(a.paths.Work, "conv_"+s.ID+".mp3")
	_ = os.MkdirAll(a.paths.Work, 0o755)
	defer os.Remove(tmp)

	args := []string{"-hide_banner", "-nostdin", "-y", "-i", src}
	cover := ""
	if s.Cover != "" {
		if p := filepath.Join(a.paths.Covers, s.Cover); statOK(p) {
			cover = p
			args = append(args, "-i", cover)
		}
	}
	args = append(args, "-map", "0:a:0", "-map_metadata", "0", "-c:a", "libmp3lame", "-b:a", "320k", "-id3v2_version", "3",
		"-metadata", "title="+s.Title, "-metadata", "artist="+s.Artist)
	if cover != "" {
		args = append(args, "-map", "1:v:0", "-c:v", "mjpeg", "-disposition:v:0", "attached_pic",
			"-metadata:s:v", "title=Album cover", "-metadata:s:v", "comment=Cover (front)")
	}
	args = append(args, tmp)

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, bin, args...)
	prepCmd(cmd)
	if out, err := cmd.CombinedOutput(); err != nil {
		lines := strings.Split(strings.TrimSpace(string(out)), "\n")
		return errors.New("'" + s.Title + "'을 바꾸지 못했어요: " + strings.TrimSpace(lines[len(lines)-1]))
	}
	dest := uniquePath(a.paths.Songs, base, ".mp3")
	if err := moveFile(tmp, dest); err != nil {
		return errors.New("'" + s.Title + "' 파일을 보관함에 두지 못했어요.")
	}
	mediaChanged(dest)
	st, _ := os.Stat(dest)
	err := a.store.Update(func(l *Library) error {
		for i := range l.Songs {
			if l.Songs[i].ID == id {
				l.Songs[i].File = filepath.Base(dest)
				l.Songs[i].Format = "mp3"
				if st != nil {
					l.Songs[i].Size = st.Size()
				}
				return nil
			}
		}
		return os.ErrNotExist
	})
	if err != nil {
		_ = os.Remove(dest)
		return errors.New("'" + s.Title + "'을 보관함에 적지 못했어요.")
	}
	// 원본 파일은 임시 폴더로 옮긴다(재생 중이면 Windows 가 잠깐 잡고 있을 수 있어 몇 번 다시 해 본다).
	old := filepath.Join(a.paths.Work, "old_"+s.ID+filepath.Ext(s.File))
	for i := 0; i < 8; i++ {
		if err := moveFile(src, old); err == nil {
			mediaChanged(src)
			a.conv.mu.Lock()
			if a.conv.retired == nil {
				a.conv.retired = map[string]string{}
			}
			a.conv.retired[s.File] = old
			a.conv.mu.Unlock()
			break
		} else if errors.Is(err, os.ErrNotExist) {
			break
		}
		time.Sleep(500 * time.Millisecond)
	}
	return nil
}

func statOK(p string) bool {
	_, err := os.Stat(p)
	return err == nil
}
