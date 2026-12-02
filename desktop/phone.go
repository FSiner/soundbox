package main

// 휴대폰 연결: 켜 두면 같은 와이파이의 휴대폰이 이 PC의 사운드박스를 연다(0.0.0.0:47824, 꺼 두면 아예 듣지 않는다).
// 처음 한 번 QR(또는 8자리 연결 번호)로 짝을 지은 휴대폰에만 기기 열쇠(쿠키)를 준다. 열쇠가 없으면 화면 파일과
// 짝짓기 말고는 아무것도 열리지 않고, 폴더 열기 같은 PC 전용 기능은 짝지은 휴대폰에서도 막힌다.
// 설정과 짝지은 기기 목록(열쇠는 해시만)은 LOCALAPPDATA\NoraeSeorap\phone.json 에 둔다.

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"math/big"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	phonePort    = 47824
	deviceCookie = "nrs_device"
	maxDevices   = 20
)

type Device struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	TokenHash string `json:"tokenHash"`
	CreatedAt int64  `json:"createdAt"`
	LastSeen  int64  `json:"lastSeen"`
}

type phoneConfig struct {
	Enabled bool     `json:"enabled"`
	Code    string   `json:"code"`
	Devices []Device `json:"devices"`
}

type Phone struct {
	mu       sync.Mutex
	path     string
	cfg      phoneConfig
	srv      *http.Server
	port     int
	err      string
	fails    []time.Time
	savedAt  time.Time
	lastSeen time.Time
}

var errLocked = errors.New("연결 번호를 여러 번 틀려서 잠시 막아 두었어요. 10분 뒤에 다시 해 주세요.")

func loadPhone(stateDir string) *Phone {
	p := &Phone{path: filepath.Join(stateDir, "phone.json")}
	if b, err := os.ReadFile(p.path); err == nil {
		_ = json.Unmarshal(b, &p.cfg)
	}
	if len(p.cfg.Code) != 8 {
		p.cfg.Code = newPairCode()
		p.saveLocked()
	}
	go p.keepAwakeLoop()
	return p
}

func (p *Phone) saveLocked() {
	b, err := json.MarshalIndent(p.cfg, "", "  ")
	if err != nil {
		return
	}
	tmp := p.path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err == nil {
		if err := os.Rename(tmp, p.path); err != nil {
			log.Printf("휴대폰 설정 저장 실패: %v", err)
		}
	}
	p.savedAt = time.Now()
}

func (p *Phone) flush() {
	p.mu.Lock()
	p.saveLocked()
	p.mu.Unlock()
}

func newPairCode() string {
	n, err := rand.Int(rand.Reader, big.NewInt(100_000_000))
	if err != nil {
		return fmt.Sprintf("%08d", time.Now().UnixNano()%100_000_000)
	}
	return fmt.Sprintf("%08d", n.Int64())
}

func hashToken(t string) string {
	h := sha256.Sum256([]byte(t))
	return hex.EncodeToString(h[:])
}

// pair: 연결 번호가 맞으면 새 기기를 올리고 그 기기의 열쇠를 돌려준다. 10분에 10번 틀리면 잠시 막는다.
func (p *Phone) pair(code, name string) (string, Device, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	now := time.Now()
	recent := p.fails[:0]
	for _, t := range p.fails {
		if now.Sub(t) < 10*time.Minute {
			recent = append(recent, t)
		}
	}
	p.fails = recent
	if len(p.fails) >= 10 {
		return "", Device{}, errLocked
	}
	if len(code) != 8 || subtle.ConstantTimeCompare([]byte(code), []byte(p.cfg.Code)) != 1 {
		p.fails = append(p.fails, now)
		return "", Device{}, errors.New("연결 번호가 맞지 않아요. PC 화면의 8자리 번호를 다시 확인해 주세요.")
	}
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", Device{}, errors.New("연결 열쇠를 만들지 못했어요. 다시 시도해 주세요.")
	}
	tok := hex.EncodeToString(b)
	d := Device{ID: newID("d_"), Name: name, TokenHash: hashToken(tok), CreatedAt: nowMs(), LastSeen: nowMs()}
	p.cfg.Devices = append(p.cfg.Devices, d)
	if len(p.cfg.Devices) > maxDevices {
		sort.Slice(p.cfg.Devices, func(i, j int) bool { return p.cfg.Devices[i].LastSeen > p.cfg.Devices[j].LastSeen })
		p.cfg.Devices = p.cfg.Devices[:maxDevices]
	}
	p.saveLocked()
	return tok, d, nil
}

