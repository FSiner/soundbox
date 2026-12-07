package main

import (
	"archive/zip"
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

// 변환 도구: yt-dlp(유튜브에서 받기), ffmpeg/ffprobe(MP3·WAV 변환), deno(yt-dlp 가 유튜브 확인 문제를 풀 때 필요).
// 프로그램에 넣지 않고 처음 받을 때 한 번 내려받아 도구 폴더에 둔다. 이후 재생·정리는 인터넷 없이 된다.
type asset struct {
	label   string
	url     string
	kind    string   // file | zip | tarxz
	outputs []string // 도구 폴더에 생길 파일
	approx  string
}

func toolAssets() []asset {
	if runtime.GOOS == "windows" {
		return []asset{
			{"yt-dlp", "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe", "file", []string{"yt-dlp.exe"}, "약 25MB"},
			{"ffmpeg", "https://github.com/yt-dlp/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl-shared.zip", "zip", []string{"ffmpeg.exe", "ffprobe.exe"}, "약 90MB"},
			{"deno", "https://github.com/denoland/deno/releases/latest/download/deno-x86_64-pc-windows-msvc.zip", "zip", []string{"deno.exe"}, "약 45MB"},
		}
	}
	return []asset{
		{"yt-dlp", "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux", "file", []string{"yt-dlp"}, "약 40MB"},
		{"ffmpeg", "https://github.com/yt-dlp/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-linux64-gpl.tar.xz", "tarxz", []string{"ffmpeg", "ffprobe"}, "약 65MB"},
		{"deno", "https://github.com/denoland/deno/releases/latest/download/deno-x86_64-unknown-linux-gnu.zip", "zip", []string{"deno"}, "약 42MB"},
	}
}

type ToolsStatus struct {
	Ready        bool    `json:"ready"`
	YtDlp        bool    `json:"ytDlp"`
	Ffmpeg       bool    `json:"ffmpeg"`
	Deno         bool    `json:"deno"`
	YtDlpVersion string  `json:"ytDlpVersion"`
	Busy         bool    `json:"busy"`
	Stage        string  `json:"stage"`
	Progress     float64 `json:"progress"`
	Error        string  `json:"error"`
	Dir          string  `json:"dir"`
}

type Tools struct {
	dir        string
	mu         sync.Mutex
	busy       bool
	stage      string
	progress   float64
	lastErr    error
	done       chan struct{}
	version    string
	autoTried  bool
	updateLock sync.Mutex
	extra      func() []string // 유튜브 로그인 정보 등, 받을 때마다 붙일 인자
}

func newTools(dir string) *Tools { return &Tools{dir: dir} }

func (t *Tools) path(name string) string { return filepath.Join(t.dir, name+exeExt) }

func (t *Tools) has(name string) bool {
	if androidMode {
		return androidHas(name)
	}
	st, err := os.Stat(t.path(name))
	return err == nil && st.Size() > 0
}

// ytdlp: yt-dlp 실행 명령. 안드로이드에서는 앱에 든 파이썬으로 yt-dlp(zip)를 돌린다.
func (t *Tools) ytdlp(ctx context.Context, args ...string) *exec.Cmd {
	if androidMode {
		return exec.CommandContext(ctx, android.python, append([]string{android.ytdlp}, args...)...)
	}
	return exec.CommandContext(ctx, t.path("yt-dlp"), args...)
}

func androidHas(name string) bool {
	p := map[string]string{"yt-dlp": android.ytdlp, "ffmpeg": android.ffmpeg, "ffprobe": android.ffmpeg, "deno": android.qjs}[name]
	if p == "" {
		return false
	}
	st, err := os.Stat(p)
	return err == nil && st.Size() > 0 && (name != "yt-dlp" || android.python != "")
}

func (t *Tools) Ready() bool {
	return t.has("yt-dlp") && t.has("ffmpeg") && t.has("ffprobe") && t.has("deno")
}

func (t *Tools) Status() ToolsStatus {
	s := ToolsStatus{YtDlp: t.has("yt-dlp"), Ffmpeg: t.has("ffmpeg") && t.has("ffprobe"), Deno: t.has("deno"), Dir: t.dir}
	s.Ready = s.YtDlp && s.Ffmpeg && s.Deno
	if s.YtDlp {
		s.YtDlpVersion = t.Version()
	}
	t.mu.Lock()
	s.Busy, s.Stage, s.Progress = t.busy, t.stage, t.progress
	if t.lastErr != nil {
		s.Error = t.lastErr.Error()
	}
	t.mu.Unlock()
	return s
}

func (t *Tools) Version() string {
	t.mu.Lock()
	v := t.version
	t.mu.Unlock()
	if v != "" || !t.has("yt-dlp") {
		return v
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	cmd := t.ytdlp(ctx, "--version")
	prepCmd(cmd)
	out, err := cmd.Output()
	if err != nil {
		return ""
	}
	v = strings.TrimSpace(string(out))
	t.mu.Lock()
	t.version = v
	t.mu.Unlock()
	return v
}

// StartInstall 은 이미 받는 중이면 그 작업을 같이 기다리게 한다.
func (t *Tools) StartInstall() <-chan struct{} {
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.busy {
		return t.done
	}
	if androidMode {
		// 안드로이드는 도구가 앱에 들어 있어 받을 것이 없다.
		done := make(chan struct{})
		close(done)
		if !t.Ready() {
			t.lastErr = errors.New("앱에 든 받기 도구를 찾지 못했어요. 앱을 다시 설치해 주세요.")
		}
		return done
	}
	t.busy, t.lastErr, t.progress, t.stage = true, nil, 0, "준비 중"
	t.done = make(chan struct{})
	done := t.done
	go func() {
		err := t.install()
		t.mu.Lock()
		t.busy, t.lastErr = false, err
		if err == nil {
			t.stage, t.progress = "", 100
		}
		close(done)
		t.mu.Unlock()
		if err != nil {
			log.Printf("도구 설치 실패: %v", err)
		}
	}()
	return done
}

func (t *Tools) Ensure(ctx context.Context) error {
	if t.Ready() {
		return nil
	}
	done := t.StartInstall()
	select {
	case <-done:
	case <-ctx.Done():
		return ctx.Err()
	}
	t.mu.Lock()
	err := t.lastErr
	t.mu.Unlock()
	if err != nil {
		return err
	}
	if !t.Ready() {
		return errors.New("도구가 준비되지 않았어요")
	}
	return nil
}

func (t *Tools) setStage(stage string, pct float64) {
	t.mu.Lock()
	t.stage, t.progress = stage, pct
	t.mu.Unlock()
}

func (t *Tools) install() error {
	if err := os.MkdirAll(t.dir, 0o755); err != nil {
		return err
	}
	assets := toolAssets()
	for i, as := range assets {
		missing := false
		for _, o := range as.outputs {
			if st, err := os.Stat(filepath.Join(t.dir, o)); err != nil || st.Size() == 0 {
				missing = true
			}
		}
		if !missing {
			continue
		}
		label := fmt.Sprintf("%s 받는 중 (%d/%d, %s)", as.label, i+1, len(assets), as.approx)
		tmp := filepath.Join(t.dir, as.label+".download")
		err := download(context.Background(), as.url, tmp, func(pct float64) { t.setStage(label, pct) })
		if err != nil {
			_ = os.Remove(tmp)
			return fmt.Errorf("%s 받기 실패: %w", as.label, err)
		}
		t.setStage(fmt.Sprintf("%s 설치하는 중", as.label), 100)
		switch as.kind {
		case "file":
			err = replaceFile(tmp, filepath.Join(t.dir, as.outputs[0]))
		case "zip":
			err = extractZip(tmp, t.dir, as.outputs, as.label == "ffmpeg")
			_ = os.Remove(tmp)
		case "tarxz":
			err = extractTarXz(tmp, t.dir, as.outputs)
			_ = os.Remove(tmp)
		}
		if err != nil {
			return fmt.Errorf("%s 설치 실패: %w", as.label, err)
		}
		for _, o := range as.outputs {
			_ = os.Chmod(filepath.Join(t.dir, o), 0o755)
		}
	}
	t.mu.Lock()
	t.version = ""
	t.mu.Unlock()
	return nil
}

func download(ctx context.Context, url, dest string, progress func(float64)) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", appID+"/"+appVersion)
	client := &http.Client{Timeout: 30 * time.Minute}
	res, err := client.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return fmt.Errorf("HTTP %d", res.StatusCode)
	}
	f, err := os.Create(dest)
	if err != nil {
		return err
	}
	total := res.ContentLength
	var got int64
	buf := make([]byte, 256<<10)
	last := time.Time{}
	for {
		n, rerr := res.Body.Read(buf)
		if n > 0 {
			if _, werr := f.Write(buf[:n]); werr != nil {
				f.Close()
				return werr
			}
			got += int64(n)
			if total > 0 && time.Since(last) > 300*time.Millisecond {
				progress(float64(got) * 100 / float64(total))
				last = time.Now()
			}
		}
		if rerr == io.EOF {
			break
		}
		if rerr != nil {
			f.Close()
			return rerr
		}
	}
	if err := f.Close(); err != nil {
		return err
	}
	if total > 0 && got != total {
		return errors.New("받다가 끊겼어요")
	}
	progress(100)
	return nil
}

