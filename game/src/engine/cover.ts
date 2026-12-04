// 차출 대비: 대표 차출 (겨울 대륙 대회, callups.ts) 로 선수가 빠져 어떤 자리가 기준 (squadSpec.ts) 보다 모자라면
//  - 이적시장이 열려 있으면: 이사회가 단기 임대를 추진 (차출 선수가 돌아오는 날까지, 주급 100% 우리 구단 · 임대료 없음)
//  - 닫혀 있으면: 유스 아카데미 선수를 잠시 1군에 콜업 (돌아오는 날 아카데미로, 계약 없이 그동안만 주급)
//  - 영구 영입은 하지 않는다 (주급 부담). 내 구단은 이사회 이벤트로 고르고 (그대로 버틸 수도), AI 구단은 자동으로
//  - 주급은 실제 장부와 같은 계산: 재정은 매주 월요일 그날 선수단 주급을 뺀다 (finance.ts) →
//    총액 = 주급 × (들어온 날부터 돌아가는 날 전까지 월요일 수). 화면 · 받은편지함에 그대로 보여 준다
import type { GameEvent, PlayerState, World } from './types';
import { overall } from './ratings';
import { callupShort, coverOf, specGroup, specShort, SPEC_KO, type SpecGroup } from './squadSpec';
import { canAfford, clubLevel, wageForAbility, wageRoom, windowOpen } from './transfer';
import { loanMove, loanReturn } from './loan';
import { transferBan } from './ffp';
import { academyOf, academyOn } from './academy';
import { youthIntake } from './youth';
import { ensureManager } from './manager';
import type { BoardEvent } from './boardEvents';

const DAY = 86400000;
const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
const md = (d: string) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
/** 정확한 금액 (반올림 없이 유로 단위) */
export const eurExact = (v: number) => `€${Math.round(v).toLocaleString('en-US')}`;
const eur = eurExact;

/** from 이상 to 미만 사이의 월요일 수 (주급이 빠지는 날) */
export function mondays(from: string, to: string): number {
  let n = 0;
  for (let d = from; d < to; d = addDays(d, 1)) if (new Date(d + 'T00:00:00Z').getUTCDay() === 1) n++;
  return n;
}

export interface CoverOffer { id: string; name: string; pos: PlayerState['pos']; ovr: number; club: string | null; wage: number; weeks: number; total: number }

/** 이 묶음 차출 선수가 모두 돌아오는 날 (없으면 차출 선수 중 가장 늦게) */
export function coverUntil(w: World, clubId: string, g: SpecGroup): string {
  const away = w.clubs[clubId].squad.map((id) => w.players[id]).filter((p) => p?.away);
  const same = away.filter((p) => coverOf(p).has(g));
  return (same.length ? same : away).reduce((a, p) => (p.away!.until > a ? p.away!.until : a), '');
}

const rankIn = (w: World, p: PlayerState, clubId: string) => w.clubs[clubId].squad.filter((id) => id !== p.id && overall(w.players[id]) > overall(p)).length + 1;
/** 아카데미 선수 임시 주급: 1군 승격과 같은 기준 (능력 기준 주급의 60%, academy.ts promote) */
export const youthWage = (w: World, p: PlayerState) => Math.max(500, Math.round((wageForAbility(w, overall(p)) * 0.6) / 500) * 500);
const offer = (w: World, p: PlayerState, wage: number, until: string, club: string | null): CoverOffer => {
  const weeks = mondays(w.date, until);
  return { id: p.id, name: p.name, pos: p.pos, ovr: Math.round(overall(p)), club, wage, weeks, total: wage * weeks };
};

/**
 * 단기 임대 후보 (이적시장 동안만): 그 묶음이 주 포지션인 다른 구단 후보 선수
 *  - 파는 쪽: 그 구단 10번째 아래 (붙박이 주전 아님) · 선수단 21명 이상 · 그 구단도 차출 중이면 이 선수가 빠져도 기준을 지킴
 *  - 수준: 우리 구단 주전 평균 −15 ~ +2 · 주급 100% 를 우리 주급 여유 · 재정 규정 안에서 낼 수 있음
 *  - 능력 순 3명
 */
export function loanCoverCands(w: World, clubId: string, g: SpecGroup, until: string): CoverOffer[] {
  if (!windowOpen(w.season, w.date) || transferBan(w, clubId)) return [];
  const level = clubLevel(w, clubId);
  const room = wageRoom(w, clubId);
  return Object.values(w.players)
    .filter((p) => p.clubId && p.clubId !== clubId && p.clubId !== w.userClubId && !p.loan && !p.cover && !p.away && !p.injury && !p.retired && !p.intlOnly
      && specGroup(p.pos) === g && overall(p) >= level - 15 && overall(p) <= level + 2 && p.wage <= room)
    .filter((p) => {
      const c = w.clubs[p.clubId!];
      if (!c || !w.competitions[c.league] || c.id.startsWith('nt-') || c.squad.length <= 20 || rankIn(w, p, c.id) < 10) return false;
      // 그 구단도 지금 차출 중이면: 이 선수가 빠져도 그 구단이 기준을 지킬 때만 (평소에는 따지지 않음)
      const rest = c.squad.map((id) => w.players[id]).filter((x) => x && x.id !== p.id);
      return !rest.some((x) => x.away) || !specShort(rest.filter((x) => !x.away)).some((s) => s.g === g);
    })
    .filter((p) => canAfford(w, clubId, 0, p.wage, 1))
    .sort((a, b) => overall(b) - overall(a))
    .slice(0, 3)
    .map((p) => offer(w, p, p.wage, until, p.clubId));
}

