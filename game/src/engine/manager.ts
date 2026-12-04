// 감독 (사용자): 계약 · 이사회 신뢰도 · 재계약 · 다른 구단 제안 (러브콜) · 경질 · 구단 이동 · 따라오는 선수
//  - 시즌 중 다른 구단 제안 수락 = 사전 합의: 시즌 끝까지 지금 구단을 맡고 새 시즌에 옮긴다 (소식이 알려져 이사회 관계 · 팬 여론 조금 ↓)
//  - 선임 조건: 지금 구단 선수 최대 3명을 데려가는 조건 (감독과 사이 60 이상 · 새 구단 수준 · 예산 · 주급 여유). 새 구단이 여름에 시장가로 사 온다
//  - 시즌 중 경질: 신뢰도가 낮은 것만으로는 안 되고 위기 (강등권 · 목표보다 5위 이상 아래 · 최근 6경기 승점 4 이하) 가 함께여야. 부임 10경기는 유예
//  - 다른 구단 제안: 감독을 바꾸고 싶은 구단만 (자기 목표보다 4위 이상 아래 · 강등권 · 봄에 목표 못 미침)
//  - 감독 연봉은 다루지 않는다
//  - 실업 상태는 없다: 경질 · 계약 만료 · 재계약 거절이면 갈 수 있는 구단 몇 곳 중 하나를 고른다 (pendingJob)
import { patienceOf } from './gameSettings';
import type { GameEvent, PlayerState, SeasonRecord, World } from './types';
import type { Rng } from './rng';
import { overall } from './ratings';
import { sortTable } from './standings';
import { levelOf, nationOf, pairRule } from './pyramid';
import { relationOf } from './board';
import { ageOn } from './condition';
import { hireManager, placeDisplaced } from './managers';
import { canAfford, completeTransfer, marketValue, wageDemand, windowOpen } from './transfer';
import { ownerGoalSeasonEnd } from './myclub';