func replaceFile(src, dest string) error {
	_ = os.Remove(dest + ".old")
	if _, err := os.Stat(dest); err == nil {
		// 실행 중인 exe 도 이름은 바꿀 수 있다.
		if err := os.Rename(dest, dest+".old"); err != nil {
			return err
		}
	}
	if err := os.Rename(src, dest); err != nil {
		return err
	}
	_ = os.Remove(dest + ".old")
	return nil
}

// extractZip 은 압축 안의 폴더 구조와 상관없이 필요한 파일(과 ffmpeg 이면 같은 폴더의 dll)만 꺼낸다.
func extractZip(zipPath, dir string, names []string, withDLL bool) error {
	zr, err := zip.OpenReader(zipPath)
	if err != nil {
		return err
	}
	defer zr.Close()
	want := map[string]bool{}
	for _, n := range names {
		want[strings.ToLower(n)] = true
	}
	found := map[string]bool{}
	for _, f := range zr.File {
		base := strings.ToLower(filepath.Base(f.Name))
		if f.FileInfo().IsDir() || !(want[base] || (withDLL && strings.HasSuffix(base, ".dll"))) {
			continue
		}
		rc, err := f.Open()
		if err != nil {
			return err
		}
		tmp := filepath.Join(dir, base+".new")
		out, err := os.Create(tmp)
		if err != nil {
			rc.Close()
			return err
		}
		_, err = io.Copy(out, rc)
		rc.Close()
		if cerr := out.Close(); err == nil {
			err = cerr
		}
		if err != nil {
			return err
		}
		if err := replaceFile(tmp, filepath.Join(dir, base)); err != nil {
			return err
		}
		found[base] = true
	}
	for n := range want {
		if !found[n] {
			return fmt.Errorf("압축 파일에 %s 가 없어요", n)
		}
	}
	return nil
}

