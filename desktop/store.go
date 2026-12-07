package main

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"sort"
	"strings"
	"sync"
	"time"
)

type Category struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Color     string `json:"color"`
	CreatedAt int64  `json:"createdAt"`
}

type Song struct {
	ID         string  `json:"id"`
	VideoID    string  `json:"videoId"`
	Title      string  `json:"title"`
	Artist     string  `json:"artist"`
	Duration   float64 `json:"duration"`
	Format     string  `json:"format"`
	File       string  `json:"file"`
	Cover      string  `json:"cover"`
	CategoryID string  `json:"categoryId"`
	SourceURL  string  `json:"sourceUrl"`
	Size       int64   `json:"size"`
	AddedAt    int64   `json:"addedAt"`
	// 소리 크기(LUFS, 곡 전체 평균). 아직 안 쟀으면 없음. 재지 못한 파일은 LoudFail.
	Loudness *float64 `json:"loudness,omitempty"`
	LoudFail bool     `json:"loudFail,omitempty"`
	// 소리가 실제로 나는 구간 [시작, 끝](초). 앞뒤 무음 건너뛰기에 쓴다. 아직 안 쟀으면 없음.
	Edges *[2]float64 `json:"edges,omitempty"`
}

type Playlist struct {
	ID        string   `json:"id"`
	Name      string   `json:"name"`
	SongIDs   []string `json:"songIds"`
	CreatedAt int64    `json:"createdAt"`
}

type Library struct {
	Version    int        `json:"version"`
	Categories []Category `json:"categories"`
	Songs      []Song     `json:"songs"`
	Playlists  []Playlist `json:"playlists"`
}

// Store: library.json 하나에 전부 담는다. 쓸 때는 임시 파일에 쓰고 바꿔 끼우며, 직전 내용은 .bak 으로 남긴다.
type Store struct {
	mu   sync.Mutex
	path string
	lib  Library
	rev  int64 // 저장할 때마다 1씩 오른다: PC 창과 휴대폰이 서로 바꾼 것을 알아채 다시 읽는다
}

func openStore(path string) (*Store, error) {
	s := &Store{path: path, rev: time.Now().UnixMilli()}
	b, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		if bak, err2 := os.ReadFile(path + ".bak"); err2 == nil && json.Unmarshal(bak, &s.lib) == nil {
			s.normalize()
			return s, s.saveLocked()
		}
		s.lib = Library{Version: 1}
		s.normalize()
		return s, s.saveLocked()
	}
	if err != nil {
		return nil, fmt.Errorf("보관함 파일을 읽지 못했어요: %w", err)
	}
	if err := json.Unmarshal(b, &s.lib); err != nil {
		bak, err2 := os.ReadFile(path + ".bak")
		if err2 != nil || json.Unmarshal(bak, &s.lib) != nil {
			return nil, fmt.Errorf("보관함 파일(%s)이 손상됐어요: %w", path, err)
		}
		_ = os.WriteFile(fmt.Sprintf("%s.broken-%d", path, time.Now().Unix()), b, 0o644)
		s.normalize()
		return s, s.saveLocked()
	}
	s.normalize()
	return s, nil
}

func (s *Store) normalize() {
	if s.lib.Version == 0 {
		s.lib.Version = 1
	}
	if s.lib.Categories == nil {
		s.lib.Categories = []Category{}
	}
	if s.lib.Songs == nil {
		s.lib.Songs = []Song{}
	}
	if s.lib.Playlists == nil {
		s.lib.Playlists = []Playlist{}
	}
	for i := range s.lib.Playlists {
		if s.lib.Playlists[i].SongIDs == nil {
			s.lib.Playlists[i].SongIDs = []string{}
		}
	}
}

func (s *Store) saveLocked() error {
	b, err := json.MarshalIndent(s.lib, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o644); err != nil {
		return err
	}
	if old, err := os.ReadFile(s.path); err == nil {
		_ = os.WriteFile(s.path+".bak", old, 0o644)
	}
	if err := os.Rename(tmp, s.path); err != nil {
		return err
	}
	s.rev++
	return nil
}

func (s *Store) Rev() int64 {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.rev
}

// Update 는 fn 이 실패하거나 저장이 실패하면 메모리 상태도 되돌린다.
func (s *Store) Update(fn func(l *Library) error) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	before, _ := json.Marshal(s.lib)
	err := fn(&s.lib)
	if err == nil {
		s.normalize()
		err = s.saveLocked()
	}
	if err != nil {
		var restored Library
		if json.Unmarshal(before, &restored) == nil {
			s.lib = restored
			s.normalize()
		}
	}
	return err
}

func (s *Store) Snapshot() Library {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out Library
	b, _ := json.Marshal(s.lib)
	_ = json.Unmarshal(b, &out)
	sort.SliceStable(out.Songs, func(i, j int) bool { return out.Songs[i].AddedAt > out.Songs[j].AddedAt })
	return out
}

func (s *Store) Song(id string) (Song, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, x := range s.lib.Songs {
		if x.ID == id {
			return x, true
		}
	}
	return Song{}, false
}

func (s *Store) FindVideo(videoID, format string) (Song, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, x := range s.lib.Songs {
		if x.VideoID == videoID && sameFormat(x.Format, format) {
			return x, true
		}
	}
	return Song{}, false
}

// AddSongsToPlaylist 는 받은 노래를 재생목록 끝에 붙인다. 재생목록이 없으면 아무것도 하지 않는다.
func (s *Store) AddSongsToPlaylist(pid string, ids []string) {
	if pid == "" || len(ids) == 0 {
		return
	}
	_ = s.Update(func(l *Library) error {
		for i := range l.Playlists {
			if p := &l.Playlists[i]; p.ID == pid {
				p.SongIDs = append(p.SongIDs, existingSongs(l, ids, p.SongIDs)...)
			}
		}
		return nil
	})
}

func (s *Store) CategoryExists(id string) bool {
	if id == "" {
		return true
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, c := range s.lib.Categories {
		if c.ID == id {
			return true
		}
	}
	return false
}

func newID(prefix string) string {
	b := make([]byte, 6)
	_, _ = rand.Read(b)
	return prefix + hex.EncodeToString(b)
}

func nowMs() int64 { return time.Now().UnixMilli() }

func sameName(a, b string) bool {
	return strings.EqualFold(strings.TrimSpace(a), strings.TrimSpace(b))
}