/** 유스 임시 콜업 후보 (내 구단 아카데미): 그 자리를 뛸 수 있는 선수, 능력 순 3명 */
export function youthCoverCands(w: World, g: SpecGroup, until: string): CoverOffer[] {
  if (!academyOn(w)) return [];
  return academyOf(w).players.filter((p) => coverOf(p).has(g))
    .sort((a, b) => overall(b) - overall(a)).slice(0, 3)
    .map((p) => offer(w, p, youthWage(w, p), until, null));
}

/** 이사회 이벤트의 후보 (화면 · 선택 때 다시 계산 — 그날 기준 남은 월요일 수) */
export function coverOffers(w: World, ev: BoardEvent): CoverOffer[] {
  if (!ev.until) return [];
  return (ev.players ?? []).map((id) => {
    if (ev.mode === 'youth') { const p = academyOn(w) ? academyOf(w).players.find((x) => x.id === id) : undefined; return p ? offer(w, p, youthWage(w, p), ev.until!, null) : null; }
    const p = w.players[id];
    return p && p.clubId && p.clubId !== w.userClubId ? offer(w, p, p.wage, ev.until!, p.clubId) : null;
  }).filter((x): x is CoverOffer => !!x);
}

const costText = (o: CoverOffer, until: string) => `주급 ${eur(o.wage)} × 남은 월요일 ${o.weeks}번 = 총 ${eur(o.total)} (${md(until)} 까지)`;

/** 단기 임대 시작: 주급 100% · 임대료 없음 · until 날 복귀 */
export function startLoanCover(w: World, clubId: string, p: PlayerState, g: SpecGroup, until: string): GameEvent {
  const e = loanMove(w, p, clubId, { share: 1, fee: 0 });
  p.loan!.until = until;
  p.cover = { until, kind: 'loan', club: clubId, group: g, since: w.date };
  return e;
}

/** 내 아카데미 선수 임시 콜업: 그동안만 주급 (계약 없음), until 날 아카데미로 */
export function startYouthCover(w: World, id: string, g: SpecGroup, until: string): PlayerState | null {
  const ac = academyOf(w);
  const p = ac.players.find((x) => x.id === id);
  if (!p) return null;
  const club = w.clubs[w.userClubId];
  ac.players = ac.players.filter((x) => x !== p);
  p.clubId = club.id;
  p.wage = youthWage(w, p);
  p.contract = until;
  p.sharpness = Math.max(p.sharpness, 50);
  p.cover = { until, kind: 'youth', club: club.id, group: g, since: w.date };
  w.players[p.id] = p;
  club.squad.push(p.id);
  club.lineup = null;
  return p;
}

/** 이사회 이벤트 선택 (boardEvents.ts resolveBoardEvent) */
export function resolveCover(w: World, ev: BoardEvent, key: string): string {
  const g = ev.group as SpecGroup;
  if (!key.startsWith('p:') || !ev.until) return `${SPEC_KO[g]} 자리는 지금 선수들로 버팁니다`;
  const o = coverOffers(w, ev).find((x) => x.id === key.slice(2));
  if (!o) return '그 선수는 이제 데려올 수 없습니다 · 지금 선수들로 버팁니다';
  if (ev.mode === 'youth') {
    if (!startYouthCover(w, o.id, g, ev.until)) return '아카데미에 그 선수가 없습니다';
    return `{p:${o.id}} 를 아카데미에서 잠시 콜업했습니다 · ${costText(o, ev.until)} · 그날 아카데미로 돌아갑니다 (계약 없음)`;
  }
  const p = w.players[o.id];
  if (!windowOpen(w.season, w.date)) return '이적시장이 닫혀 임대할 수 없습니다';
  if (!canAfford(w, w.userClubId, 0, p.wage, 1) || p.wage > wageRoom(w, w.userClubId)) return '주급 여유가 모자라 임대할 수 없습니다';
  startLoanCover(w, w.userClubId, p, g, ev.until);
  return `{p:${o.id}} 단기 임대 (${o.club ? `{c:${o.club}}` : ''}) · 임대료 없음 · ${costText(o, ev.until)} · 그날 원소속 구단으로 돌아갑니다`;
}

