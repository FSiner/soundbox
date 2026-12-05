package main

import "net/http"

// 안드로이드 앱은 유튜브 로그인(브라우저 쿠키 읽기·쿠키 파일)을 쓰지 않는다.
// 그 코드를 휴대폰용 엔진에 아예 넣지 않아, 다른 앱의 로그인 정보를 읽는 앱처럼 보이지 않게 한다.
type Login struct{}

func loadLogin(string) *Login                                    { return &Login{} }
func (l *Login) mode() string                                    { return "" }
func (l *Login) args() []string                                  { return nil }
func cookieError(string) string                                  { return "" }
func (a *App) getLogin(w http.ResponseWriter, _ *http.Request)   { notOnPhone(w) }
func (a *App) setLogin(w http.ResponseWriter, _ *http.Request)   { notOnPhone(w) }
func (a *App) clearLogin(w http.ResponseWriter, _ *http.Request) { notOnPhone(w) }

func notOnPhone(w http.ResponseWriter) {
	writeJSON(w, 404, map[string]string{"error": "휴대폰 앱에서는 쓰지 않는 기능이에요."})
}
