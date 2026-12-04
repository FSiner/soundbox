package main

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
)

// 들은 시간: 화면이 30초쯤마다 「오늘 이 곡을 몇 초 들었다」를 보내면 날짜별로 더해 둔다.
// 보관함 폴더의 listening.json 에 둔다(이 보관함에서 들은 시간. 휴대폰 앱은 자기 보관함에 따로 쌓인다).
type dayListen struct {
	Total float64            `json:"total"`
	Songs map[string]float64 `json:"songs"`
	Hours [24]float64        `json:"hours"`
}

type Listening struct {
	mu   sync.Mutex
	path string
	Days map[string]*dayListen `json:"days"`
}

var dayRe = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)
var monthRe = regexp.MustCompile(`^\d{4}-\d{2}$`)

func loadListening(dir string) *Listening {
	l := &Listening{path: filepath.Join(dir, "listening.json"), Days: map[string]*dayListen{}}
	if b, err := os.ReadFile(l.path); err == nil {
		_ = json.Unmarshal(b, l)
	}
	if l.Days == nil {
		l.Days = map[string]*dayListen{}
	}
	return l
}

func (l *Listening) saveLocked() {
	// 400일보다 오래된 날은 지운다.
	if len(l.Days) > 400 {
		keys := make([]string, 0, len(l.Days))
		for k := range l.Days {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		for _, k := range keys[:len(keys)-400] {
			delete(l.Days, k)
		}
	}
	b, err := json.Marshal(l)
	if err != nil {
		return
	}
	tmp := l.path + ".tmp"
	if os.WriteFile(tmp, b, 0o644) == nil {
		_ = os.Rename(tmp, l.path)
	}
}

func (a *App) addListen(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Day     string  `json:"day"`
		Hour    int     `json:"hour"`
		Seconds float64 `json:"seconds"`
		SongID  string  `json:"songId"`
	}
	if err := readJSON(r, &in); err != nil || !dayRe.MatchString(in.Day) || in.Seconds <= 0 {
		writeJSON(w, 400, map[string]string{"error": "들은 시간을 알아보지 못했어요."})
		return
	}
	if in.Seconds > 180 {
		in.Seconds = 180
	}
	if in.Hour < 0 || in.Hour > 23 {
		in.Hour = 0
	}
	l := a.listen
	l.mu.Lock()
	d := l.Days[in.Day]
	if d == nil {
		d = &dayListen{Songs: map[string]float64{}}
		l.Days[in.Day] = d
	}
	if d.Songs == nil {
		d.Songs = map[string]float64{}
	}
	d.Total += in.Seconds
	d.Hours[in.Hour] += in.Seconds
	if in.SongID != "" && len(in.SongID) < 80 {
		d.Songs[in.SongID] += in.Seconds
	}
	l.saveLocked()
	l.mu.Unlock()
	w.WriteHeader(204)
}

// 한 달 치: 날마다 들은 초, 시간대별 합, 많이 들은 곡, 지난달 합.
func (a *App) getListen(w http.ResponseWriter, r *http.Request) {
	month := r.URL.Query().Get("month")
	prev := r.URL.Query().Get("prev")
	if !monthRe.MatchString(month) || (prev != "" && !monthRe.MatchString(prev)) {
		writeJSON(w, 400, map[string]string{"error": "달을 알아보지 못했어요."})
		return
	}
	type songSum struct {
		ID      string  `json:"id"`
		Seconds float64 `json:"seconds"`
	}
	out := struct {
		Days      map[string]float64 `json:"days"`
		Hours     [24]float64        `json:"hours"`
		Top       []songSum          `json:"top"`
		PrevTotal float64            `json:"prevTotal"`
		First     string             `json:"first"`
	}{Days: map[string]float64{}, Top: []songSum{}}
	songs := map[string]float64{}
	l := a.listen
	l.mu.Lock()
	for k, d := range l.Days {
		if out.First == "" || k < out.First {
			out.First = k
		}
		if prev != "" && strings.HasPrefix(k, prev+"-") {
			out.PrevTotal += d.Total
		}
		if !strings.HasPrefix(k, month+"-") {
			continue
		}
		out.Days[k] = d.Total
		for h, v := range d.Hours {
			out.Hours[h] += v
		}
		for id, v := range d.Songs {
			songs[id] += v
		}
	}
	l.mu.Unlock()
	for id, v := range songs {
		out.Top = append(out.Top, songSum{id, v})
	}
	sort.Slice(out.Top, func(i, j int) bool { return out.Top[i].Seconds > out.Top[j].Seconds })
	if len(out.Top) > 10 {
		out.Top = out.Top[:10]
	}
	writeJSON(w, 200, out)
}

var yearRe = regexp.MustCompile(`^\d{4}$`)

// 한 해 치(올해 결산): 날마다 들은 초, 시간대별 합, 곡마다 들은 초, 기록이 처음 쌓인 날.
func (a *App) getListenYear(w http.ResponseWriter, r *http.Request) {
	year := r.URL.Query().Get("year")
	if !yearRe.MatchString(year) {
		writeJSON(w, 400, map[string]string{"error": "해를 알아보지 못했어요."})
		return
	}
	out := struct {
		Days  map[string]float64 `json:"days"`
		Hours [24]float64        `json:"hours"`
		Songs map[string]float64 `json:"songs"`
		First string             `json:"first"`
		Years []string           `json:"years"`
	}{Days: map[string]float64{}, Songs: map[string]float64{}, Years: []string{}}
	years := map[string]bool{}
	l := a.listen
	l.mu.Lock()
	for k, d := range l.Days {
		if d.Total > 0 {
			years[k[:4]] = true
		}
		if out.First == "" || k < out.First {
			out.First = k
		}
		if !strings.HasPrefix(k, year+"-") {
			continue
		}
		out.Days[k] = d.Total
		for h, v := range d.Hours {
			out.Hours[h] += v
		}
		for id, v := range d.Songs {
			out.Songs[id] += v
		}
	}
	l.mu.Unlock()
	for y := range years {
		out.Years = append(out.Years, y)
	}
	sort.Strings(out.Years)
	writeJSON(w, 200, out)
}
