package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

// 받는 일 하나. status: queued → tools → fetching/downloading → converting → done | skipped | error | canceled
type Job struct {
	ID         string  `json:"id"`
	URL        string  `json:"url"`
	Format     string  `json:"format"`
	Quality    string  `json:"quality"`
	CategoryID string  `json:"categoryId"`
	PlaylistID string  `json:"playlistId"`
	Status     string  `json:"status"`
	Progress   float64 `json:"progress"`
	Title      string  `json:"title"`
	Message    string  `json:"message"`
	SongID     string  `json:"songId"`
	CreatedAt  int64   `json:"createdAt"`
	videoID    string
	cancel     context.CancelFunc
	blocked    int // 유튜브가 막아서 저절로 다시 받은 횟수
}

func (j *Job) active() bool {
	switch j.Status {
	case "done", "skipped", "error", "canceled":
		return false
	}
	return true
}

const workerCount = 2

type Jobs struct {
	app    *App
	mu     sync.Mutex
	cond   *sync.Cond
	list   []*Job
	closed bool
	// 유튜브가 "봇이 아닌지 확인" 하며 막으면 한동안 아무것도 묻지 않고 기다린다. 계속 두드리면 더 오래 막힌다.
	pauseUntil time.Time
	blocks     int
}

// 막힐 때마다 더 길게 쉰다: 3분, 10분, 30분.
var blockWaits = []time.Duration{3 * time.Minute, 10 * time.Minute, 30 * time.Minute}

const maxAutoRetry = 2

func newJobs(a *App) *Jobs {
	j := &Jobs{app: a}
	j.cond = sync.NewCond(&j.mu)
	for i := 0; i < workerCount; i++ {
		go j.worker()
	}
	return j
}

func (j *Jobs) snapshot() []Job {
	j.mu.Lock()
	defer j.mu.Unlock()
	out := make([]Job, 0, len(j.list))
	for _, x := range j.list {
		out = append(out, *x)
	}
	return out
}

func (j *Jobs) running() bool {
	j.mu.Lock()
	defer j.mu.Unlock()
	for _, x := range j.list {
		if x.active() && x.Status != "queued" {
			return true
		}
	}
	return false
}

// add 는 같은 영상·형식을 이미 받고 있으면 새로 만들지 않는다.
func (j *Jobs) add(rawURL, format, quality, categoryID, playlistID string) *Job {
	vid := youtubeID(rawURL)
	j.mu.Lock()
	defer j.mu.Unlock()
	if vid != "" {
		for _, x := range j.list {
			if x.videoID == vid && x.Format == format && x.active() {
				return nil
			}
		}
	}
	job := &Job{ID: newID("j_"), URL: rawURL, Format: format, Quality: quality, CategoryID: categoryID, PlaylistID: playlistID,
		Status: "queued", CreatedAt: nowMs(), videoID: vid}
	j.list = append(j.list, job)
	j.cond.Broadcast()
	return job
}

func (j *Jobs) set(job *Job, fn func(*Job)) {
	j.mu.Lock()
	fn(job)
	j.mu.Unlock()
}

func (j *Jobs) worker() {
	for {
		j.mu.Lock()
		var job *Job
		for job == nil {
			if j.closed {
				j.mu.Unlock()
				return
			}
			if time.Now().After(j.pauseUntil) {
				for _, x := range j.list {
					if x.Status == "queued" {
						job = x
						break
					}
				}
			}
			if job == nil {
				j.cond.Wait()
			}
		}
		ctx, cancel := context.WithCancel(context.Background())
		job.cancel = cancel
		job.Status = "starting"
		j.mu.Unlock()
		j.run(ctx, job)
		cancel()
		// 곡과 곡 사이에 잠깐 쉰다. 재생목록을 한꺼번에 받을 때 유튜브가 막는 일을 줄인다.
		j.mu.Lock()
		rested := job.Status != "skipped" && job.Status != "canceled"
		j.mu.Unlock()
		if rested {
			time.Sleep(3 * time.Second)
		}
	}
}

// blocked: 유튜브가 막았다. 모두 잠시 멈추고, 이 곡은 정해진 횟수까지 저절로 다시 줄을 세운다.
func (j *Jobs) blocked(job *Job, raw string) {
	j.mu.Lock()
	defer j.mu.Unlock()
	if job.Status == "canceled" {
		return
	}
	if time.Now().After(j.pauseUntil) {
		wait := blockWaits[min(j.blocks, len(blockWaits)-1)]
		j.blocks++
		j.pauseUntil = time.Now().Add(wait)
		log.Printf("유튜브가 막음: %s 동안 쉼", wait)
		time.AfterFunc(wait+time.Second, func() {
			j.mu.Lock()
			j.cond.Broadcast()
			j.mu.Unlock()
		})
	}
	if job.blocked < maxAutoRetry {
		job.blocked++
		job.Status, job.Progress = "queued", 0
		job.Message = "유튜브가 잠시 막아서 기다렸다가 다시 받아요"
		return
	}
	job.Status, job.Message = "error", friendlyError(raw)
}

