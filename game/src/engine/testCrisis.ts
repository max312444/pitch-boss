// 테스트 도우미: 감독 위기 만들기 (꼴찌 · 리그 12경기 연패) — 시즌 중 해임은 신뢰도 + 위기가 함께여야 해서 (manager.ts sackRisk)
//  게임 코드에서는 쓰지 않는다 (*.test.ts 만)
import type { World } from './types';

export function crisis(w: World, club: string) {
  const lg = w.clubs[club].league;
  const t = w.competitions[lg].table;
  // 순위: 이 구단이 꼴찌, 모두 10경기
  Object.keys(t).filter((c) => c !== club).forEach((c, i) => Object.assign(t[c], { p: 10, pts: 60 - i }));
  Object.assign(t[club], { p: 10, pts: 0 });
  // 리그 12경기 연패 (부임 10경기 유예가 지나고 최근 6경기 승점 0)
  const fx = w.competitions[lg].fixtures.filter((f) => f.home === club || f.away === club).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 12);
  for (const f of fx) f.result = { homeGoals: f.home === club ? 0 : 2, awayGoals: f.home === club ? 2 : 0 } as never;
}
