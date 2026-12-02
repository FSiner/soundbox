package main

import (
	"errors"
	"fmt"
	"io"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"unicode/utf8"

	"golang.org/x/text/encoding/korean"
)

var urlRe = regexp.MustCompile(`https?://[^\s<>"']+`)

// extractURLs: 여러 줄·공백으로 붙여 넣은 링크를 하나씩 꺼낸다. "youtu.be/..." 처럼 https 가 빠진 것도 받는다.
func extractURLs(text string) []string {
	seen := map[string]bool{}
	var out []string
	for _, tok := range strings.Fields(text) {
		if !strings.HasPrefix(tok, "http://") && !strings.HasPrefix(tok, "https://") {
			low := strings.ToLower(tok)
			if strings.HasPrefix(low, "youtu.be/") || strings.HasPrefix(low, "www.youtube.com/") ||
				strings.HasPrefix(low, "youtube.com/") || strings.HasPrefix(low, "m.youtube.com/") || strings.HasPrefix(low, "music.youtube.com/") {
				tok = "https://" + tok
			}
		}
		for _, m := range urlRe.FindAllString(tok, -1) {
			if u, err := url.Parse(m); err == nil && u.Host != "" && !seen[m] {
				seen[m] = true
				out = append(out, m)
			}
		}
	}
	return out
}

func isYouTubeHost(h string) bool {
	h = strings.TrimPrefix(strings.ToLower(h), "www.")
	return h == "youtube.com" || h == "m.youtube.com" || h == "music.youtube.com" || h == "youtube-nocookie.com"
}

// youtubeID 는 영상 하나를 가리키는 유튜브 링크에서 11자리 영상 ID를 꺼낸다.
func youtubeID(raw string) string {
	u, err := url.Parse(raw)
	if err != nil {
		return ""
	}
	host := strings.ToLower(u.Host)
	var id string
	switch {
	case host == "youtu.be" || host == "www.youtu.be":
		id = strings.Split(strings.Trim(u.Path, "/"), "/")[0]
	case isYouTubeHost(host):
		parts := strings.Split(strings.Trim(u.Path, "/"), "/")
		switch {
		case parts[0] == "watch":
			id = u.Query().Get("v")
		case len(parts) >= 2 && (parts[0] == "shorts" || parts[0] == "embed" || parts[0] == "live" || parts[0] == "v"):
			id = parts[1]
		}
	}
	if videoIDRe.MatchString(id) {
		return id
	}
	return ""
}

func isPlaylistURL(raw string) bool {
	u, err := url.Parse(raw)
	if err != nil || !isYouTubeHost(u.Host) {
		return false
	}
	return strings.Trim(u.Path, "/") == "playlist" && u.Query().Get("list") != ""
}

var reservedNames = map[string]bool{"CON": true, "PRN": true, "AUX": true, "NUL": true}

// safeFileName: Windows 파일 이름에 쓸 수 없는 글자를 빼고 길이를 줄인다.
func safeFileName(s string) string {
	s = strings.Map(func(r rune) rune {
		if r < 32 || strings.ContainsRune(`<>:"/\|?*`, r) {
			return ' '
		}
		return r
	}, s)
	s = strings.Join(strings.Fields(s), " ")
	if utf8.RuneCountInString(s) > 80 {
		s = string([]rune(s)[:80])
	}
	s = strings.TrimRight(strings.TrimSpace(s), ". ")
	up := strings.ToUpper(s)
	if reservedNames[up] || (len(up) == 4 && (strings.HasPrefix(up, "COM") || strings.HasPrefix(up, "LPT"))) {
		s = "_" + s
	}
	if s == "" {
		s = "노래"
	}
	return s
}

func uniquePath(dir, base, ext string) string {
	p := filepath.Join(dir, base+ext)
	for i := 2; ; i++ {
		if _, err := os.Stat(p); errors.Is(err, os.ErrNotExist) {
			return p
		}
		p = filepath.Join(dir, fmt.Sprintf("%s (%d)%s", base, i, ext))
	}
}