/** 하루: 기한이 된 단기 임대 · 임시 콜업 끝 (주급이 빠지기 전, 그날부터는 내지 않음) */
export function endCovers(w: World): GameEvent[] {
  const out: GameEvent[] = [];
  for (const p of Object.values(w.players)) {
    const c = p.cover;
    if (!c || w.date < c.until) continue;
    const mine = c.club === w.userClubId;
    const paid = p.wage * mondays(c.since, c.until);   // 단기 임대는 주급 100%
    p.cover = undefined;
    if (c.kind === 'loan') {
      if (p.loan && p.clubId === c.club) loanReturn(w, p);
      if (mine) out.push({ type: 'info', date: w.date, text: `단기 임대 끝: {p:${p.id}} 원소속 구단으로 돌아갔습니다 · 낸 주급 총 ${eur(paid)}` });
    } else if (p.clubId !== c.club) {
      // 그사이 다른 일 (이적 등) 로 이미 떠남
    } else {
      // 임시 유스는 아카데미로 (1군 명단에서 빠짐 · 자유계약 선수가 되지 않음 → 영구 계약으로 남는 일 없음)
      const club = w.clubs[c.club];
      club.squad = club.squad.filter((id) => id !== p.id);
      club.lineup = null;
      delete w.players[p.id];
      p.wage = 0; p.contract = null;
      if (mine) {
        if (academyOn(w) && academyOf(w).club === c.club) academyOf(w).players.push(p);
        out.push({ type: 'info', date: w.date, text: `임시 콜업 끝: {p:${p.id}} 아카데미로 돌아갔습니다 · 낸 주급 총 ${eur(paid)}` });
      }
    }
  }
  return out;
}

/**
 * 하루: 차출로 모자란 자리 대책
 *  - 내 구단: 이사회 이벤트 하나 (이미 답을 기다리는 이벤트가 있으면 다음 날). 같은 묶음 · 같은 인원 상태로는 한 번만 묻는다
 *  - AI 구단: 모자란 만큼 바로 (이적시장이면 임대, 아니면 유스 임시 콜업)
 */
export function coverDay(w: World): GameEvent[] {
  if (w.intl) return [];
  const out: GameEvent[] = [];
  for (const club of Object.values(w.clubs)) {
    if (!w.competitions[club.league] || club.id.startsWith('nt-')) continue;
    const short = callupShort(w, club.id);
    if (!short.length) continue;
    if (club.id === w.userClubId) {
      const m = ensureManager(w);
      if (m.boardEvent || m.pendingJob) continue;
      for (const s of short) {
        const until = coverUntil(w, club.id, s.g);
        const key = `${s.g}:${until}:${s.have}`;
        if (!until || until <= w.date || (m.coverAsked ?? []).includes(key)) continue;
        m.coverAsked = [...(m.coverAsked ?? []).slice(-30), key];
        const loan = loanCoverCands(w, club.id, s.g, until);
        const youth = loan.length ? [] : youthCoverCands(w, s.g, until);
        const cands = loan.length ? loan : youth;
        if (!cands.length) {
          out.push({ type: 'info', date: w.date, text: `이사회: 대표 차출로 ${SPEC_KO[s.g]} 자리가 모자랍니다 (${s.have}/${s.need}) · ${windowOpen(w.season, w.date) ? '데려올 수 있는 임대 선수가 없고' : '이적시장이 닫혀 있고'} 아카데미에도 그 자리 선수가 없어 지금 선수들로 버팁니다` });
          continue;
        }
        const mode = loan.length ? 'loan' : 'youth';
        const ev: BoardEvent = {
          kind: 'cover', date: w.date, group: s.g, until, mode, have: s.have, need: s.need, players: cands.map((o) => o.id),
          options: [...cands.map((o) => ({ key: `p:${o.id}`, label: `${mode === 'loan' ? '단기 임대' : '임시 콜업'} · {p:${o.id}}`, hint: '' })),
            { key: 'skip', label: '지금 선수들로 버틴다', hint: '' }],
        };
        m.boardEvent = ev;
        out.push({ type: 'board', date: w.date, kind: 'cover', player: cands[0].id });
        break;
      }
      continue;
    }
    // AI 구단
    for (const s of short) {
      const until = coverUntil(w, club.id, s.g);
      if (!until || until <= w.date) continue;
      for (let i = s.have; i < s.need; i++) {
        const loan = loanCoverCands(w, club.id, s.g, until)[0];
        if (loan) { out.push(startLoanCover(w, club.id, w.players[loan.id], s.g, until)); continue; }
        const made = youthIntake(w, [club], w.season, 40, { count: 1, academy: true, spec: s.g });
        const id = made[0]?.players[0];
        if (!id) break;
        const p = w.players[id];
        p.contract = until;
        p.cover = { until, kind: 'youth', club: club.id, group: s.g, since: w.date };
      }
    }
  }
  return out;
}
