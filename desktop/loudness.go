package main

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"time"
)

// 곡마다 소리 크기(LUFS)를 ffmpeg 로 한 번 재서 보관함에 적어 둔다.
// 화면은 이 값으로 곡마다 소리 크기를 비슷하게 맞춘다. 받은 직후와 프로그램을 켤 때 안 잰 곡을 하나씩 잰다.

var lufsRe = regexp.MustCompile(`I:\s+(-?[0-9.]+) LUFS`)

func (a *App) ffmpegBin() string {
	if androidMode {
		return android.ffmpeg
	}
	if a.tools.has("ffmpeg") {
		return a.tools.path("ffmpeg")
	}
	if a.dev {
		if p, err := exec.LookPath("ffmpeg"); err == nil {
			return p
		}
	}
	return ""
}

func measureLoudness(bin, file string) (float64, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, bin, "-hide_banner", "-nostats", "-nostdin", "-i", file, "-map", "0:a:0", "-af", "ebur128=framelog=quiet", "-f", "null", "-")
	prepCmd(cmd)
	out, err := cmd.CombinedOutput()
	m := lufsRe.FindAllSubmatch(out, -1)
	if len(m) == 0 {
		if err == nil {
			err = os.ErrInvalid
		}
		return 0, err
	}
	return strconv.ParseFloat(string(m[len(m)-1][1]), 64)
}

func (a *App) kickLoudness() {
	select {
	case a.loudKick <- struct{}{}:
	default:
	}
}

func (a *App) startLoudness() {
	a.loudKick = make(chan struct{}, 1)
	go func() {
		time.Sleep(3 * time.Second)
		for range a.loudKick {
			a.measurePending()
		}
	}()
	a.kickLoudness()
}

type loudResult struct {
	id   string
	v    float64
	fail bool
}

func (a *App) measurePending() {
	bin := a.ffmpegBin()
	if bin == "" {
		return
	}
	var done []loudResult
	flush := func() {
		if len(done) == 0 {
			return
		}
		res := done
		done = nil
		_ = a.store.Update(func(l *Library) error {
			for _, r := range res {
				for i := range l.Songs {
					if l.Songs[i].ID != r.id {
						continue
					}
					if r.fail {
						l.Songs[i].LoudFail = true
					} else {
						v := r.v
						l.Songs[i].Loudness = &v
					}
				}
			}
			return nil
		})
	}
	tried := map[string]bool{}
	last := time.Now()
	for {
		var next *Song
		for _, s := range a.store.Snapshot().Songs {
			if s.Loudness == nil && !s.LoudFail && !tried[s.ID] {
				s := s
				next = &s
				break
			}
		}
		if next == nil {
			break
		}
		tried[next.ID] = true
		file := filepath.Join(a.paths.Songs, next.File)
		if _, err := os.Stat(file); err != nil {
			continue // 파일이 없어진 곡은 다음에 다시
		}
		v, err := measureLoudness(bin, file)
		done = append(done, loudResult{next.ID, v, err != nil})
		// 보관함이 자주 바뀌면 화면이 그때마다 다시 읽으니 몇 곡씩 모아 적는다.
		if len(done) >= 10 || time.Since(last) > 8*time.Second {
			flush()
			last = time.Now()
		}
		time.Sleep(150 * time.Millisecond)
	}
	flush()
}