// device: 요청의 기기 열쇠가 짝지은 기기의 것이면 그 기기를 돌려준다.
func (p *Phone) device(r *http.Request) (Device, bool) {
	c, err := r.Cookie(deviceCookie)
	if err != nil || len(c.Value) != 64 {
		return Device{}, false
	}
	h := hashToken(c.Value)
	p.mu.Lock()
	defer p.mu.Unlock()
	for i := range p.cfg.Devices {
		d := &p.cfg.Devices[i]
		if subtle.ConstantTimeCompare([]byte(d.TokenHash), []byte(h)) == 1 {
			d.LastSeen = nowMs()
			p.lastSeen = time.Now()
			if time.Since(p.savedAt) > 5*time.Minute {
				p.saveLocked()
			}
			return *d, true
		}
	}
	return Device{}, false
}

func (p *Phone) remove(id string) bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	for i, d := range p.cfg.Devices {
		if d.ID == id {
			p.cfg.Devices = append(p.cfg.Devices[:i], p.cfg.Devices[i+1:]...)
			p.saveLocked()
			return true
		}
	}
	return false
}

func (p *Phone) enabled() bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.cfg.Enabled
}

// keepAwakeLoop: 휴대폰이 15분 안에 사운드박스를 썼으면 PC가 절전으로 들어가지 않게 1분마다 붙잡아 둔다.
func (p *Phone) keepAwakeLoop() {
	for range time.Tick(time.Minute) {
		p.mu.Lock()
		busy := p.srv != nil && !p.lastSeen.IsZero() && time.Since(p.lastSeen) < 15*time.Minute
		p.mu.Unlock()
		if busy {
			keepAwake()
		}
	}
}

func (a *App) phoneStart() error {
	p := a.phone
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.srv != nil {
		return nil
	}
	ln, err := net.Listen("tcp4", net.JoinHostPort(a.phoneHost, strconv.Itoa(phonePort)))
	if err != nil {
		log.Printf("휴대폰 연결: %d 포트를 쓰지 못해 다른 포트로 엽니다: %v", phonePort, err)
		ln, err = net.Listen("tcp4", net.JoinHostPort(a.phoneHost, "0"))
	}
	if err != nil {
		p.err = "휴대폰 연결을 켜지 못했어요. 프로그램을 다시 열어 주세요."
		log.Printf("휴대폰 연결 실패: %v", err)
		return errors.New(p.err)
	}
	p.err = ""
	p.port = ln.Addr().(*net.TCPAddr).Port
	srv := &http.Server{Handler: a.phoneHandler(), ReadHeaderTimeout: 10 * time.Second, IdleTimeout: 2 * time.Minute}
	p.srv = srv
	go func() {
		if err := srv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Printf("휴대폰 연결 멈춤: %v", err)
		}
	}()
	log.Printf("휴대폰 연결: %s 에서 대기 중", ln.Addr())
	return nil
}

func (a *App) phoneStop() {
	p := a.phone
	p.mu.Lock()
	srv := p.srv
	p.srv, p.port = nil, 0
	p.mu.Unlock()
	if srv != nil {
		_ = srv.Close()
	}
}

type remoteKey struct{}

// remote: 휴대폰 쪽 입구로 들어온 요청. paired 가 false 면 아직 짝짓지 않은 기기다.
type remote struct {
	device Device
	paired bool
}

func remoteOf(r *http.Request) *remote {
	v, _ := r.Context().Value(remoteKey{}).(*remote)
	return v
}

// pcOnly: 폴더 열기·휴대폰 연결 관리처럼 PC 앞에서만 할 일은 휴대폰에서 막는다.
func (a *App) pcOnly(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if remoteOf(r) != nil || androidMode {
			fail(w, http.StatusForbidden, "이 기능은 PC에서만 쓸 수 있어요.")
			return
		}
		h(w, r)
	}
}

