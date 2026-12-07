package main

// 휴대폰에 저장: 노래 파일을 휴대폰이 받기 좋은 이름("가수 - 제목.mp3")으로 내려 준다.
// MP3 는 사운드박스의 제목·가수·표지로 태그를 새로 붙여 휴대폰 음악 앱에서도 그대로 보이게 한다.
// 여러 곡은 ZIP 하나로 묶는다. 재생목록은 앨범 이름 = 재생목록 이름, 곡 번호 = 순서라서 음악 앱에서도 순서대로 나온다.

import (
	"archive/zip"
	"bytes"
	"compress/flate"
	"fmt"
	"io"
	"log"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
	"unicode/utf16"
)

type tagInfo struct {
	album        string
	genre        string
	track, total int
}

func exportName(s Song) string {
	t := strings.TrimSpace(s.Title)
	if a := strings.TrimSpace(s.Artist); a != "" && !strings.Contains(strings.ToLower(t), strings.ToLower(a)) {
		t = a + " - " + t
	}
	return safeFileName(t)
}

// attachment: 한글 파일 이름이 휴대폰 브라우저에서도 그대로 저장되게 RFC 5987 로 적는다.
func attachment(name string) string {
	ascii := strings.Map(func(r rune) rune {
		if r < 0x20 || r > 0x7e || r == '"' || r == '\\' {
			return '_'
		}
		return r
	}, name)
	var enc strings.Builder
	for _, c := range []byte(name) {
		if c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || strings.IndexByte("-._~", c) >= 0 {
			enc.WriteByte(c)
		} else {
			fmt.Fprintf(&enc, "%%%02X", c)
		}
	}
	return fmt.Sprintf(`attachment; filename="%s"; filename*=UTF-8''%s`, ascii, enc.String())
}

// id3Size: 파일 맨 앞 ID3v2 태그(여러 개가 이어질 수도 있다)의 길이.
func id3Size(f io.ReaderAt) int64 {
	var off int64
	for i := 0; i < 4; i++ {
		var h [10]byte
		if _, err := f.ReadAt(h[:], off); err != nil {
			break
		}
		if string(h[:3]) != "ID3" || h[3] == 0xFF || h[4] == 0xFF || (h[6]|h[7]|h[8]|h[9])&0x80 != 0 {
			break
		}
		off += 10 + (int64(h[6])<<21 | int64(h[7])<<14 | int64(h[8])<<7 | int64(h[9]))
		if h[5]&0x10 != 0 {
			off += 10
		}
	}
	return off
}

// buildID3: 대부분의 휴대폰 음악 앱이 읽는 ID3v2.3 태그(UTF-16 글자, JPEG 표지).
func buildID3(title, artist string, ti tagInfo, cover []byte) []byte {
	var frames bytes.Buffer
	frame := func(id string, body []byte) {
		n := len(body)
		frames.WriteString(id)
		frames.Write([]byte{byte(n >> 24), byte(n >> 16), byte(n >> 8), byte(n), 0, 0})
		frames.Write(body)
	}
	text := func(id, v string) {
		v = strings.TrimSpace(v)
		if v == "" {
			return
		}
		body := []byte{1, 0xFF, 0xFE}
		for _, c := range utf16.Encode([]rune(v)) {
			body = append(body, byte(c), byte(c>>8))
		}
		frame(id, body)
	}
	text("TIT2", title)
	text("TPE1", artist)
	text("TALB", ti.album)
	text("TPE2", appTitle)
	text("TCON", ti.genre)
	if ti.track > 0 {
		text("TRCK", fmt.Sprintf("%d/%d", ti.track, ti.total))
	}
	if len(cover) > 0 {
		body := append([]byte{0}, "image/jpeg"...)
		body = append(body, 0, 3, 0) // 표지(앞면), 설명 없음
		frame("APIC", append(body, cover...))
	}
	n := frames.Len()
	head := []byte{'I', 'D', '3', 3, 0, 0, byte(n >> 21 & 0x7f), byte(n >> 14 & 0x7f), byte(n >> 7 & 0x7f), byte(n & 0x7f)}
	return append(head, frames.Bytes()...)
}

// openExport: 내보낼 노래 파일을 열고, MP3 면 새 태그와 원래 태그 뒤 위치를 함께 돌려준다.
func (a *App) openExport(s Song, ti tagInfo, catName map[string]string) (f *os.File, tag []byte, size int64, err error) {
	f, err = os.Open(filepath.Join(a.paths.Songs, s.File))
	if err != nil {
		return nil, nil, 0, err
	}
	st, err := f.Stat()
	if err != nil {
		f.Close()
		return nil, nil, 0, err
	}
	size = st.Size()
	if strings.EqualFold(filepath.Ext(s.File), ".mp3") {
		skip := id3Size(f)
		var cover []byte
		if s.Cover != "" {
			if b, err := os.ReadFile(filepath.Join(a.paths.Covers, s.Cover)); err == nil && len(b) < 4<<20 {
				cover = b
			}
		}
		if ti.genre == "" {
			ti.genre = catName[s.CategoryID]
		}
		tag = buildID3(s.Title, s.Artist, ti, cover)
		if _, err := f.Seek(skip, io.SeekStart); err != nil {
			f.Close()
			return nil, nil, 0, err
		}
		size = size - skip + int64(len(tag))
	}
	return f, tag, size, nil
}