func extractTarXz(archive, dir string, names []string) error {
	tmp, err := os.MkdirTemp(dir, "x")
	if err != nil {
		return err
	}
	defer os.RemoveAll(tmp)
	cmd := exec.Command("tar", "-xJf", archive, "-C", tmp)
	if out, err := cmd.CombinedOutput(); err != nil {
		return fmt.Errorf("%v: %s", err, out)
	}
	for _, n := range names {
		var src string
		_ = filepath.WalkDir(tmp, func(p string, d os.DirEntry, err error) error {
			if err == nil && !d.IsDir() && d.Name() == n {
				src = p
			}
			return nil
		})
		if src == "" {
			return fmt.Errorf("압축 파일에 %s 가 없어요", n)
		}
		if err := replaceFile(src, filepath.Join(dir, n)); err != nil {
			return err
		}
	}
	return nil
}

// 유튜브가 자주 바뀌어서 yt-dlp 가 2주 넘게 묵었으면 받기 전에 한 번 업데이트를 시도한다.
func (t *Tools) NeedsAutoUpdate() bool {
	t.mu.Lock()
	tried := t.autoTried
	t.mu.Unlock()
	if tried {
		return false
	}
	v := t.Version()
	parts := strings.Split(v, ".")
	if len(parts) < 3 {
		return false
	}
	y, _ := strconv.Atoi(parts[0])
	m, _ := strconv.Atoi(parts[1])
	d, _ := strconv.Atoi(parts[2])
	if y == 0 {
		return false
	}
	built := time.Date(y, time.Month(m), d, 0, 0, 0, 0, time.UTC)
	return time.Since(built) > 14*24*time.Hour
}

