// 차출 대비 기준: 대표 차출 (겨울 대륙 대회) 로 선수가 빠졌을 때 남은 선수로 이만큼은 있어야 한다
//  스트라이커 3 · 윙어 4 · 중앙 미드필더 6 · 수비수 7 · 골키퍼 2 (모두 '이상')
//  - 평소에는 강제하지 않는다 (주급 부담). 차출로 빠진 선수를 뺀 인원이 모자랄 때만 이사회가 대책을 낸다 (cover.ts)
//  - 세는 법: 주 포지션 + 능력이 깎이지 않는 보조 포지션 (ratings.ts altPositions). 한 선수가 두 묶음을 함께 채울 수 있다
//    (실제 데이터는 윙어가 ST · AM 으로 적힌 경우가 많아 주 포지션만 세면 대부분 구단이 모자람)
import type { Position } from '../data/types';
import type { PlayerState, World } from './types';
import { altPositions } from './ratings';

export type SpecGroup = 'ST' | 'W' | 'MF' | 'DF' | 'GK';
export const SPEC: Record<SpecGroup, number> = { ST: 3, W: 4, MF: 6, DF: 7, GK: 2 };
export const SPEC_KO: Record<SpecGroup, string> = { ST: '스트라이커', W: '윙어', MF: '중앙 미드필더', DF: '수비수', GK: '골키퍼' };
export const SPEC_POS: Record<SpecGroup, Position[]> = { ST: ['ST'], W: ['LW', 'RW', 'LM', 'RM'], MF: ['DM', 'CM', 'AM'], DF: ['CB', 'LB', 'RB', 'LWB', 'RWB'], GK: ['GK'] };

/** 포지션 → 묶음 */
export function specGroup(pos: Position): SpecGroup {
  for (const g of Object.keys(SPEC_POS) as SpecGroup[]) if (SPEC_POS[g].includes(pos)) return g;
  return 'MF';
}

/** 이 선수가 채울 수 있는 묶음 (주 포지션 + 보조 포지션) */
export function coverOf(p: PlayerState): Set<SpecGroup> {
  return new Set([p.pos, ...altPositions(p)].map(specGroup));
}

/** 묶음별 인원 */
export function specCounts(players: PlayerState[]): Record<SpecGroup, number> {
  const n: Record<SpecGroup, number> = { ST: 0, W: 0, MF: 0, DF: 0, GK: 0 };
  for (const p of players) for (const g of coverOf(p)) n[g]++;
  return n;
}

/** 모자란 묶음 (골키퍼 먼저 · 모자란 수가 큰 순) */
export function specShort(players: PlayerState[]): { g: SpecGroup; have: number; need: number }[] {
  const n = specCounts(players);
  return (Object.keys(SPEC) as SpecGroup[]).filter((g) => n[g] < SPEC[g])
    .map((g) => ({ g, have: n[g], need: SPEC[g] }))
    .sort((a, b) => +(b.g === 'GK') - +(a.g === 'GK') || (b.need - b.have) - (a.need - a.have));
}

/** 대표 차출 중인 선수를 뺀 남은 인원으로 모자란 묶음 (차출 중인 선수가 없으면 빈 목록 — 평소에는 따지지 않음) */
export function callupShort(w: World, clubId: string): { g: SpecGroup; have: number; need: number }[] {
  const ps = w.clubs[clubId].squad.map((id) => w.players[id]).filter(Boolean);
  if (!ps.some((p) => p.away)) return [];
  return specShort(ps.filter((p) => !p.away));
}
