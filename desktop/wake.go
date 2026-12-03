package main

import (
	"log"
	"net/http"
	"sync"
	"time"
)

// 수면 타이머·기상 알람을 돕는 엔진 쪽 일.
// - 알람·타이머가 켜져 있는 동안 PC가 절전으로 들어가지 않게 1분마다 붙잡는다(화면은 꺼져도 된다).
// - 알람 시각이 되면 창을 앞으로 가져오고 화면에 알린다. 창이 가려져 있으면 화면의 시계가 느리게 돌 수 있어서다.
type Wake struct {
	mu     sync.Mutex
	awake  bool
	ringAt time.Time
	timer  *time.Timer
}

func newWake() *Wake {
	w := &Wake{}
	go func() {
		for range time.Tick(time.Minute) {
			w.mu.Lock()
			on := w.awake
			w.mu.Unlock()
			if on {
				keepAwake()
			}
		}
	}()
	return w
}

func (w *Wake) set(awake bool, ringAt int64) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if awake && !w.awake {
		keepAwake()
	}
	w.awake = awake
	at := time.Time{}
	if ringAt > 0 {
		at = time.UnixMilli(ringAt)
	}
	if at.Equal(w.ringAt) {
		return
	}
	w.ringAt = at
	if w.timer != nil {
		w.timer.Stop()
		w.timer = nil
	}
	if at.IsZero() {
		return
	}
	d := time.Until(at)
	if d < 0 {
		d = 0
	}
	log.Printf("기상 알람: %s 에 울림", at.Format("01-02 15:04"))
	w.timer = time.AfterFunc(d, wakeWindow)
}

func (a *App) setWake(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Awake  bool  `json:"awake"`
		RingAt int64 `json:"ringAt"`
	}
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, "요청을 읽지 못했어요.")
		return
	}
	a.wake.set(in.Awake, in.RingAt)
	writeJSON(w, 200, map[string]any{"ok": true})
}

// 작은 창: 창을 작게 줄여 화면 구석에 늘 위로 띄운다. WebView2 창이 없으면(개발·브라우저로 연 경우) 화면 모양만 바뀐다.
func (a *App) getWindow(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, 200, map[string]any{"mini": windowIsMini(), "supported": windowSupported()})
}

func (a *App) setWindow(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Mini  bool   `json:"mini"`
		Style string `json:"style"`
	}
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, "요청을 읽지 못했어요.")
		return
	}
	setWindowMini(in.Mini, in.Style)
	writeJSON(w, 200, map[string]any{"mini": windowIsMini(), "supported": windowSupported()})
}
