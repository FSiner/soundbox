// 휴대폰에 저장: 브라우저의 다운로드로 받는다. 파일 이름("가수 - 제목.mp3", "재생목록.zip")은 엔진이 정한다.
export function download(url: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = "";
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export type PhoneKind = "ios" | "android" | "other";

export function phoneKind(): PhoneKind {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/.test(ua)) return "android";
  return "other";
}

// 받은 파일이 어디에 생기는지: 휴대폰마다 말이 다르다.
export function savedWhere() {
  return phoneKind() === "ios" ? "「파일」 앱 > 다운로드" : "다운로드 폴더";
}

export function isStandalone() {
  return matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}