// phoneHandler: 휴대폰 쪽 입구. 화면 파일은 누구에게나, 나머지는 짝지은 기기에만 연다.
func (a *App) phoneHandler() http.Handler {
	var ui http.Handler = a.mux
	if a.dev {
		// 미리보기: 휴대폰 화면도 고치는 즉시 보이도록 화면 파일은 vite 에서 가져온다.
		u, _ := url.Parse("http://127.0.0.1:5173")
		ui = httputil.NewSingleHostReverseProxy(u)
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		path := r.URL.Path
		if !strings.HasPrefix(path, "/api/") && !strings.HasPrefix(path, "/media/") && !strings.HasPrefix(path, "/download/") {
			ui.ServeHTTP(w, r)
			return
		}
		d, ok := a.phone.device(r)
		if !ok && path != "/api/health" && path != "/api/pair" {
			if strings.HasPrefix(path, "/api/") {
				writeJSON(w, http.StatusUnauthorized, map[string]any{"error": "이 휴대폰은 아직 PC와 연결되지 않았어요.", "pair": true})
			} else {
				http.Error(w, "unauthorized", http.StatusUnauthorized)
			}
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead && r.Header.Get("X-Noraeseorap") != "1" {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		ctx := context.WithValue(r.Context(), remoteKey{}, &remote{device: d, paired: ok})
		a.mux.ServeHTTP(w, r.WithContext(ctx))
	})
}

func (a *App) pairDevice(w http.ResponseWriter, r *http.Request) {
	rm := remoteOf(r)
	if rm == nil {
		writeJSON(w, 200, map[string]bool{"ok": true})
		return
	}
	var in struct {
		Code       string `json:"code"`
		Standalone bool   `json:"standalone"`
	}
	_ = readJSON(r, &in)
	code := strings.Map(func(c rune) rune {
		if c >= '0' && c <= '9' {
			return c
		}
		return -1
	}, in.Code)
	name := deviceName(r.UserAgent())
	if in.Standalone {
		name += " · 홈 화면"
	}
	tok, d, err := a.phone.pair(code, name)
	if err != nil {
		status := http.StatusBadRequest
		if errors.Is(err, errLocked) {
			status = http.StatusTooManyRequests
		}
		fail(w, status, err.Error())
		return
	}
	http.SetCookie(w, &http.Cookie{Name: deviceCookie, Value: tok, Path: "/", MaxAge: 400 * 24 * 3600, HttpOnly: true, SameSite: http.SameSiteLaxMode})
	log.Printf("휴대폰 연결: %s (%s) 짝지음", d.Name, d.ID)
	writeJSON(w, 200, map[string]any{"ok": true, "device": map[string]string{"id": d.ID, "name": d.Name}})
}

func (a *App) unpairDevice(w http.ResponseWriter, r *http.Request) {
	if rm := remoteOf(r); rm != nil && rm.paired {
		a.phone.remove(rm.device.ID)
		http.SetCookie(w, &http.Cookie{Name: deviceCookie, Value: "", Path: "/", MaxAge: -1, HttpOnly: true, SameSite: http.SameSiteLaxMode})
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
}

func (a *App) phoneStatus(w http.ResponseWriter, r *http.Request) {
	addrs := lanAddresses()
	if a.phoneHost != "0.0.0.0" {
		addrs = []string{a.phoneHost} // 미리보기: 이 주소에서만 듣는다
	}
	p := a.phone
	p.mu.Lock()
	devs := make([]map[string]any, 0, len(p.cfg.Devices))
	for _, d := range p.cfg.Devices {
		devs = append(devs, map[string]any{"id": d.ID, "name": d.Name, "createdAt": d.CreatedAt, "lastSeen": d.LastSeen})
	}
	out := map[string]any{
		"enabled": p.cfg.Enabled, "running": p.srv != nil, "port": p.port, "error": p.err,
		"addresses": addrs, "code": p.cfg.Code, "devices": devs, "canFixFirewall": canFixFirewall, "dev": a.dev,
	}
	p.mu.Unlock()
	sort.Slice(devs, func(i, j int) bool { return devs[i]["createdAt"].(int64) > devs[j]["createdAt"].(int64) })
	writeJSON(w, 200, out)
}

func (a *App) setPhone(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Enabled bool `json:"enabled"`
	}
	if err := readJSON(r, &in); err != nil {
		fail(w, 400, "요청을 읽지 못했어요.")
		return
	}
	p := a.phone
	p.mu.Lock()
	p.cfg.Enabled = in.Enabled
	p.saveLocked()
	p.mu.Unlock()
	if in.Enabled {
		if err := a.phoneStart(); err != nil {
			fail(w, 500, err.Error())
			return
		}
	} else {
		a.phoneStop()
	}
	a.phoneStatus(w, r)
}

func (a *App) newPhoneCode(w http.ResponseWriter, r *http.Request) {
	p := a.phone
	p.mu.Lock()
	p.cfg.Code = newPairCode()
	p.fails = nil
	p.saveLocked()
	p.mu.Unlock()
	a.phoneStatus(w, r)
}

func (a *App) removeDevice(w http.ResponseWriter, r *http.Request) {
	a.phone.remove(r.PathValue("id"))
	a.phoneStatus(w, r)
}

func (a *App) fixFirewall(w http.ResponseWriter, r *http.Request) {
	if err := allowFirewall(); err != nil {
		fail(w, 400, err.Error())
		return
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
}

var virtualNIC = []string{"vethernet", "virtualbox", "vmware", "vmnet", "hyper-v", "wsl", "docker", "tailscale", "zerotier", "vpn", "tap-", "tun", "bluetooth", "veth", "virbr", "br-"}

// lanAddresses: 휴대폰이 찾아올 이 PC의 와이파이·랜 주소. 인터넷으로 나가는 쪽을 맨 앞에 두고, 가상 어댑터는 뺀다.
func lanAddresses() []string {
	primary := ""
	if c, err := net.Dial("udp4", "192.0.2.1:9"); err == nil { // UDP 는 연결만 정하고 아무것도 보내지 않는다
		if ua, ok := c.LocalAddr().(*net.UDPAddr); ok {
			primary = ua.IP.String()
		}
		_ = c.Close()
	}
	real, virtual := []string{}, []string{}
	ifaces, _ := net.Interfaces()
	for _, ifc := range ifaces {
		if ifc.Flags&net.FlagUp == 0 || ifc.Flags&net.FlagLoopback != 0 {
			continue
		}
		name := strings.ToLower(ifc.Name)
		isVirtual := false
		for _, v := range virtualNIC {
			if strings.Contains(name, v) {
				isVirtual = true
				break
			}
		}
		addrs, _ := ifc.Addrs()
		for _, ad := range addrs {
			ipn, ok := ad.(*net.IPNet)
			if !ok {
				continue
			}
			ip := ipn.IP.To4()
			if ip == nil || !ip.IsPrivate() {
				continue
			}
			s := ip.String()
			switch {
			case isVirtual:
				virtual = append(virtual, s)
			case s == primary:
				real = append([]string{s}, real...)
			default:
				real = append(real, s)
			}
		}
	}
	if len(real) == 0 {
		real = virtual
	}
	if len(real) == 0 && primary != "" && net.ParseIP(primary).IsPrivate() {
		real = []string{primary}
	}
	return real
}

var androidModel = regexp.MustCompile(`Android [\d.]+; ([^;)]+)`)

// deviceName: PC 화면의 '연결된 휴대폰' 목록에 보일 이름.
func deviceName(ua string) string {
	switch {
	case strings.Contains(ua, "iPhone"):
		return "iPhone"
	case strings.Contains(ua, "iPad"):
		return "iPad"
	case strings.Contains(ua, "Android"):
		if m := androidModel.FindStringSubmatch(ua); m != nil {
			model := strings.TrimSpace(strings.SplitN(m[1], " Build", 2)[0])
			if strings.HasPrefix(model, "SM-") {
				return "갤럭시 " + model
			}
			if model != "" && model != "K" && model != "wv" {
				return model
			}
		}
		if strings.Contains(ua, "SamsungBrowser") {
			return "갤럭시"
		}
		return "Android 휴대폰"
	case strings.Contains(ua, "Macintosh"):
		return "Mac 또는 iPad"
	case strings.Contains(ua, "Windows"):
		return "Windows PC"
	}
	return "휴대폰"
}

func pcName() string {
	h, err := os.Hostname()
	if err != nil {
		return ""
	}
	return h
}