// failed: 받지 못한 이유를 남긴다. 유튜브가 막은 것이면 기다렸다 다시 받는다.
func (j *Jobs) failed(job *Job, err error) {
	if isBotCheck(err.Error()) {
		j.blocked(job, err.Error())
		return
	}
	j.finish(job, "error", friendlyError(err.Error()))
}

// pausedUntil: 쉬는 중이면 다시 받기 시작할 때(ms), 아니면 0.
func (j *Jobs) pausedUntil() int64 {
	j.mu.Lock()
	defer j.mu.Unlock()
	if time.Now().After(j.pauseUntil) {
		return 0
	}
	return j.pauseUntil.UnixMilli()
}

func (j *Jobs) stopAll() {
	j.mu.Lock()
	j.closed = true
	for _, x := range j.list {
		if x.cancel != nil {
			x.cancel()
		}
	}
	j.cond.Broadcast()
	j.mu.Unlock()
}

func (j *Jobs) finish(job *Job, status, msg string) {
	j.set(job, func(x *Job) {
		if x.Status == "canceled" {
			return
		}
		x.Status, x.Message = status, msg
		if status == "done" {
			x.Progress = 100
		}
	})
}

func (j *Jobs) run(ctx context.Context, job *Job) {
	a := j.app
	defer func() {
		if r := recover(); r != nil {
			log.Printf("job %s panic: %v", job.ID, r)
			j.finish(job, "error", "예상하지 못한 문제로 멈췄어요. 다시 시도해 주세요.")
		}
	}()

	if !a.tools.Ready() {
		j.set(job, func(x *Job) { x.Status = "tools"; x.Message = "처음 한 번만 변환 도구를 받고 있어요" })
		if err := a.tools.Ensure(ctx); err != nil {
			if ctx.Err() != nil {
				return
			}
			j.finish(job, "error", "변환 도구를 받지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.")
			return
		}
	}
	if a.tools.NeedsAutoUpdate() {
		j.set(job, func(x *Job) {
			x.Status = "tools"
			x.Message = "유튜브 변경에 맞춰 도구를 업데이트하는 중이에요"
		})
		a.tools.AutoUpdate(ctx)
	}
	if ctx.Err() != nil {
		return
	}

	if isPlaylistURL(job.URL) {
		j.set(job, func(x *Job) { x.Status = "fetching"; x.Message = "재생목록을 읽는 중이에요" })
		ids, err := a.tools.PlaylistIDs(ctx, job.URL)
		if err != nil {
			if ctx.Err() == nil {
				j.failed(job, err)
			}
			return
		}
		n := 0
		var have []string
		for _, id := range ids {
			if s, ok := a.store.FindVideo(id, job.Format); ok {
				have = append(have, s.ID)
				continue
			}
			if j.add("https://www.youtube.com/watch?v="+id, job.Format, job.Quality, job.CategoryID, job.PlaylistID) != nil {
				n++
			}
		}
		a.store.AddSongsToPlaylist(job.PlaylistID, have)
		msg := fmt.Sprintf("재생목록에서 %d곡을 대기열에 넣었어요", n)
		if n == 0 {
			msg = "재생목록의 노래가 이미 모두 보관함에 있어요"
		}
		j.set(job, func(x *Job) { x.Title = "재생목록" })
		j.finish(job, "done", msg)
		return
	}

	if job.videoID != "" {
		if s, ok := a.store.FindVideo(job.videoID, job.Format); ok {
			a.store.AddSongsToPlaylist(job.PlaylistID, []string{s.ID})
			j.set(job, func(x *Job) { x.Title = s.Title; x.SongID = s.ID })
			j.finish(job, "skipped", "이미 보관함에 있어요")
			return
		}
	}

	work := filepath.Join(a.paths.Work, job.ID)
	if err := os.MkdirAll(work, 0o755); err != nil {
		j.finish(job, "error", "임시 폴더를 만들지 못했어요.")
		return
	}
	defer os.RemoveAll(work)

	j.set(job, func(x *Job) { x.Status = "downloading"; x.Progress = 0; x.Message = "" })
	err := a.tools.Download(ctx, job, work, func(ev progressEvent) {
		j.set(job, func(x *Job) {
			if x.Status == "canceled" {
				return
			}
			if ev.title != "" && x.Title == "" {
				x.Title = ev.title
			}
			if ev.converting {
				x.Status = "converting"
				x.Progress = 100
			} else if ev.percent >= 0 && x.Status == "downloading" {
				x.Progress = ev.percent
			}
		})
	})
	if err != nil {
		if ctx.Err() != nil {
			return
		}
		log.Printf("job %s 실패: %v", job.ID, err)
		j.failed(job, err)
		return
	}

	song, err := a.importDownload(job, work)
	if err != nil {
		log.Printf("job %s 정리 실패: %v", job.ID, err)
		j.finish(job, "error", err.Error())
		return
	}
	a.store.AddSongsToPlaylist(job.PlaylistID, []string{song.ID})
	j.set(job, func(x *Job) { x.SongID = song.ID; x.Title = song.Title })
	j.finish(job, "done", "")
	j.mu.Lock()
	j.blocks = 0 // 다시 잘 받아진다: 다음에 막히면 처음처럼 짧게 쉰다
	j.mu.Unlock()
}

