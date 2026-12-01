// 협상 인내심 (선수 개인 계약 · 재계약 · 내 선수를 사려는 구단의 역제안): 횟수 제한 대신 인내심이 바닥나면 결렬
//  - 이적료 협상 (파는 구단) 은 negotiation.ts 의 같은 방식 (mood)
//  - 한 번 거절할 때 깎이는 양: 기본 10 + 원하는 값과의 차이 비율 × 60 (최대 +35), 성격 (기질 temperament 1~20: 침착할수록 덜)
//    예: 차이 2% → 약 11 (9번쯤), 10% → 약 16 (6번쯤), 30% 이상 → 약 28 (3~4번)

/** 처음 인내심 */
export const PATIENCE_START = 100;
/** 이 아래로 떨어지면 마지막 양보 (사는 구단은 낼 수 있는 최대 금액까지) */
export const PATIENCE_LAST = 25;

/** 거절 한 번에 깎이는 인내심 */
export function patienceHit(gap: number, temper = 10): number {
  const base = 10 + Math.min(35, Math.max(0, gap) * 60);
  const t = Math.max(1, Math.min(20, temper));
  return Math.round(base * (1.3 - (t / 20) * 0.6));   // 기질 1 → ×1.27 · 10 → ×1 · 20 → ×0.7
}

export const patienceLabel = (v: number) => (v >= 60 ? '여유 있음' : v >= 30 ? '짜증 내는 중' : '곧 협상을 끝냄');
