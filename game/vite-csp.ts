// 배포판 보안 규칙 (CSP): 이 사이트 코드 · 위키미디어 사진만 허용. 혹시 글자 사이에 코드가 끼어들어도 실행되지 않게
//  - GitHub Pages 는 응답 헤더를 못 바꿔서 index.html 의 <meta> 로 넣는다 (frame-ancestors 는 meta 로는 안 됨)
//  - 개발 서버에는 넣지 않는다 (React 새로 고침 도구가 페이지 안 스크립트를 쓴다)
import type { Plugin } from 'vite';

export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",   // 화면 위치 · 크기를 style 로 바꾸는 곳이 많다 (스크립트 실행과는 상관없음)
  "img-src 'self' data: blob: https://upload.wikimedia.org",   // 내 사진 (기기 저장 blob) · 위키미디어 후보 사진
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

export function cspPlugin(): Plugin {
  return {
    name: 'pitchboss-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />\n    <meta name="referrer" content="strict-origin-when-cross-origin" />`);
    },
  };
}