// originalFormat: 다시 압축하지 않고 유튜브가 보낸 소리 그대로 받기. 곡의 형식은 실제 확장자(opus·m4a)가 된다.
const originalFormat = "original"

var originalExts = map[string]bool{".opus": true, ".m4a": true, ".ogg": true, ".webm": true, ".aac": true, ".mp3": true}

// sameFormat: 이미 받은 곡이 이 받기 방식으로 받은 것인지.
func sameFormat(songFormat, jobFormat string) bool {
	if jobFormat == originalFormat {
		return songFormat != "mp3" && songFormat != "wav"
	}
	return songFormat == jobFormat
}

type ytInfo struct {
	ID       string  `json:"id"`
	Title    string  `json:"title"`
	Track    string  `json:"track"`
	Artist   string  `json:"artist"`
	Uploader string  `json:"uploader"`
	Channel  string  `json:"channel"`
	Duration float64 `json:"duration"`
	URL      string  `json:"webpage_url"`
}

// importDownload: 임시 폴더의 결과물을 보관함으로 옮기고 목록에 올린다.
func (a *App) importDownload(job *Job, work string) (Song, error) {
	var info ytInfo
	var audio, cover string
	entries, _ := os.ReadDir(work)
	for _, e := range entries {
		name := e.Name()
		p := filepath.Join(work, name)
		switch {
		case strings.HasSuffix(name, ".info.json"):
			if b, err := os.ReadFile(p); err == nil {
				_ = json.Unmarshal(b, &info)
			}
		case strings.HasSuffix(name, ".json"):
		case strings.EqualFold(filepath.Ext(name), "."+job.Format),
			job.Format == originalFormat && originalExts[strings.ToLower(filepath.Ext(name))]:
			audio = p
		case strings.EqualFold(filepath.Ext(name), ".jpg"):
			cover = p
		}
	}
	if audio == "" {
		return Song{}, errors.New("변환된 파일을 찾지 못했어요. 다시 시도해 주세요.")
	}
	if info.ID == "" {
		info.ID = job.videoID
	}
	title, artist := info.Title, info.Uploader
	if artist == "" {
		artist = info.Channel
	}
	if info.Track != "" && info.Artist != "" {
		title, artist = info.Track, info.Artist
	}
	artist = strings.TrimSuffix(artist, " - Topic")
	if strings.TrimSpace(title) == "" {
		title = "제목 없는 노래"
	}

	base := safeFileName(title)
	if info.ID != "" {
		base += " [" + info.ID + "]"
	}
	ext := strings.ToLower(filepath.Ext(audio))
	dest := uniquePath(a.paths.Songs, base, ext)
	if err := moveFile(audio, dest); err != nil {
		return Song{}, errors.New("노래 파일을 보관함으로 옮기지 못했어요: " + err.Error())
	}
	mediaChanged(dest)
	st, _ := os.Stat(dest)
	song := Song{ID: newID("s_"), VideoID: info.ID, Title: strings.TrimSpace(title), Artist: strings.TrimSpace(artist),
		Duration: info.Duration, Format: strings.TrimPrefix(ext, "."), File: filepath.Base(dest), CategoryID: job.CategoryID,
		SourceURL: job.URL, AddedAt: nowMs()}
	if info.URL != "" {
		song.SourceURL = info.URL
	}
	if st != nil {
		song.Size = st.Size()
	}
	if cover != "" {
		name := song.ID + ".jpg"
		if moveFile(cover, filepath.Join(a.paths.Covers, name)) == nil {
			song.Cover = name
		}
	}
	if !a.store.CategoryExists(song.CategoryID) {
		song.CategoryID = ""
	}
	if err := a.store.Update(func(l *Library) error { l.Songs = append(l.Songs, song); return nil }); err != nil {
		return Song{}, errors.New("보관함에 저장하지 못했어요: " + err.Error())
	}
	a.kickLoudness()
	return song, nil
}