func moveFile(src, dest string) error {
	if err := os.Rename(src, dest); err == nil {
		return nil
	}
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.Create(dest)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		os.Remove(dest)
		return err
	}
	if err := out.Close(); err != nil {
		os.Remove(dest)
		return err
	}
	in.Close()
	_ = os.Remove(src)
	return nil
}

// decodeText: yt-dlp 출력은 보통 UTF-8 이지만, 한국어 Windows 에서 CP949 로 나올 때를 대비한다.
func decodeText(b []byte) string {
	if utf8.Valid(b) {
		return string(b)
	}
	if s, err := korean.EUCKR.NewDecoder().Bytes(b); err == nil {
		return string(s)
	}
	return strings.ToValidUTF8(string(b), "?")
}

// isBotCheck: 유튜브가 "봇이 아닌지 확인" 하며 이 IP의 요청을 막았다. 나이 확인은 따로 본다.
func isBotCheck(raw string) bool {
	l := strings.ToLower(raw)
	return strings.Contains(l, "not a bot") || (strings.Contains(l, "sign in to confirm") && !strings.Contains(l, "your age"))
}

// friendlyError: yt-dlp 오류를 사용자가 할 수 있는 일로 바꿔 말한다.
func friendlyError(raw string) string {
	l := strings.ToLower(raw)
	has := func(subs ...string) bool {
		for _, s := range subs {
			if strings.Contains(l, s) {
				return true
			}
		}
		return false
	}
	if m := cookieError(raw); m != "" {
		return m
	}
	switch {
	case has("live stream", "is_live", "live event", "premieres in", "does not pass filter"):
		return "실시간 방송이나 아직 시작하지 않은 영상은 받을 수 없어요."
	case has("private video"):
		return "비공개 영상이라 받을 수 없어요."
	case has("confirm your age", "age-restricted", "inappropriate for some users"):
		return "연령 제한 영상이라 받을 수 없어요."
	case has("members-only", "join this channel"):
		return "채널 멤버 전용 영상이라 받을 수 없어요."
	case has("not available in your country", "geo restrict", "uploader has not made this video available"):
		return "이 지역에서는 볼 수 없는 영상이에요."
	case has("video unavailable", "this video has been removed", "account associated with this video has been terminated"):
		return "삭제됐거나 볼 수 없는 영상이에요."
	case isBotCheck(raw):
		return "유튜브가 이 PC의 요청을 막고 있어요. 한참 뒤 다시 받거나, 설정의 「유튜브 로그인」에서 로그인 정보를 넣어 주세요."
	case has("unsupported url", "is not a valid url"):
		return "받을 수 없는 링크예요. 유튜브 영상 주소인지 확인해 주세요."
	case has("getaddrinfo", "name or service not known", "failed to resolve", "no address associated", "network is unreachable",
		"timed out", "connection refused", "connection reset", "urlopen error", "unable to download webpage", "temporary failure in name resolution"):
		return "인터넷에 연결할 수 없어요. 연결을 확인하고 다시 시도해 주세요."
	case has("http error 403", "http error 429", "requested format is not available", "signature", "nsig", "challenge", "js runtime", "javascript runtime"):
		return "유튜브 쪽 변경으로 받지 못했어요. 설정에서 「yt-dlp 업데이트」를 누른 뒤 다시 시도해 주세요."
	case has("no space left", "disk full", "not enough space"):
		return "저장 공간이 부족해요. 디스크 공간을 확보한 뒤 다시 시도해 주세요."
	}
	line := strings.TrimSpace(raw)
	if i := strings.LastIndex(line, "ERROR:"); i >= 0 {
		line = strings.TrimSpace(line[i+6:])
	}
	if utf8.RuneCountInString(line) > 160 {
		line = string([]rune(line)[:160]) + "…"
	}
	return "받지 못했어요. (" + line + ")"
}
