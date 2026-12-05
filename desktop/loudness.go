package main

import (
	"context"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"time"
)

// 곡마다 소리 크기(LUFS)를 ffmpeg 로 한 번 재서 보관함에 적어 둔다.
// 화면은 이 값으로 곡마다 소리 크기를 비슷하게 맞춘다. 받은 직후와 프로그램을 켤 때 안 잰 곡을 하나씩 잰다.

var (
	lufsRe    = regexp.MustCompile(`I:\s+(-?[0-9.]+) LUFS`)
	silenceRe = regexp.MustCompile(`silence_(start|end): (-?[0-9.]+)`)
	durRe     = regexp.MustCompile(`Duration: (\d+):(\d+):([0-9.]+)`)
)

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

type measured struct {
	lufs  float64
	edges [2]float64
}

// measureAudio: 소리 크기(LUFS)와 앞뒤 무음을 한 번에 잰다.
// framelog=verbose 는 오래된 ffmpeg(안드로이드)에서도 통한다. framelog=quiet 는 새 ffmpeg 에만 있어
// 오래된 ffmpeg 에서는 필터가 실패하면서 「I: 0.0 LUFS」를 찍어 잘못된 값이 적혔다.
func measureAudio(bin, file string, known float64) (measured, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, bin, "-hide_banner", "-nostats", "-nostdin", "-i", file, "-map", "0:a:0",
		"-af", "silencedetect=noise=-50dB:d=0.3,ebur128=framelog=verbose", "-f", "null", "-")
	prepCmd(cmd)
	out, err := cmd.CombinedOutput()
	m := lufsRe.FindAllSubmatch(out, -1)
	if err != nil || len(m) == 0 {
		if err == nil {
			err = os.ErrInvalid
		}
		return measured{}, err
	}
	v, err := strconv.ParseFloat(string(m[len(m)-1][1]), 64)
	if err != nil {
		return measured{}, err
	}
	dur := known
	if d := durRe.FindSubmatch(out); d != nil {
		h, _ := strconv.ParseFloat(string(d[1]), 64)
		mi, _ := strconv.ParseFloat(string(d[2]), 64)
		sec, _ := strconv.ParseFloat(string(d[3]), 64)
		dur = h*3600 + mi*60 + sec
	}
	return measured{lufs: v, edges: silenceEdges(string(out), dur)}, nil
}

// silenceEdges: silencedetect 기록에서 소리가 처음 나는 때와 마지막으로 나는 때를 찾는다.
func silenceEdges(log string, dur float64) [2]float64 {
	type ev struct {
		start bool
		t     float64
	}
	var evs []ev
	for _, m := range silenceRe.FindAllStringSubmatch(log, -1) {
		t, err := strconv.ParseFloat(m[2], 64)
		if err == nil {
			evs = append(evs, ev{m[1] == "start", t})
		}
	}
	in, end := 0.0, dur
	if len(evs) >= 2 && evs[0].start && evs[0].t <= 0.05 && !evs[1].start {
		in = evs[1].t
	}
	if n := len(evs); n > 0 {
		last := evs[n-1]
		switch {
		case last.start:
			end = last.t // 끝까지 조용하다
		case n >= 2 && evs[n-2].start && last.t >= dur-0.1:
			end = evs[n-2].t
		}
	}
	if dur <= 0 || end-in < 3 || in < 0 || end > dur {
		return [2]float64{0, math.Max(dur, 0)}
	}
	r := func(x float64) float64 { return math.Round(x*100) / 100 }
	return [2]float64{r(in), r(end)}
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
	v    measured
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
						v, e := r.v.lufs, r.v.edges
						l.Songs[i].Loudness = &v
						l.Songs[i].Edges = &e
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
			// 무음 구간을 아직 안 쟀거나, 예전 ffmpeg 오류로 0.0 이 적힌 곡도 다시 잰다.
			if (s.Loudness == nil || s.Edges == nil || *s.Loudness == 0) && !s.LoudFail && !tried[s.ID] {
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
		v, err := measureAudio(bin, file, next.Duration)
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