func (a *App) listJobs(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, 200, map[string]any{"jobs": a.jobs.snapshot(), "tools": a.tools.Status(), "rev": a.store.Rev(),
		"pausedUntil": a.jobs.pausedUntil(), "login": a.login.mode()})
}

// resumeJobs: 기다리지 않고 지금 다시 받아 본다.
func (a *App) resumeJobs(w http.ResponseWriter, r *http.Request) {
	a.jobs.mu.Lock()
	a.jobs.pauseUntil = time.Time{}
	a.jobs.cond.Broadcast()
	a.jobs.mu.Unlock()
	writeJSON(w, 200, map[string]any{"jobs": a.jobs.snapshot(), "pausedUntil": int64(0)})
}

func (a *App) createJobs(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Text       string `json:"text"`
		Format     string `json:"format"`
		Quality    string `json:"quality"`
		CategoryID string `json:"categoryId"`
		PlaylistID string `json:"playlistId"`
	}
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, "요청을 읽지 못했어요.")
		return
	}
	// 유튜브 소리는 원래 손실 압축이라 WAV 로 받아도 음질이 나아지지 않는다. MP3 아니면 원본 그대로.
	if in.Format == originalFormat {
		in.Quality = ""
	} else {
		in.Format = "mp3"
		if _, err := strconv.Atoi(in.Quality); err != nil {
			in.Quality = "192"
		}
	}
	if !a.store.CategoryExists(in.CategoryID) {
		in.CategoryID = ""
	}
	urls := extractURLs(in.Text)
	if len(urls) == 0 {
		fail(w, 400, "유튜브 링크를 찾지 못했어요. 주소창의 링크를 그대로 붙여 넣어 주세요.")
		return
	}
	if len(urls) > 100 {
		fail(w, 400, "한 번에 100개까지 넣을 수 있어요.")
		return
	}
	added := 0
	for _, u := range urls {
		if a.jobs.add(u, in.Format, in.Quality, in.CategoryID, in.PlaylistID) != nil {
			added++
		}
	}
	writeJSON(w, 201, map[string]any{"added": added, "jobs": a.jobs.snapshot()})
}

func (a *App) retryJob(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	a.jobs.mu.Lock()
	for _, x := range a.jobs.list {
		if x.ID == id && !x.active() {
			x.Status, x.Message, x.Progress, x.blocked = "queued", "", 0, 0
			a.jobs.cond.Broadcast()
		}
	}
	a.jobs.mu.Unlock()
	writeJSON(w, 200, map[string]any{"jobs": a.jobs.snapshot()})
}

func (a *App) removeJob(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	a.jobs.mu.Lock()
	list := a.jobs.list[:0]
	for _, x := range a.jobs.list {
		if x.ID == id {
			if x.active() {
				x.Status, x.Message = "canceled", "취소했어요"
				if x.cancel != nil {
					x.cancel()
				}
			}
			continue
		}
		list = append(list, x)
	}
	a.jobs.list = list
	a.jobs.mu.Unlock()
	writeJSON(w, 200, map[string]any{"jobs": a.jobs.snapshot()})
}

func (a *App) clearJobs(w http.ResponseWriter, r *http.Request) {
	a.jobs.mu.Lock()
	list := a.jobs.list[:0]
	for _, x := range a.jobs.list {
		if x.active() {
			list = append(list, x)
		}
	}
	a.jobs.list = list
	a.jobs.mu.Unlock()
	writeJSON(w, 200, map[string]any{"jobs": a.jobs.snapshot()})
}

func (a *App) installTools(w http.ResponseWriter, r *http.Request) {
	a.tools.StartInstall()
	writeJSON(w, 200, a.tools.Status())
}

func (a *App) updateTools(w http.ResponseWriter, r *http.Request) {
	if a.jobs.running() {
		fail(w, 409, "받는 중인 노래가 끝난 뒤에 업데이트해 주세요.")
		return
	}
	if err := a.tools.Update(r.Context()); err != nil {
		fail(w, 500, "업데이트하지 못했어요. 인터넷 연결을 확인해 주세요.")
		return
	}
	writeJSON(w, 200, a.tools.Status())
}