func (t *Tools) AutoUpdate(ctx context.Context) {
	t.mu.Lock()
	if t.autoTried {
		t.mu.Unlock()
		return
	}
	t.autoTried = true
	t.mu.Unlock()
	if err := t.Update(ctx); err != nil {
		log.Printf("yt-dlp 자동 업데이트 실패(계속 진행): %v", err)
	}
}

func (t *Tools) Update(ctx context.Context) error {
	t.updateLock.Lock()
	defer t.updateLock.Unlock()
	if !t.has("yt-dlp") {
		<-t.StartInstall()
		return t.lastErrSafe()
	}
	ctx, cancel := context.WithTimeout(ctx, 3*time.Minute)
	defer cancel()
	t.setStage("yt-dlp 업데이트 중", 0)
	defer t.setStage("", 0)
	cmd := t.ytdlp(ctx, "-U")
	prepCmd(cmd)
	out, err := cmd.CombinedOutput()
	log.Printf("yt-dlp -U: %s", strings.TrimSpace(string(out)))
	if err != nil && androidMode {
		return fmt.Errorf("업데이트하지 못했어요: %s", lastLine(string(out)))
	}
	if err != nil {
		// 스스로 업데이트하지 못하면 새로 받아 바꿔 끼운다.
		tmp := t.path("yt-dlp") + ".download"
		as := toolAssets()[0]
		if derr := download(ctx, as.url, tmp, func(float64) {}); derr != nil {
			_ = os.Remove(tmp)
			return derr
		}
		if rerr := replaceFile(tmp, t.path("yt-dlp")); rerr != nil {
			return rerr
		}
		_ = os.Chmod(t.path("yt-dlp"), 0o755)
	}
	t.mu.Lock()
	t.version = ""
	t.mu.Unlock()
	return nil
}

func (t *Tools) lastErrSafe() error {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.lastErr
}

func (t *Tools) baseArgs() []string {
	args := []string{"--ignore-config", "--encoding", "utf-8", "--color", "never", "--socket-timeout", "20", "--retries", "5",
		"--ffmpeg-location", t.dir}
	if androidMode {
		args[len(args)-1] = android.ffmpeg
		args = append(args, "--no-cache-dir", "--js-runtimes", "quickjs:"+android.qjs)
	} else if t.has("deno") {
		args = append(args, "--js-runtimes", "deno:"+t.path("deno"))
	}
	if t.extra != nil {
		args = append(args, t.extra()...)
	}
	return args
}

var videoIDRe = regexp.MustCompile(`^[A-Za-z0-9_-]{11}$`)

func (t *Tools) PlaylistIDs(ctx context.Context, url string) ([]string, error) {
	args := append(t.baseArgs(), "--flat-playlist", "--print", "id", "--playlist-end", "300", url)
	var ids []string
	var lastErr string
	err := t.runLines(ctx, args, func(line string) {
		if videoIDRe.MatchString(line) {
			ids = append(ids, line)
		} else if strings.HasPrefix(line, "ERROR:") {
			lastErr = line
		}
	})
	if err != nil {
		if lastErr != "" {
			return nil, errors.New(lastErr)
		}
		return nil, err
	}
	if len(ids) == 0 {
		return nil, errors.New("재생목록이 비어 있어요")
	}
	return ids, nil
}

type progressEvent struct {
	percent    float64
	title      string
	converting bool
}

var ansiRe = regexp.MustCompile(`\x1b\[[0-9;]*[A-Za-z]`)