export interface ManagerOffer { club: string; date: string; until: string; kind: 'offer' | 'renew'; years: number }
export interface ManagerStint { club: string; from: string; to: string | null; why?: 'offer' | 'sacked' | 'expired' | 'declined'; titles?: string[] }
export interface ManagerState {
  /** 감독 명성 0~100 (제안 오는 구단 수준) */
  reputation: number;
  /** 계약 만료일 */
  contract: string;
  /** 이사회 신뢰도 0~100 (성적: 경질 · 재계약) */
  confidence: number;
  /** 이사회 관계 0~100 (예산 분배 · 요청 승인, board.ts) */
  relation?: number;
  /** 최근 거절된 요청 날짜 · 종류별 마지막 요청 날짜 */
  denials?: string[];
  lastAsk?: Partial<Record<'transfer' | 'wage' | 'facility', string>>;
  /** 팬 여론 0~100 (감독에 대한 여론, boardEvents.ts) */
  fanMood?: number;
  /** 답을 기다리는 이사회 이벤트 · 마지막 이벤트 날짜 · 약속 (유스 기용 · 이사회가 원하는 선수) · 다음 시즌 예산 감점 · 우승 보너스 */
  boardEvent?: import('./boardEvents').BoardEvent;
  lastBoardEvent?: string;
  /** 차출 대비 제안을 이미 낸 묶음 · 날짜 ("W:2024-02-09", cover.ts) */
  coverAsked?: string[];
  /** 이적시장 팁: 이미 보여 준 팁 열쇠 (tips.ts) */
  tipsSeen?: string[];
  youthPledge?: { until: string; base: number };
  wanted?: { player: string; players?: string[]; until: string };
  /** 이사회 단기 목표 (30일 리그 경기당 승점 1.5) · 주급 줄이기 약속 · 연속 무패 · 연속 패배 */
  formPledge?: { until: string; pts: number; played: number };
  wageCutPledge?: { until: string };
  streak?: { unbeaten: number; losses: number };
  budgetPenalty?: number;
  titleBonus?: number;
  /** 기자회견 (답을 기다리는) · 마지막 기자회견 날짜 · 도발한 경기 (press.ts) */
  press?: import('./press').PressConference;
  lastPress?: string;
  boast?: string;
  /** 지금 구단에 온 날 */
  since: string;
  history: ManagerStint[];
  offers: ManagerOffer[];
  /** 다른 구단 제안 받기 (이적 희망) */
  open?: boolean;
  /** 이번 계약 재계약 결정 (renew: 제안함 · none: 안 함 · declined: 감독이 거절) */
  renewal?: { contract: string; result: 'renew' | 'none' | 'declined' };
  /** 시즌 끝에 경질 */
  sackAtEnd?: boolean;
  /** 경질 이유 (받은편지함에 보임) */
  sackWhy?: string;
  /** 2부 강등권으로 끝난 마지막 시즌 (3부가 게임에 없어 잔류 · 벌칙. 다음 시즌도 그러면 경질) */
  dropSeason?: string;
  /** 새 구단을 골라야 함 (계속 진행 막음) */
  pendingJob?: { reason: 'sacked' | 'expired' | 'declined'; clubs: string[] };
  /** 감독을 따라 이적하고 싶어 하는 선수 (다음 이적시장에 처리). deal: 선임 조건으로 새 구단이 약속한 영입 */
  followers?: { player: string; from: string; to: string; until: string; deal?: boolean }[];
  /** 시즌 중 수락한 다른 구단 (시즌이 끝나면 이동) · 데려갈 선수 */
  pendingMove?: { club: string; date: string; players: string[] };
  /** 목표보다 5위 이상 못 미친 마지막 시즌 (두 시즌 연속이면 경질) */
  missSeason?: string;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const shuffle = <T,>(rng: Rng, arr: T[]) => arr.map((x) => [rng.next(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
const addDays = (d: string, n: number) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
/** 시즌이 끝나는 해 (2025-26 → 2026) */
const endYear = (season: string) => +season.slice(0, 4) + 1;
const strength = (w: World, club: string) => {
  const top = w.clubs[club].squad.map((id) => overall(w.players[id])).sort((a, b) => b - a).slice(0, 11);
  return top.reduce((a, b) => a + b, 0) / Math.max(1, top.length);
};

/** 이사회 목표 순위 (주전 전력 순위로, 화면 '이사회 기대' 와 같은 규칙) */
export function boardTarget(w: World, club = w.userClubId): number {
  const lg = w.clubs[club].league;
  const ids = Object.keys(w.competitions[lg]?.table ?? {});
  if (!ids.length) return 1;
  const n = ids.length;
  const rank = [...ids].sort((a, b) => strength(w, b) - strength(w, a)).indexOf(club) + 1;
  if (levelOf(lg) >= 2) return rank <= 2 ? 2 : rank <= 6 ? 6 : rank <= n - 6 ? Math.ceil(n / 2) : n - 3;
  return rank === 1 ? 1 : rank <= 4 ? 4 : rank <= 7 ? 7 : rank <= n - 6 ? Math.ceil(n / 2) : n - 3;
}

/** 감독 정보 (옛 세이브면 지금 만든다) */
export function ensureManager(w: World): ManagerState {
  if (!w.manager) {
    const c = w.clubs[w.userClubId];
    w.manager = {
      reputation: clamp(Math.round(c.reputation - 5), 30, 95),
      contract: `${endYear(w.season) + 2}-06-30`,
      confidence: 60, since: w.date,
      history: [{ club: c.id, from: w.date, to: null }], offers: [],
    };
  }
  return w.manager;
}

export const confidenceLabel = (v: number) => (v >= 80 ? '매우 높음' : v >= 60 ? '높음' : v >= 40 ? '보통' : v >= 25 ? '낮음' : '위험');

/** 제안할 만한 구단 (감독 명성 근처, 1 · 2부) */
function candidates(w: World, lo: number, hi: number, exclude: string[]): string[] {
  return Object.values(w.clubs)
    .filter((c) => w.competitions[c.league] && !exclude.includes(c.id) && c.reputation >= lo && c.reputation <= hi && !c.id.startsWith('nt-'))
    .map((c) => c.id);
}

/** 제안이 올 수 있는 구단 범위 (다른 구단 제안과 같은 기준: 명성 −12 ~ +6) · 많은 리그 순 · 그중 명성 높은 구단 예시 */
export const OFFER_LO = 12, OFFER_HI = 6;
export function offerLevel(w: World): { lo: number; hi: number; n: number; leagues: { league: string; n: number }[]; examples: string[] } {
  const m = ensureManager(w);
  const lo = m.reputation - OFFER_LO, hi = m.reputation + OFFER_HI;
  const ids = candidates(w, lo, hi, [w.userClubId]);
  const by = new Map<string, number>();
  for (const id of ids) by.set(w.clubs[id].league, (by.get(w.clubs[id].league) ?? 0) + 1);
  const leagues = [...by].map(([league, n]) => ({ league, n })).sort((a, b) => b.n - a.n);
  const examples = [...ids].sort((a, b) => w.clubs[b].reputation - w.clubs[a].reputation).slice(0, 3);
  return { lo, hi, n: ids.length, leagues, examples };
}

/** 갈 수 있는 구단 (경질 · 계약 만료 때): 명성보다 조금 낮은 구단 위주로 3곳 */
export function jobOffers(w: World, rng: Rng, n = 3): string[] {
  const m = ensureManager(w);
  const ex = [w.userClubId];
  for (let span = 0; span <= 40; span += 8) {
    const pool = candidates(w, m.reputation - 18 - span, m.reputation + 2, ex);
    if (pool.length >= n) return shuffle(rng, pool).slice(0, n);
  }
  return shuffle(rng, candidates(w, 0, 100, ex)).slice(0, n);
}

/** 선임 조건으로 데려갈 수 있는 최대 인원 */
export const FOLLOW_MAX = 3;
/** 데려가려면 감독과 이 정도 사이여야 한다 */
export const BOND_OK = 60;

/** 감독과 선수 사이 (0~100): 함께한 시즌 · 출전 기회 · 사기 · 충성도, 벤치 연속 · 불만은 깎임 */
export function managerBond(w: World, p: PlayerState): number {
  const m = w.manager;
  if (!m || p.clubId !== w.userClubId) return 0;
  const since = m.since.slice(0, 4);
  // 함께한 시즌: 감독 부임 뒤 이 구단에서 뛴 지난 시즌 + 이번 시즌
  const past = p.career.filter((c) => c.club === w.userClubId && c.season.slice(0, 4) >= since && c.season !== w.season && (c.apps + (c.cupApps ?? 0)) > 0).length;
  const together = Math.min(25, past * 10 + 5);
  const played = Object.values(w.competitions[w.clubs[w.userClubId].league]?.table ?? {}).find((r) => r.club === w.userClubId)?.p ?? 0;
  const share = played ? Math.min(1, (p.stats.apps + p.stats.subApps * 0.5) / played) : 0.5;
  const v = 30 + together + share * 20 + (p.morale - 50) * 0.3 + (p.loyalty - 50) * 0.25 - (p.unhappy ? 15 : 0) - Math.min(10, p.benchStreak * 1.5);
  return Math.round(clamp(v, 0, 100));
}
export const bondLabel = (v: number) => (v >= 80 ? '매우 가까움' : v >= BOND_OK ? '가까움' : v >= 40 ? '보통' : '서먹함');

export interface FollowCheck { ok: boolean; fee: number; wage: number; budget: number; items: { id: string; ok: boolean; fee: number; why?: string }[]; why?: string }
/** 선임 조건 (데려갈 선수) 을 새 구단이 받아들일지: 선수마다 (사이 · 수준 · 나이 · 임대) + 합계 (이적 예산 · 주급 여유) */
export function followCheck(w: World, club: string, ids: string[]): FollowCheck {
  const bar = strength(w, club) - 8;
  const items = ids.map((id) => {
    const p = w.players[id];
    const fee = Math.round(marketValue(w, p) / 1e5) * 1e5;
    const why = p.clubId !== w.userClubId ? '지금 우리 선수가 아님'
      : p.loan || p.precontract ? '임대 · 사전 계약 선수'
      : ageOn(p.birth, w.date) > 33 ? '나이가 많아 새 구단이 원하지 않음'
      : managerBond(w, p) < BOND_OK ? `감독과 사이가 아직 ${bondLabel(managerBond(w, p))} (${BOND_OK} 이상 필요)`
      : overall(p) < bar ? '새 구단 수준에 못 미친다고 봄' : undefined;
    return { id, ok: !why, fee, ...(why ? { why } : {}) };
  });
  const fee = items.reduce((a, x) => a + x.fee, 0);
  const wage = ids.reduce((a, id) => a + Math.max(w.players[id].wage, Math.round(wageDemand(w, w.players[id]) * 0.9 / 500) * 500), 0);
  const budget = w.clubs[club].finance.transferBudget;
  const why = ids.length > FOLLOW_MAX ? `최대 ${FOLLOW_MAX}명까지`
    : fee > budget ? '이적료 합계가 새 구단 이적 예산을 넘음'
    : !canAfford(w, club, fee, wage, 3) ? '새 구단 주급 여유 · 재정 규정을 넘음' : undefined;
  return { ok: !why && items.every((x) => x.ok), fee, wage, budget, items, ...(why ? { why } : {}) };
}

/** 지금 시즌이 진행 중인가 (내 리그 경기가 남음) */
const inSeason = (w: World) => !!w.competitions[w.clubs[w.userClubId].league]?.fixtures.some((f) => !f.result);

/** 이번 시즌 이 감독이 지휘한 리그 경기 · 최근 6경기 승점 */
function recentLeague(w: World, club: string, since: string) {
  const fx = (w.competitions[w.clubs[club].league]?.fixtures ?? []).filter((f) => f.result && (f.home === club || f.away === club)).sort((a, b) => a.date.localeCompare(b.date));
  const pts = (f: (typeof fx)[number]) => { const r = f.result!; const [g, o] = f.home === club ? [r.homeGoals, r.awayGoals] : [r.awayGoals, r.homeGoals]; return g > o ? 3 : g === o ? 1 : 0; };
  const last6 = fx.slice(-6);
  return { under: fx.filter((f) => f.date >= since).length, form: last6.reduce((a, f) => a + pts(f), 0), n6: last6.length };
}

/** 시즌 중 해임 위험 (화면 · 판정 같은 규칙): 신뢰도가 낮고 + 위기가 하나라도 있으면 위험. 부임 10경기 유예 */
export function sackRisk(w: World): { level: 'safe' | 'watch' | 'danger'; reasons: string[] } {
  const m = ensureManager(w);
  if (ownClub(w) || w.intl) return { level: 'safe', reasons: ['내가 만든 구단'] };
  const club = w.clubs[w.userClubId];
  const table = w.competitions[club.league] ? sortTable(w.competitions[club.league].table) : [];
  const pos = table.findIndex((r) => r.club === club.id) + 1;
  const n = table.length;
  const target = boardTarget(w);
  const nat = nationOf(club.league);
  const rule = nat ? pairRule(nat, w.season) : null;
  const down = levelOf(club.league) === 1 ? rule?.topDown ?? 3 : rule?.secondDown ?? 3;
  const { under, form, n6 } = recentLeague(w, club.id, m.since);
  const reasons: string[] = [];
  const played = table.find((r) => r.club === club.id)?.p ?? 0;   // 3경기도 안 치렀으면 순위로 판단하지 않음
  if (played >= 3 && pos > 0 && pos > n - down) reasons.push(`강등권 (${pos}위)`);
  if (played >= 3 && pos > 0 && pos - target >= 5) reasons.push(`목표 ${target}위보다 ${pos - target}계단 아래`);
  if (n6 >= 6 && form <= 4) reasons.push(`최근 6경기 승점 ${form}`);
  const pat = patienceOf(w);
  const line = pat.mid - ((m.fanMood ?? 60) >= 70 ? 5 : 0);
  if (under < 10) return { level: reasons.length ? 'watch' : 'safe', reasons: [...reasons, `부임 초기 (${under}/10경기 유예)`] };
  if (m.confidence < line && reasons.length) return { level: 'danger', reasons };
  if (m.confidence < line + 15 && reasons.length) return { level: 'watch', reasons };
  return { level: 'safe', reasons };
}

/** 감독을 바꾸고 싶은 구단인가 (다른 구단 제안이 오는 구단): 자기 목표보다 4계단 이상 아래 · 강등권, 봄 (3월~) 이면 목표 못 미침 */
function wantsChange(w: World, club: string, mon: number): boolean {
  const lg = w.clubs[club].league;
  const table = w.competitions[lg] ? sortTable(w.competitions[lg].table) : [];
  if (!table.some((r) => r.p >= 8)) return false;
  const pos = table.findIndex((r) => r.club === club) + 1;
  if (pos <= 0) return false;
  const target = boardTarget(w, club);
  const nat = nationOf(lg);
  const rule = nat ? pairRule(nat, w.season) : null;
  const down = levelOf(lg) === 1 ? rule?.topDown ?? 3 : rule?.secondDown ?? 3;
  return pos - target >= 4 || pos > table.length - down || (mon >= 3 && mon <= 5 && pos > target);
}

/** 감독 이동: 사용자 구단을 바꾼다 (선발 · 협상 · 제안 정리) + 따라오고 싶은 선수 */
export function moveTo(w: World, club: string, why: ManagerStint['why'], rng: Rng, chosen?: string[]): GameEvent[] {
  const m = ensureManager(w);
  const old = w.userClubId;
  const events: GameEvent[] = [];
  const tenure = (Date.parse(w.date) - Date.parse(m.since)) / 864e5;
  const cur = m.history.find((h) => h.to === null);
  if (cur) { cur.to = w.date; cur.why = why; }
  m.history.push({ club, from: w.date, to: null });
  // 선임 조건으로 데려가는 선수: 새 구단이 약속한 영입 (이적시장이 열리면 시장가로)
  const deal = (chosen ?? []).map((id) => w.players[id]).filter((p) => p && !p.retired && p.clubId === old);
  if (deal.length) {
    m.followers = [...(m.followers ?? []), ...deal.map((p) => ({ player: p.id, from: old, to: club, until: addDays(w.date, 240), deal: true }))];
    events.push({ type: 'manager', date: w.date, kind: 'follow', club: old, players: deal.map((p) => p.id), deal: true });
  }
  // 따라오고 싶은 선수: 1시즌 넘게 함께한 · 충성도 높은 · 32세 이하 · 새 구단 수준에 맞는 선수 (최대 2명, 반반 확률) — 조건을 걸지 않았을 때만
  else if (tenure >= 300) {
    const bar = strength(w, club) - 4;
    const fans = w.clubs[old].squad.map((id) => w.players[id])
      .filter((p) => !p.loan && !p.precontract && p.loyalty >= 70 && ageOn(p.birth, w.date) <= 32 && overall(p) >= bar && p.stats.apps + p.stats.subApps + p.career.filter((c) => c.club === old).reduce((s, c) => s + c.apps, 0) >= 20)
      .sort((a, b) => overall(b) - overall(a)).slice(0, 4).filter(() => rng.chance(0.5)).slice(0, 2);
    if (fans.length) {
      m.followers = [...(m.followers ?? []), ...fans.map((p) => ({ player: p.id, from: old, to: club, until: addDays(w.date, 240) }))];
      events.push({ type: 'manager', date: w.date, kind: 'follow', club: old, players: fans.map((p) => p.id) });
    }
  }
  w.clubs[old].lineup = null;
  w.userClubId = club;
  // 감독 자리: 새 구단 감독은 실업자로, 떠난 구단은 새 감독
  if (w.managers) {
    const was = w.clubs[club].managerId;
    w.clubs[club].managerId = undefined;
    if (was && w.managers[was]) {
      const moved = placeDisplaced(w, w.managers[was]);
      if (moved) events.push({ type: 'coach', date: w.date, club: moved.club, when: 'end', news: true, manager: was, old: moved.old });
    }
    if (w.managers.user) { w.managers.user.clubId = club; w.managers.user.since = w.date; }
    hireManager(w, old, rng);
  }
  m.since = w.date;
  m.confidence = 60;
  m.relation = 55; m.denials = []; m.lastAsk = {};
  m.press = undefined; m.boast = undefined;
  m.fanMood = 55; m.boardEvent = undefined; m.youthPledge = undefined; m.wanted = undefined; m.formPledge = undefined; m.wageCutPledge = undefined; m.streak = undefined; m.budgetPenalty = undefined; m.titleBonus = 0;
  m.offers = [];
  m.renewal = undefined;
  m.sackAtEnd = false;
  m.pendingMove = undefined;
  m.missSeason = undefined;
  m.dropSeason = undefined;   // 2부 강등권 연속 판정은 새 구단에서 처음부터
  delete w.clubs[club].ledger;   // 예전에 맡았던 구단으로 돌아와도 그때 장부 (매출 기준 · 수입 합계) 를 다시 쓰지 않게
  m.pendingJob = undefined;
  m.contract = `${endYear(w.season) + 2}-06-30`;   // 이번 시즌 포함 3시즌 (시즌 중이면 2시즌 반)
  // 내 구단에만 있던 상태 정리
  w.transferList = []; w.offers = []; w.talks = {}; w.pendingRenewals = []; w.sponsorOffers = [];
  events.push({ type: 'manager', date: w.date, kind: 'moved', club, from: old });
  return events;
}

/** 따라오고 싶은 선수 이적 (이적시장이 열려 있을 때, 시장가 · 새 구단이 감당할 수 있으면) */
function followerDay(w: World): GameEvent[] {
  const m = w.manager;
  if (!m?.followers?.length || !windowOpen(w.season, w.date)) return [];
  const events: GameEvent[] = [];
  const left: NonNullable<ManagerState['followers']> = [];
  for (const f of m.followers) {
    const p = w.players[f.player];
    if (!p || p.retired || p.clubId !== f.from || f.to !== w.userClubId || f.until < w.date) continue;   // 이미 떠났거나 · 감독이 또 옮겼거나 · 기한 지남
    const fee = Math.round(marketValue(w, p) / 1e5) * 1e5;
    const wage = Math.max(p.wage, Math.round(wageDemand(w, p) * 0.9 / 500) * 500);
    if (!canAfford(w, f.to, fee, wage, 3)) { events.push({ type: 'manager', date: w.date, kind: 'followFail', club: f.from, players: [p.id], fee }); continue; }
    events.push(completeTransfer(w, p, f.to, fee, wage, 3));
    events.push({ type: 'manager', date: w.date, kind: 'followDone', club: f.from, players: [p.id], fee, ...(f.deal ? { deal: true } : {}) });
  }
  m.followers = left;
  return events;
}

/** 나의 구단 모드에서 내가 만든 구단을 맡고 있음 → 경질 없음 · 계약 자동 연장 */
export const ownClub = (w: World) => !!w.myClub && w.userClubId === w.myClub.id;

/** 하루: 신뢰도 (매달 1일) · 경질 · 재계약 결정 (3월 1일) · 다른 구단 제안 (1일 · 15일) · 제안 만료 · 따라오는 선수 */
export function managerDay(w: World, rng: Rng): GameEvent[] {
  const m = ensureManager(w);
  if (m.pendingJob) return [];
  if (m.pendingMove) return followerDay(w);   // 시즌 끝에 옮기기로 합의: 남은 시즌 지휘만 (제안 · 재계약 · 시즌 중 경질 없음)
  const events: GameEvent[] = [];
  const d = w.date, day = d.slice(8), mon = +d.slice(5, 7);
  const club = w.clubs[w.userClubId];
  const comp = w.competitions[club.league];
  const table = comp ? sortTable(comp.table) : [];
  const started = table.some((r) => r.p >= 6);
  const pos = table.findIndex((r) => r.club === club.id) + 1;

  // 신뢰도: 목표 순위와 비교 (매달 1일, 시즌 중)
  if (day === '01' && started && pos > 0 && (mon >= 9 || mon <= 5)) {
    const target = boardTarget(w);
    const pat = patienceOf(w);   // 설정: 이사회 인내심
    const dlt = clamp((target - pos) * 1.5, -8, 6) + (club.finance.balance < 0 ? -3 : 0);
    m.confidence = clamp(m.confidence + (dlt < 0 ? dlt * pat.drop : dlt), 0, 100);
    // 시즌 중 경질 (10월 ~ 4월): 신뢰도가 경질선 아래 + 위기 (강등권 · 목표보다 5계단↓ · 최근 6경기 승점 4↓), 부임 10경기는 유예
    // 팬 여론이 높으면 (70+) 이사회가 쉽게 경질하지 못한다 (sackRisk)
    const risk = sackRisk(w);
    if (!ownClub(w) && risk.level === 'danger' && (mon >= 10 || mon <= 4)) {
      m.sackWhy = risk.reasons.join(' · ');
      m.pendingJob = { reason: 'sacked', clubs: jobOffers(w, rng) };
      m.reputation = clamp(m.reputation - 4, 20, 99);
      events.push({ type: 'manager', date: d, kind: 'sacked', club: club.id }, { type: 'info', date: d, text: `이사회: 신뢰가 바닥난 데다 ${m.sackWhy} — 시즌 중 경질을 결정했습니다` });
      m.sackWhy = undefined;
      return events;
    }
  }

  // 재계약 결정: 계약 마지막 시즌 3월 1일
  if (d.slice(5) === '03-01' && m.contract <= `${endYear(w.season)}-06-30` && m.renewal?.contract !== m.contract) {
    if (m.confidence >= 45 || ownClub(w)) {   // 나의 구단: 늘 재계약
      const years = m.confidence >= 75 || ownClub(w) ? 3 : 2;
      m.offers.push({ club: club.id, date: d, until: m.contract, kind: 'renew', years });   // 계약 만료일까지 유효 (놓치지 않게)
      m.renewal = { contract: m.contract, result: 'renew' };
      events.push({ type: 'manager', date: d, kind: 'renew', club: club.id, years });
    } else {
      m.renewal = { contract: m.contract, result: 'none' };
      events.push({ type: 'manager', date: d, kind: 'norenew', club: club.id });
    }
  }

  // 다른 구단 제안 (1일 · 15일): 계약 마지막 해 · 성적 좋음 · 이적 희망이면 더 자주
  if ((day === '01' || day === '15') && m.offers.filter((o) => o.kind === 'offer').length < 2) {
    const lastYear = m.contract <= `${endYear(w.season)}-06-30`;
    const good = started && pos > 0 && pos < boardTarget(w);
    const p = 0.03 + (lastYear ? 0.1 : 0) + (m.open ? 0.15 : 0) + (good ? 0.05 : 0) + (m.reputation > club.reputation + 3 ? 0.05 : 0);
    if (rng.chance(p)) {
      // 감독을 바꾸고 싶은 구단만 (명성이 감독 명성 근처)
      const pool = candidates(w, m.reputation - OFFER_LO, m.reputation + OFFER_HI, [club.id, ...m.offers.map((o) => o.club)]).filter((c) => wantsChange(w, c, mon));
      if (pool.length) {
        const pick = rng.pick(pool);
        m.offers.push({ club: pick, date: d, until: addDays(d, 21), kind: 'offer', years: 3 });
        events.push({ type: 'manager', date: d, kind: 'offer', club: pick });
      }
    }
  }
  // 만료된 제안
  for (const o of m.offers.filter((o) => o.until < d)) {
    if (o.kind === 'renew') m.renewal = { contract: m.contract, result: 'declined' };
  }
  m.offers = m.offers.filter((o) => o.until >= d);

  events.push(...followerDay(w));
  return events;
}

/** 제안 수락: 재계약이면 계약 연장. 다른 구단이면 시즌 중엔 사전 합의 (시즌 끝에 이동), 시즌 밖이면 바로 이동.
 *  players: 선임 조건으로 데려갈 선수 (새 구단이 받아들이지 않으면 수락되지 않고 이유를 돌려줌) */
export function acceptOffer(w: World, idx: number, rng: Rng, players: string[] = []): GameEvent[] {
  const m = ensureManager(w);
  const o = m.offers[idx];
  if (!o) return [];
  if (o.kind === 'renew') {
    m.contract = `${+m.contract.slice(0, 4) + o.years}-06-30`;
    m.confidence = clamp(m.confidence + 5, 0, 100);
    m.offers.splice(idx, 1);
    return [{ type: 'manager', date: w.date, kind: 'renewed', club: w.userClubId, years: o.years }];
  }
  if (players.length) {
    const fc = followCheck(w, o.club, players);
    if (!fc.ok) return [{ type: 'manager', date: w.date, kind: 'condRefused', club: o.club, players: fc.items.filter((x) => !x.ok).map((x) => x.id), reason: fc.why ?? fc.items.find((x) => !x.ok)?.why }];
  }
  if (inSeason(w)) {
    m.pendingMove = { club: o.club, date: w.date, players };
    m.offers = [];
    m.relation = clamp((m.relation ?? 55) - 8, 0, 100);   // 떠난다는 소식: 이사회 · 팬이 서운해한다
    m.fanMood = clamp((m.fanMood ?? 55) - 6, 0, 100);
    return [{ type: 'manager', date: w.date, kind: 'agreed', club: o.club, players }];
  }
  return moveTo(w, o.club, 'offer', rng, players);
}

export function declineOffer(w: World, idx: number) {
  const m = ensureManager(w);
  const o = m.offers[idx];
  if (!o) return;
  if (o.kind === 'renew') m.renewal = { contract: m.contract, result: 'declined' };
  m.offers.splice(idx, 1);
}

/** 시즌 끝 (순위 확정 뒤): 목표 · 우승 · 강등으로 신뢰도 · 명성. 너무 낮으면 시즌 끝에 경질 */
export function managerSeasonEnd(w: World, recs: SeasonRecord[]): { titles: number; relegated: boolean; met: boolean } | null {
  if (w.intl) return null;   // 세계 대회 모드: 협회 평가는 intl.ts
  const m = ensureManager(w);
  const club = w.clubs[w.userClubId];
  const rec = recs.find((r) => r.league === club.league);
  if (!rec) return null;
  const pos = rec.table.findIndex((r) => r.club === club.id) + 1;
  const n = rec.table.length;
  const target = boardTarget(w);
  const titles = (w.cupHistory ?? []).filter((h) => h.season === w.season && h.winner === club.id).length + (pos === 1 ? 1 : 0);
  // 강등권: 리그 규칙 (나라 · 시즌) 의 바로 강등 수. 2부 강등권은 3부가 게임에 없어 잔류하지만 강등처럼 벌칙 (season.ts)
  const nat = nationOf(club.league);
  const rule = nat ? pairRule(nat, w.season) : null;
  const lvl = levelOf(club.league);
  const relegated = lvl === 1 && pos > n - (rule?.topDown ?? 3);
  const dropped = lvl === 2 && pos > n - (rule?.secondDown ?? 3);
  const relBefore = relationOf(w);
  let dc = pos <= target ? 12 + (target - pos) * 2 : -12 - (pos - target) * 2;
  dc += titles * 10;
  if (relegated || dropped) dc -= 30;
  if (club.finance.balance < 0) dc -= 5;
  m.confidence = clamp(m.confidence + dc, 0, 100);
  m.reputation = clamp(m.reputation + (pos <= target ? 2 : -2) + titles * 3 + (relegated || dropped ? -5 : 0), 20, 99);
  m.relation = clamp((m.relation ?? 55) + titles * 4 + (pos <= target ? 2 : -3) + (relegated || dropped ? -10 : 0), 0, 100);   // 이사회 관계: 우승 · 목표 · 강등
  const cur = m.history.find((h) => h.to === null);
  if (cur && titles) {
    const won = [...(pos === 1 ? [`${w.season} ${club.league}`] : []), ...(w.cupHistory ?? []).filter((h) => h.season === w.season && h.winner === club.id).map((h) => `${w.season} ${h.cup}`)];
    cur.titles = [...(cur.titles ?? []), ...won];
  }
  m.sackWhy = undefined;
  const sack = (why: string) => { if (!ownClub(w) && !m.sackAtEnd) { m.sackAtEnd = true; m.sackWhy = why; } };
  // 강등 + 이사회와 사이가 나쁨 (나쁨 40 미만) → 바로 경질
  if ((relegated || dropped) && relBefore < 40) sack(`${relegated ? '강등' : '2부 강등권'}에 이사회와의 관계까지 나빠 경질됐습니다`);
  // 2부 강등권 두 시즌 연속 (지난 시즌 벌칙을 받고도 성적이 안 남) → 확실히 경질
  const prevSeason = `${+w.season.slice(0, 4) - 1}-${w.season.slice(2, 4)}`;
  if (dropped && m.dropSeason === prevSeason) sack('두 시즌 연속 2부 강등권 · 이사회가 더는 기다리지 않습니다');
  // 처음 2부 강등권 (관계가 괜찮으면): 이사회가 마지막 기회를 준다 — 신뢰도를 시즌 중 경질선 조금 위로, 다음 시즌 성적이 안 나오면 시즌 중에도 경질
  if (dropped && !m.sackAtEnd) m.confidence = Math.max(m.confidence, patienceOf(w).mid + 10);
  if (dropped) m.dropSeason = w.season;
  // 목표보다 5계단 이상 아래로 두 시즌 연속 → 경질 (우승이 있으면 봐줌)
  const missed = pos - target >= 5;
  if (missed && !titles && m.missSeason === prevSeason) sack(`두 시즌 연속 목표 (${target}위) 에 크게 못 미쳤습니다 (${pos}위)`);
  m.missSeason = missed ? w.season : undefined;
  // 신뢰 바닥: 이번 시즌 우승 (리그 · 컵 · 유럽) 이 있으면 이사회가 한 번 더 기회를 준다
  if (m.confidence < patienceOf(w).end && !titles && !(dropped && m.dropSeason === w.season && !m.sackAtEnd)) sack('이사회 신뢰가 바닥나 시즌이 끝나고 경질됐습니다');
  if (ownerGoalSeasonEnd(w, recs)) { m.sackAtEnd = true; m.sackWhy ??= '구단주 조건을 채우지 못해 해임됐습니다'; }   // 투자 인수: 구단주 조건 실패 → 해임
  return { titles, relegated, met: pos <= target };
}

/** 새 시즌 시작 (구단 · 일정이 정해진 뒤): 경질 · 계약 만료 · 재계약 거절이면 새 구단 고르기 */
export function managerNewSeason(w: World, rng: Rng): GameEvent[] {
  if (w.intl) return [];
  const m = ensureManager(w);
  if (m.pendingMove) {   // 시즌 중 합의한 구단으로 (경질 · 계약 만료보다 먼저)
    const pm = m.pendingMove;
    m.pendingMove = undefined;
    m.sackAtEnd = false; m.sackWhy = undefined;
    return moveTo(w, pm.club, 'offer', rng, pm.players);
  }
  m.offers = m.offers.filter((o) => o.kind === 'offer');
  const expired = m.contract < w.date;
  // 나의 구단: 경질 없음 · 계약이 끝나면 자동 연장 (내가 만든 구단)
  if (ownClub(w) && !w.myClub?.goal?.failed) { m.sackAtEnd = false; if (expired) m.contract = `${+w.date.slice(0, 4) + 3}-06-30`; return []; }
  if (!m.sackAtEnd && !expired) return [];
  const reason = m.sackAtEnd ? 'sacked' : m.renewal?.result === 'declined' ? 'declined' : 'expired';
  m.pendingJob = { reason, clubs: jobOffers(w, rng) };
  const why = reason === 'sacked' && m.sackWhy ? [{ type: 'info' as const, date: w.date, text: `이사회: ${m.sackWhy}` }] : [];
  m.sackWhy = undefined;
  return [{ type: 'manager', date: w.date, kind: reason === 'sacked' ? 'sacked' : 'expired', club: w.userClubId }, ...why];
}

/** 새 구단 고르기 (pendingJob 에서) */
export function chooseJob(w: World, club: string, rng: Rng): GameEvent[] {
  const m = ensureManager(w);
  if (!m.pendingJob?.clubs.includes(club)) return [];
  const why = m.pendingJob.reason;
  return moveTo(w, club, why, rng);
}

/** 따라오는 선수 판정용 */
export const followerOf = (w: World, p: PlayerState) => w.manager?.followers?.find((f) => f.player === p.id);
