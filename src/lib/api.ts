// 사운드박스 엔진과 이야기하는 한 곳. PC 창에서는 같은 PC(127.0.0.1)의 엔진, 휴대폰에서는 와이파이 건너 PC의 엔진이다.
// 바꾸는 요청에는 표시 헤더를 붙인다(다른 사이트가 몰래 보내는 요청을 엔진이 걸러 낸다).
let remote = false;

export function setRemote(v: boolean) {
  remote = v;
}

export const UNPAIRED_EVENT = "ns:unpaired";

// 엔진(휴대폰에서는 PC)에 닿지 못했다. 엔진이 받아 보고 거절한 것과 나눠서, 끊긴 것만 다시 붙기를 기다린다.
export class OfflineError extends Error {}

const offline = () =>
  new OfflineError(
    remote
      ? "PC와 연결이 끊겼어요. PC에서 사운드박스가 켜져 있는지, 휴대폰이 같은 와이파이에 있는지 확인해 주세요."
      : "사운드박스 엔진과 연결이 끊겼어요. 프로그램을 다시 열어 주세요.",
  );

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = init.method ?? "GET";
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: method === "GET" ? {} : { "Content-Type": "application/json", "X-Noraeseorap": "1" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw offline();
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* 본문이 JSON 이 아닐 때 */
  }
  if (!res.ok) {
    const body = data as { error?: string; pair?: boolean } | null;
    // PC에서 이 휴대폰의 연결을 끊었으면 연결 화면으로 돌아간다.
    if (res.status === 401 && body?.pair) window.dispatchEvent(new Event(UNPAIRED_EVENT));
    // 엔진의 말 없이 온 5xx 는 엔진이 아니라 중간(미리보기 연결 등)이 대신 답한 것이다.
    if (res.status >= 500 && !body?.error) throw offline();
    throw new Error(body?.error || `요청을 처리하지 못했어요. (${res.status})`);
  }
  return data as T;
}