func (a *App) categoryNames() map[string]string {
	lib := a.store.Snapshot()
	m := map[string]string{}
	for _, c := range lib.Categories {
		m[c.ID] = c.Name
	}
	return m
}

func (a *App) downloadSong(w http.ResponseWriter, r *http.Request) {
	s, ok := a.store.Song(r.PathValue("id"))
	if !ok {
		http.NotFound(w, r)
		return
	}
	f, tag, size, err := a.openExport(s, tagInfo{album: appTitle}, a.categoryNames())
	if err != nil {
		http.Error(w, "노래 파일을 찾지 못했어요.", http.StatusNotFound)
		return
	}
	defer f.Close()
	typ := mime.TypeByExtension("." + s.Format)
	if typ == "" {
		typ = "application/octet-stream"
	}
	w.Header().Set("Content-Type", typ)
	w.Header().Set("Content-Length", strconv.FormatInt(size, 10))
	w.Header().Set("Content-Disposition", attachment(exportName(s)+"."+s.Format))
	w.Header().Set("Cache-Control", "no-store")
	if r.Method == http.MethodHead {
		return
	}
	_, _ = w.Write(tag)
	_, _ = io.Copy(w, f)
}

// downloadPack: 재생목록·카테고리·고른 곡을 ZIP 하나로. 압축을 풀면 폴더 하나에 노래가 모인다.
func (a *App) downloadPack(w http.ResponseWriter, r *http.Request) {
	lib := a.store.Snapshot()
	catName := map[string]string{}
	for _, c := range lib.Categories {
		catName[c.ID] = c.Name
	}
	byID := map[string]Song{}
	for _, s := range lib.Songs {
		byID[s.ID] = s
	}
	var songs []Song
	name, album, numbered := "", "", false
	switch kind, id := r.PathValue("kind"), r.PathValue("id"); kind {
	case "playlist":
		for _, p := range lib.Playlists {
			if p.ID == id {
				name, album, numbered = p.Name, p.Name, true
				for _, sid := range p.SongIDs {
					if s, ok := byID[sid]; ok {
						songs = append(songs, s)
					}
				}
			}
		}
	case "category":
		if id == "none" {
			name = "미분류"
			id = ""
		} else {
			name = catName[id]
		}
		if name != "" {
			album = name
			for _, s := range lib.Songs {
				if s.CategoryID == id {
					songs = append(songs, s)
				}
			}
		}
	case "songs":
		for _, sid := range strings.Split(r.URL.Query().Get("ids"), ",") {
			if s, ok := byID[sid]; ok {
				songs = append(songs, s)
			}
		}
		name, album = fmt.Sprintf("%s %d곡", appTitle, len(songs)), appTitle
	}
	kept := songs[:0]
	for _, s := range songs {
		if _, err := os.Stat(filepath.Join(a.paths.Songs, s.File)); err == nil {
			kept = append(kept, s)
		}
	}
	songs = kept
	if len(songs) == 0 {
		fail(w, http.StatusNotFound, "저장할 노래가 없어요.")
		return
	}

	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Content-Disposition", attachment(safeFileName(name)+".zip"))
	w.Header().Set("Cache-Control", "no-store")
	if r.Method == http.MethodHead {
		return
	}
	zw := zip.NewWriter(w)
	// MP3 는 거의 줄지 않으니 가장 빠른 압축만 쓴다(압축 방식이어야 휴대폰의 어떤 압축 풀기 앱도 읽는다).
	zw.RegisterCompressor(zip.Deflate, func(out io.Writer) (io.WriteCloser, error) { return flate.NewWriter(out, flate.BestSpeed) })
	width := len(strconv.Itoa(len(songs)))
	if width < 2 {
		width = 2
	}
	used := map[string]bool{}
	var m3u strings.Builder
	m3u.WriteString("#EXTM3U\n")
	for i, s := range songs {
		base := exportName(s)
		ti := tagInfo{album: album}
		if numbered {
			base = fmt.Sprintf("%0*d %s", width, i+1, base)
			ti.track, ti.total = i+1, len(songs)
		}
		fname := base + "." + s.Format
		for n := 2; used[strings.ToLower(fname)]; n++ {
			fname = fmt.Sprintf("%s (%d).%s", base, n, s.Format)
		}
		used[strings.ToLower(fname)] = true

		f, tag, _, err := a.openExport(s, ti, catName)
		if err != nil {
			continue
		}
		mod := time.UnixMilli(s.AddedAt)
		if s.AddedAt == 0 {
			mod = time.Now()
		}
		out, err := zw.CreateHeader(&zip.FileHeader{Name: fname, Method: zip.Deflate, Modified: mod})
		if err == nil {
			_, err = out.Write(tag)
		}
		if err == nil {
			_, err = io.Copy(out, f)
		}
		f.Close()
		if err != nil {
			log.Printf("휴대폰에 저장 중단(%s): %v", name, err)
			return
		}
		fmt.Fprintf(&m3u, "#EXTINF:%d,%s\n%s\n", int(s.Duration), exportName(s), fname)
	}
	if numbered {
		hdr := &zip.FileHeader{Name: safeFileName(name) + ".m3u8", Method: zip.Deflate, Modified: time.Now()}
		if out, err := zw.CreateHeader(hdr); err == nil {
			_, _ = io.WriteString(out, m3u.String())
		}
	}
	if err := zw.Close(); err != nil {
		log.Printf("휴대폰에 저장 마무리 실패(%s): %v", name, err)
	}
}