// Download 는 job 의 링크를 work 폴더에 <id>.mp3(원본이면 .opus|.m4a), <id>.jpg, <id>.info.json 으로 받는다.
func (t *Tools) Download(ctx context.Context, job *Job, work string, on func(progressEvent)) error {
	out := strings.ReplaceAll(work, "%", "%%") + string(os.PathSeparator) + "%(id)s.%(ext)s"
	args := append(t.baseArgs(),
		"--newline", "--no-mtime", "--no-playlist",
		"--match-filter", "!is_live & live_status!=is_upcoming",
		"-x",
		"--write-info-json", "--no-write-playlist-metafiles",
		"--write-thumbnail", "--convert-thumbnails", "jpg",
		"--progress-template", "download:NSPROG %(progress.downloaded_bytes)s %(progress.total_bytes)s %(progress.total_bytes_estimate)s %(info.title)s",
		"--progress-template", "postprocess:NSPOST %(progress.postprocessor)s",
		"-o", out,
	)
	if job.Format == originalFormat {
		// 다시 압축하지 않고 유튜브가 보낸 소리를 그대로 담는다(보통 Opus, 없으면 AAC).
		args = append(args, "-f", "bestaudio[acodec=opus]/bestaudio[ext=m4a]/bestaudio/best", "--audio-format", "best", "--embed-metadata")
	} else {
		args = append(args, "-f", "bestaudio/best", "--audio-format", job.Format)
	}
	if job.Format == "mp3" {
		args = append(args, "--audio-quality", job.Quality+"K", "--embed-metadata", "--embed-thumbnail")
	}
	if job.videoID == "" {
		args = append(args, "--playlist-items", "1")
	}
	args = append(args, "--", job.URL)

	var errs []string
	var tail []string
	err := t.runLines(ctx, args, func(line string) {
		line = strings.TrimSpace(ansiRe.ReplaceAllString(line, ""))
		switch {
		case strings.HasPrefix(line, "NSPROG "):
			f := strings.SplitN(line, " ", 5)
			ev := progressEvent{percent: -1}
			if len(f) == 5 {
				got, _ := strconv.ParseFloat(f[1], 64)
				total, _ := strconv.ParseFloat(f[2], 64)
				if total <= 0 {
					total, _ = strconv.ParseFloat(f[3], 64)
				}
				if total > 0 {
					ev.percent = minf(99, got*100/total)
				}
				if f[4] != "NA" {
					ev.title = f[4]
				}
			}
			on(ev)
		case strings.HasPrefix(line, "NSPOST ExtractAudio"), strings.HasPrefix(line, "[ExtractAudio]"):
			on(progressEvent{percent: -1, converting: true})
		case strings.HasPrefix(line, "ERROR:"):
			errs = append(errs, line)
		case line != "":
			tail = append(tail, line)
			if len(tail) > 6 {
				tail = tail[1:]
			}
			if strings.Contains(line, "does not pass filter") {
				errs = append(errs, "ERROR: live stream "+line)
			}
		}
	})
	if err != nil {
		if len(errs) > 0 {
			return errors.New(strings.Join(errs, "\n"))
		}
		return fmt.Errorf("%v\n%s", err, strings.Join(tail, "\n"))
	}
	if len(errs) > 0 {
		for _, e := range errs {
			if strings.HasPrefix(e, "ERROR: live stream") {
				return errors.New(e)
			}
		}
	}
	return nil
}

func minf(a, b float64) float64 {
	if a < b {
		return a
	}
	return b
}

// runLines 는 yt-dlp 를 창 없이 실행하고 출력 한 줄마다 on 을 부른다. 취소하면 자식 프로세스까지 끝낸다.
func (t *Tools) runLines(ctx context.Context, args []string, on func(string)) error {
	cmd := t.ytdlp(ctx, args...)
	prepCmd(cmd)
	cmd.Env = append(os.Environ(), "PYTHONIOENCODING=utf-8", "PYTHONUTF8=1")
	cmd.Cancel = func() error { killTree(cmd.Process); return nil }
	cmd.WaitDelay = 3 * time.Second
	pr, pw, err := os.Pipe()
	if err != nil {
		return err
	}
	cmd.Stdout, cmd.Stderr = pw, pw
	if err := cmd.Start(); err != nil {
		pr.Close()
		pw.Close()
		return err
	}
	pw.Close()
	sc := bufio.NewScanner(pr)
	sc.Buffer(make([]byte, 64<<10), 4<<20)
	sc.Split(scanLinesCR)
	for sc.Scan() {
		on(decodeText(sc.Bytes()))
	}
	pr.Close()
	return cmd.Wait()
}

func scanLinesCR(data []byte, atEOF bool) (int, []byte, error) {
	for i, b := range data {
		if b == '\n' || b == '\r' {
			return i + 1, data[:i], nil
		}
	}
	if atEOF && len(data) > 0 {
		return len(data), data, nil
	}
	return 0, nil, nil
}

func lastLine(s string) string {
	lines := strings.Split(strings.TrimSpace(s), "\n")
	return strings.TrimSpace(lines[len(lines)-1])
}
