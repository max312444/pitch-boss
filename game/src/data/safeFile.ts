// 밖에서 들어오는 파일 (남이 만든 세이브 · 내 데이터 · 이름 · 사진 목록) 을 안전하게 읽기
//  - 크기 제한: 너무 큰 파일 · 풀면 엄청 커지는 압축 파일 (압축 폭탄) 로 브라우저가 멈추지 않게
//  - JSON 읽을 때 __proto__ · constructor · prototype 키는 버림 (객체 기본 동작을 바꾸는 공격 막기)
export const MB = 1024 * 1024;

/** 파일 크기 검사 */
export function checkSize(f: Blob, max: number, what: string) {
  if (f.size > max) throw new Error(`${what} 파일이 너무 큽니다 (${Math.round(f.size / MB)}MB, 최대 ${Math.round(max / MB)}MB)`);
}

const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
/** JSON 읽기 (위험한 키는 버림) */
export function safeJson<T = unknown>(text: string): T {
  return JSON.parse(text, (k, v) => (BAD_KEYS.has(k) ? undefined : v)) as T;
}

/** gzip 이면 풀어서 글자로 (풀린 크기가 max 를 넘으면 중단). 압축 안 된 파일은 그대로 */
export async function gunzipLimited(f: Blob, max: number, what: string): Promise<string> {
  const head = new Uint8Array(await f.slice(0, 2).arrayBuffer());
  if (head[0] !== 0x1f || head[1] !== 0x8b) { checkSize(f, max, what); return await f.text(); }
  if (typeof DecompressionStream === 'undefined') throw new Error('이 브라우저는 압축 파일을 풀 수 없습니다 (최신 브라우저로 열어 주세요)');
  const reader = f.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) { await reader.cancel(); throw new Error(`${what} 파일을 풀었더니 너무 큽니다 (최대 ${Math.round(max / MB)}MB)`); }
    parts.push(value);
  }
  return await new Blob(parts as BlobPart[]).text();
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export { isObj };
/** 데이터 안 파일 경로: 영문 · 숫자 · - _ . / 만, .. 금지 */
export const safeRel = (p: unknown): p is string => typeof p === 'string' && p.length < 300 && /^[\w\-./]+$/.test(p) && !p.split('/').includes('..');
/** 이름 글자: 문자열이고 너무 길지 않게 (화면은 React 가 글자로만 보여 줘서 코드로 실행되지 않음) */
export const safeName = (v: unknown, max = 80): string | null => (typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : null);
