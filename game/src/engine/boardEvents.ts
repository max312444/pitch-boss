// 팬 여론 · 이사회 갈등 이벤트
//  팬 여론 (0~100, 감독에 대한 여론): 경기 결과 · 큰 영입 · 스타 판매 · 시즌 결과로 오르내린다
//    - 높으면 (70+) 이사회가 쉽게 경질하지 못한다 · 낮으면 (30-) 이사회 관계가 매달 떨어진다 · 내 구단 상업 수입 ±5%
//  이사회 이벤트 (선택지가 있는 갈등 · 요구): 스타 판매 요구 · 유스 기용 요구 · 이사회가 원하는 선수 · 감독 교체 소문 · 팬 시위
//    + 구단 생활: 스폰서 제안 · 해외 친선 투어 초청 · 자선 행사 · 선수단 미팅 요청
//    + 이사회 요청: 입장권 가격 인상 · 이사회 만찬 · 단기 성적 목표 · 주급 총액 줄이기 (주급이 예산을 넘을 때)
//    + 자동: 6경기 무패 칭찬 (관계 +) · 4연패 경고 (관계 −) · 우승 보너스 예산 · 구단주 교체 (드물게, 새 시즌)
import { freqOf } from './gameSettings';
import type { GameEvent, PlayerState, World } from './types';
import type { Rng } from './rng';
import { ensureManager } from './manager';
import { addRelation } from './board';
import { overall } from './ratings';
import { ageOn } from './condition';
import { book, clubRevenue } from './finance';
import { askingPrice, marketValue, playerWillJoin, rankInClub, wageDemand, wageRoom, windowEnd, windowOpen } from './transfer';
import { saleTag } from './market';
import { needOf, UNITS } from './analysis';
import { clubRevenue as revenueOf, wageBillOf } from './finance';
import { resolveCover } from './cover';

export type BoardEventKind = 'sellStar' | 'youth' | 'wanted' | 'rumour' | 'protest' | 'sponsor' | 'tour' | 'charity' | 'meeting' | 'ticket' | 'dinner' | 'formPledge' | 'wageCut' | 'cover';
/** players: 이사회가 원하는 선수 후보 (wanted, 최대 3명 · 한 명만 데려와도 성공) · 차출 대비 후보 (cover, cover.ts) */
export interface BoardEvent {
  kind: BoardEventKind; date: string; player?: string; players?: string[]; options: { key: string; label: string; hint: string }[];
  /** cover: 모자란 묶음 · 차출 선수가 돌아오는 날 · 단기 임대 / 유스 임시 콜업 · 남은 인원 / 기준 */
  group?: string; until?: string; mode?: 'loan' | 'youth'; have?: number; need?: number;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const addDays = (d: string, n: number) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 864e5;

export const fanMoodOf = (w: World) => ensureManager(w).fanMood ?? 60;
export const fanMoodLabel = (v: number) => (v >= 80 ? '열광' : v >= 60 ? '지지' : v >= 40 ? '보통' : v >= 20 ? '불만' : '분노');
export function addFanMood(w: World, d: number) { const m = ensureManager(w); m.fanMood = clamp((m.fanMood ?? 60) + d, 0, 100); }


const u21Apps = (w: World) => w.clubs[w.userClubId].squad.map((id) => w.players[id]).filter((p) => ageOn(p.birth, w.date) <= 21).reduce((s, p) => s + p.stats.apps + p.stats.subApps + (p.cupStats?.apps ?? 0), 0);

/** 하루: 오늘 일어난 일로 팬 여론 · 약속 확인 · 새 이사회 이벤트 */
export function boardEventDay(w: World, todays: GameEvent[], rng: Rng): GameEvent[] {
  const m = ensureManager(w);
  if (m.pendingJob) return [];
  const out: GameEvent[] = [];
  const me = w.userClubId;
  const rev = clubRevenue(w, me);

  // 팬 여론: 경기 결과 · 큰 영입 · 스타 판매
  for (const e of todays) {
    if (e.type === 'match' && (e.home === me || e.away === me)) {
      // 기대 대비 결과: 기대 승점 (명성 차이로 0.3~2.7) 보다 많이 따면 +, 적으면 − · 3골 차 이상이면 조금 더
      const [g, o] = e.home === me ? e.score : [e.score[1], e.score[0]];
      const opp = e.home === me ? e.away : e.home;
      const exp = clamp(1.4 + ((w.clubs[me].reputation - (w.clubs[opp]?.reputation ?? w.clubs[me].reputation)) / 10) + (e.home === me ? 0.2 : -0.2), 0.3, 2.7);
      const pts = g > o ? 3 : g === o ? 1 : 0;
      addFanMood(w, (pts - exp) * 1.1 + (Math.abs(g - o) >= 3 ? Math.sign(g - o) : 0));
      // 연속 기록: 6경기 무패면 이사회 칭찬 (관계 +), 4연패면 경고 (관계 −). 기록마다 한 번
      const st = (m.streak ??= { unbeaten: 0, losses: 0 });
      st.unbeaten = g >= o ? st.unbeaten + 1 : 0;
      st.losses = g < o ? st.losses + 1 : 0;
      if (st.unbeaten === 6) { addRelation(w, 3); out.push({ type: 'info', date: w.date, text: '이사회: 6경기 무패 행진에 만족한다는 뜻을 전해 왔습니다 (관계 +)' }); }
      if (st.losses === 4) { addRelation(w, -4); out.push({ type: 'info', date: w.date, text: '이사회: 4연패에 우려를 전해 왔습니다. 반등이 필요합니다 (관계 −)' }); }
    }
    if (e.type === 'transfer' && e.to === me && e.fee >= rev * 0.12) addFanMood(w, 4);
    if (e.type === 'transfer' && e.from === me && e.to !== me) {
      const p = w.players[e.player];
      // 팀 핵심 (남은 선수 중 3번째보다 잘하면 = 원래 상위 3명) 을 팔면 팬 여론 −
      const third = [...w.clubs[me].squad.map((id) => overall(w.players[id]))].sort((a, b) => b - a)[2] ?? 99;
      if (p && overall(p) >= third) addFanMood(w, -6);
    }
  }

  // 매달 1일: 여론은 조금씩 보통 (60) 으로 · 낮으면 이사회 관계 하락 · 너무 낮으면 시위
  if (w.date.slice(8) === '01') {
    const f = fanMoodOf(w);
    addFanMood(w, f > 60 ? -1 : f < 60 ? 0.5 : 0);
    if (f < 30) addRelation(w, -1);
  }

  // 약속 확인: 유스 기용 · 이사회가 원하는 선수
  if (m.youthPledge && w.date >= m.youthPledge.until) {
    const ok = u21Apps(w) - m.youthPledge.base >= 3;
    addRelation(w, ok ? 6 : -6);
    out.push({ type: 'info', date: w.date, text: ok ? '이사회: 유스 기용 약속을 지켰습니다 (관계 +)' : '이사회: 유스 기용 약속을 지키지 않았습니다 (관계 −)' });
    m.youthPledge = undefined;
  }
  if (m.wanted) {
    const ids = m.wanted.players ?? [m.wanted.player];
    const p = ids.map((id) => w.players[id]).find((q) => q?.clubId === me || q?.precontract?.club === me);
    if (p) { addRelation(w, 10); out.push({ type: 'info', date: w.date, text: `이사회: 원하던 선수 ${'{p:' + p.id + '}'}를 데려와 만족합니다 (관계 +)` }); m.wanted = undefined; }
    else if (w.date >= m.wanted.until) { addRelation(w, -4); out.push({ type: 'info', date: w.date, text: '이사회: 원하던 선수를 한 명도 데려오지 못했습니다 (관계 −)' }); m.wanted = undefined; }
  }
  if (m.formPledge && w.date >= m.formPledge.until) {
    const row = w.competitions[w.clubs[me].league]?.table[me];
    const games = (row?.p ?? 0) - m.formPledge.played, pts = (row?.pts ?? 0) - m.formPledge.pts;
    if (games >= 2) {
      const ok = pts >= games * 1.5;
      addRelation(w, ok ? 8 : -6);
      out.push({ type: 'info', date: w.date, text: ok ? `이사회: 목표 달성 · 리그 ${games}경기 승점 ${pts} (관계 +)` : `이사회: 목표 미달 · 리그 ${games}경기 승점 ${pts} (경기당 1.5 필요, 관계 −)` });
    }
    m.formPledge = undefined;
  }
  if (m.wageCutPledge) {
    const c = w.clubs[me];
    if (wageBillOf(w, me) <= c.finance.wageBudget) { addRelation(w, 6); out.push({ type: 'info', date: w.date, text: '이사회: 주급 총액을 예산 안으로 줄였습니다 (관계 +)' }); m.wageCutPledge = undefined; }
    else if (w.date >= m.wageCutPledge.until) { addRelation(w, -8); out.push({ type: 'info', date: w.date, text: '이사회: 약속한 주급 줄이기를 지키지 않았습니다 (관계 −)' }); m.wageCutPledge = undefined; }
  }

  // 새 이벤트: 매달 10일 (9월 ~ 4월), 이전 이벤트 뒤 45일 넘게, 하나씩
  const mon = +w.date.slice(5, 7);
  if (!m.boardEvent && w.date.slice(8) === '10' && (mon >= 8 || mon <= 4) && (!m.lastBoardEvent || days(m.lastBoardEvent, w.date) > 40)) {
    const ev = pickEvent(w, rng);
    if (ev) {
      m.boardEvent = ev; m.lastBoardEvent = w.date;
      out.push({ type: 'board', date: w.date, kind: ev.kind, player: ev.player, ...(ev.players ? { players: ev.players } : {}) });
    }
  }
  return out;
}

/**
 * 이사회가 원하는 선수 후보: 실제로 데려올 수 있는 선수만
 *  - 파는 구단이 부르는 값이 (이적 예산 + 이사회 지원 = 시장 가치의 20%) 안
 *  - 원하는 주급이 우리 주급 여유 안 · 선수가 우리 구단에 올 마음이 있음
 *  - 그 구단 핵심 (능력 상위 3명) 은 이적을 원하거나 시장에 나온 경우만
 *  - 우리 팀 그 자리 (묶음) 주전보다 나아서 바로 주전이 되는 선수 (골키퍼가 좋으면 골키퍼는 원하지 않음)
 */
export function wantedPool(w: World): PlayerState[] {
  const c = w.clubs[w.userClubId], d = w.date;
  const budget = c.finance.transferBudget, room = wageRoom(w, c.id);
  const mine = c.squad.map((id) => w.players[id]).filter((p) => p && !p.loan);
  // 묶음마다 '주전 마지막 자리' 능력: 이보다 높아야 보강
  const bar = new Map(UNITS.map((u) => { const o = mine.filter((p) => u.members.includes(p.pos)).map(overall).sort((a, b) => b - a); return [u.key, o[needOf(c.tactics.formation, u) - 1] ?? 0]; }));
  const unitOf = (p: PlayerState) => UNITS.find((u) => u.members.includes(p.pos)) ?? UNITS[3];
  const starter = Math.min(...bar.values());
  const out: PlayerState[] = [];
  const pool = Object.values(w.players).filter((p): p is PlayerState => !!p.clubId && p.clubId !== c.id && !p.retired && !p.loan && !p.precontract && !p.clubId.startsWith('nt-')
    && ageOn(p.birth, d) >= 22 && ageOn(p.birth, d) <= 29 && overall(p) >= starter && marketValue(w, p) * 0.8 <= budget)
    .sort((a, b) => overall(b) - overall(a));
  for (const p of pool) {
    if (out.length >= 12) break;
    if (overall(p) <= (bar.get(unitOf(p).key) ?? 0)) continue;
    const price = askingPrice(w, p);
    if (price > budget + marketValue(w, p) * 0.2 || price < budget * 0.15) continue;
    if (rankInClub(w, p) <= 3 && !saleTag(w, p)) continue;
    const wage = wageDemand(w, p, c.id);
    if (wage > room || !playerWillJoin(w, p, c.id, wage).ok) continue;
    out.push(p);
  }
  return out;
}

/** 후보 중 3명: 위쪽 (능력 높은) 을 조금 더 자주, 되도록 다른 자리에서 */
function pickThree(pool: PlayerState[], rng: Rng): PlayerState[] {
  const unit = (p: PlayerState) => (UNITS.find((u) => u.members.includes(p.pos)) ?? UNITS[3]).key;
  const order = pool.map((p, i) => ({ p, k: rng.next() * (1 + i / pool.length) })).sort((a, b) => a.k - b.k).map((x) => x.p);
  const out: PlayerState[] = [];
  for (const p of order) if (out.length < 3 && !out.some((q) => unit(q) === unit(p))) out.push(p);
  for (const p of order) if (out.length < 3 && !out.includes(p)) out.push(p);
  return out;
}

function pickEvent(w: World, rng: Rng): BoardEvent | null {
  const m = ensureManager(w);
  const c = w.clubs[w.userClubId];
  const squad = c.squad.map((id) => w.players[id]);
  const d = w.date;
  // 팬 시위 · 감독 교체 소문은 조건이 맞으면 먼저
  if (fanMoodOf(w) < 20) return { kind: 'protest', date: d, options: [
    { key: 'talk', label: '팬들과 직접 대화한다', hint: '팬 여론 + · 신뢰도 조금 −' },
    { key: 'ignore', label: '무시하고 경기에 집중한다', hint: '이사회 관계 − · 신뢰도 −' }] };
  if (m.confidence < 35 && rng.chance(0.6)) return { kind: 'rumour', date: d, options: [
    { key: 'rebut', label: '기자회견에서 공개 반박한다', hint: '팬 여론 + · 이사회 관계 −' },
    { key: 'silent', label: '침묵한다', hint: '신뢰도 조금 −' }] };
  if (!rng.chance(0.38 * freqOf(w, 'board'))) return null;
  const cands: (() => BoardEvent | null)[] = [];
  // 이적이 가능한 때만: 이적시장이 열려 있을 때 (판매 요구 · 원하는 선수)
  const market = !!windowOpen(w.season, w.date);
  // 판매 요구: 재정이 실제로 나쁠 때 (잔고가 매출의 8% 이상 마이너스) · 팀 핵심 (능력 상위 3명) 은 빼고 주급이 가장 큰 선수
  if (market && c.finance.balance < -revenueOf(w, c.id) * 0.08) cands.push(() => {
    const core = new Set([...squad].sort((a, b) => overall(b) - overall(a)).slice(0, 3).map((p) => p.id));
    const star = squad.filter((p) => !core.has(p.id)).sort((a, b) => b.wage - a.wage)[0];
    return star ? { kind: 'sellStar', date: d, player: star.id, options: [
      { key: 'accept', label: '이적 명단에 올린다', hint: '이사회 관계 + · 팬 여론 −' },
      { key: 'refuse', label: '팔지 않겠다고 맞선다', hint: '이사회 관계 크게 − · 다음 시즌 예산 −' }] } : null;
  });
  if (squad.some((p) => ageOn(p.birth, d) <= 21 && overall(p) >= 58)) cands.push(() => ({ kind: 'youth', date: d, options: [
    { key: 'accept', label: '한 달 안에 유스를 더 기용하겠다', hint: '21세 이하 3경기 이상 출전시키면 관계 +, 못 지키면 −' },
    { key: 'refuse', label: '지금은 성적이 우선이다', hint: '이사회 관계 조금 −' }] }));
  const wantPool = market ? wantedPool(w) : [];
  if (market && wantPool.length) cands.push(() => { const ps = pickThree(wantPool, rng); return { kind: 'wanted', date: d, player: ps[0].id, players: ps.map((p) => p.id), options: [
    { key: 'accept', label: ps.length > 1 ? `영입을 추진하겠다 (${ps.length}명 중 한 명)` : '영입을 추진하겠다', hint: '이적료 일부를 이사회가 지원 · 이번 이적시장 안에 한 명이라도 데려오면 관계 +' },
    { key: 'refuse', label: '전력에 필요 없다', hint: '이사회 관계 조금 −' }] }; });
  // 이사회 요청: 입장권 가격 · 만찬 · 단기 목표 · 주급 줄이기
  cands.push(() => ({ kind: 'ticket', date: d, options: [
    { key: 'accept', label: '가격 인상에 동의한다', hint: '' }, { key: 'refuse', label: '팬들 부담이 크다며 반대한다', hint: '' }] }));
  cands.push(() => ({ kind: 'dinner', date: d, options: [
    { key: 'attend', label: '참석해 구단 계획을 설명한다', hint: '' }, { key: 'skip', label: '경기 준비를 이유로 사양한다', hint: '' }] }));
  const row = w.competitions[c.league]?.table[c.id];
  if (row && row.p >= 3 && !m.formPledge) cands.push(() => ({ kind: 'formPledge', date: d, options: [
    { key: 'accept', label: '목표를 받아들인다', hint: '' }, { key: 'refuse', label: '숫자로 평가받고 싶지 않다', hint: '' }] }));
  if (wageBillOf(w, c.id) > c.finance.wageBudget * 1.02 && !m.wageCutPledge) cands.push(() => ({ kind: 'wageCut', date: d, options: [
    { key: 'accept', label: '30일 안에 줄이겠다', hint: '' }, { key: 'refuse', label: '지금 선수단이 필요하다', hint: '' }] }));
  // 구단 생활 (조건 없이 가끔)
  cands.push(() => ({ kind: 'sponsor', date: d, options: [
    { key: 'accept', label: '계약한다', hint: '' }, { key: 'refuse', label: '구단 이미지에 맞지 않는다며 거절한다', hint: '' }] }));
  if ([9, 10, 11, 3].includes(+d.slice(5, 7))) cands.push(() => ({ kind: 'tour', date: d, options: [
    { key: 'accept', label: '초청에 응한다', hint: '' }, { key: 'refuse', label: '선수들을 쉬게 하겠다', hint: '' }] }));
  cands.push(() => ({ kind: 'charity', date: d, options: [
    { key: 'attend', label: '감독과 주장이 직접 참석한다', hint: '' }, { key: 'skip', label: '구단 직원만 보낸다', hint: '' }] }));
  const avgMorale = squad.reduce((s, p) => s + p.morale, 0) / Math.max(1, squad.length);
  if (avgMorale < 52) cands.push(() => ({ kind: 'meeting', date: d, options: [
    { key: 'hold', label: '선수단 미팅을 연다', hint: '' }, { key: 'refuse', label: '"훈련장에서 증명하라"', hint: '' }] }));
  return cands.length ? rng.pick(cands)() : null;
}

/** 이사회 이벤트 선택 */
export function resolveBoardEvent(w: World, key: string): GameEvent[] {
  const m = ensureManager(w);
  const ev = m.boardEvent;
  if (!ev) return [];
  m.boardEvent = undefined;
  const c = w.clubs[w.userClubId];
  const p = ev.player ? w.players[ev.player] : null;
  const say = (text: string): GameEvent[] => [{ type: 'info', date: w.date, text }];
  switch (ev.kind) {
    case 'cover': return say(resolveCover(w, ev, key));
    case 'sellStar':
      if (key === 'accept') { if (p && !(w.transferList ?? []).includes(p.id)) w.transferList = [...(w.transferList ?? []), p.id]; addRelation(w, 8); addFanMood(w, -4); return say("이사회가 팔라고 한 선수를 이적 명단에 올렸습니다 (이사회 관계 +)"); }
      addRelation(w, -12); m.budgetPenalty = 0.9; return say('이사회 요구를 거절했습니다 · 다음 시즌 예산이 줄어듭니다');
    case 'youth':
      if (key === 'accept') { m.youthPledge = { until: addDays(w.date, 30), base: u21Apps(w) }; return say('유스 기용을 약속했습니다 (30일)'); }
      addRelation(w, -5); return say('이사회의 유스 기용 요구를 거절했습니다');
    case 'wanted':
      if (key === 'accept' && p) {
        const ps = (ev.players ?? [p.id]).map((id) => w.players[id]).filter((q): q is PlayerState => !!q);
        // 지원금: 후보 시장 가치 평균의 20%
        const support = Math.round((ps.reduce((s, q) => s + marketValue(w, q), 0) / ps.length * 0.2) / 1e5) * 1e5;
        c.finance.transferBudget += support;
        m.wanted = { player: ps[0].id, players: ps.map((q) => q.id), until: windowEnd(w.season, w.date) ?? addDays(w.date, 21) };   // 이번 이적시장이 닫히는 날까지
        w.shortlist = [...new Set([...(w.shortlist ?? []), ...ps.map((q) => q.id)])];
        return say(`이사회가 원하는 선수 영입을 추진합니다 · ${ps.length}명 중 한 명이라도 이번 이적시장 안에 데려오면 됩니다 · 이적 예산 ${Math.round(support / 1e5) / 10}M 유로 지원 (관심 목록에 추가)`);
      }
      addRelation(w, -4); return say('이사회가 원하는 선수 영입을 거절했습니다');
    case 'rumour':
      if (key === 'rebut') { addFanMood(w, 5); addRelation(w, -6); return say('감독 교체 소문을 공개 반박했습니다 · 팬들은 지지하지만 이사회는 불편해합니다'); }
      m.confidence = clamp(m.confidence - 3, 0, 100); return say('소문에 침묵했습니다');
    case 'sponsor': {
      const rev = clubRevenue(w, c.id);
      if (key === 'accept') { const v = Math.round((rev * 0.015) / 1e5) * 1e5; book(w, c.id, 'commercial', v); addFanMood(w, -3); return say(`베팅 회사와 스폰서 계약 · ${Math.round(v / 1e5) / 10}M 유로가 들어왔습니다 · 일부 팬들은 불만을 드러냅니다`); }
      addFanMood(w, 2); addRelation(w, -2); return say('스폰서 제안을 거절했습니다 · 팬들은 반기지만 이사회는 아쉬워합니다');
    }
    case 'tour': {
      if (key === 'accept') {
        const v = Math.round((clubRevenue(w, c.id) * 0.006) / 1e5) * 1e5;
        book(w, c.id, 'commercial', v); addRelation(w, 2);
        for (const id of c.squad) { const q = w.players[id]; q.fitness = Math.max(50, q.fitness - 10); }
        return say(`해외 친선 투어 · 수입 ${Math.round(v / 1e5) / 10}M 유로 · 선수들이 지친 채로 돌아왔습니다`);
      }
      addRelation(w, -1); return say('투어 초청을 거절했습니다 · 선수들은 휴식을 취했습니다');
    }
    case 'charity':
      if (key === 'attend') { addFanMood(w, 4); for (const id of c.squad) { const q = w.players[id]; q.morale = clamp(q.morale + 2, 0, 100); } return say('자선 행사에 직접 참석했습니다 · 지역 언론과 팬들이 호평합니다'); }
      addFanMood(w, -1); return say('구단 직원만 행사에 보냈습니다 · 큰 관심을 받지 못했습니다');
    case 'meeting':
      if (key === 'hold') {
        const ok = ((Math.floor(Date.parse(w.date) / 864e5) + w.seed) % 10) < 7;   // 70% (날짜 · 시드로 정해짐, 다시 해도 같음)
        for (const id of c.squad) { const q = w.players[id]; q.morale = clamp(q.morale + (ok ? 6 : 1), 0, 100); }
        return say(ok ? '선수단 미팅 · 쌓였던 이야기를 털어놓고 분위기가 살아났습니다' : '선수단 미팅 · 서로 할 말만 하고 끝났습니다 · 분위기는 그대로입니다');
      }
      for (const id of c.squad) { const q = w.players[id]; q.morale = clamp(q.morale - 3, 0, 100); }
      return say('미팅 요청을 거절했습니다 · 라커룸이 조용해졌습니다');
    case 'ticket': {
      if (key === 'accept') { const v = Math.round((clubRevenue(w, c.id) * 0.01) / 1e5) * 1e5; book(w, c.id, 'gate', v); addRelation(w, 4); addFanMood(w, -6); return say(`입장권 가격을 올렸습니다 · 수입 ${Math.round(v / 1e5) / 10}M 유로 · 이사회는 만족, 팬들은 불만`); }
      addRelation(w, -3); addFanMood(w, 4); return say('입장권 가격 인상에 반대했습니다 · 팬들은 반기지만 이사회는 불편해합니다');
    }
    case 'dinner':
      if (key === 'attend') { addRelation(w, 4); m.confidence = clamp(m.confidence + 1, 0, 100); return say('이사회 만찬에 참석해 구단 계획을 설명했습니다 · 분위기가 좋았습니다 (관계 +)'); }
      addRelation(w, -2); return say('이사회 만찬을 사양했습니다 · 몇몇 이사가 서운해합니다');
    case 'formPledge': {
      if (key === 'accept') { const row = w.competitions[c.league]?.table[c.id]; m.formPledge = { until: addDays(w.date, 30), pts: row?.pts ?? 0, played: row?.p ?? 0 }; return say('이사회 단기 목표를 받아들였습니다 · 30일 동안 리그 경기당 승점 1.5 (달성하면 관계 +, 못 하면 −)'); }
      addRelation(w, -3); return say('이사회 단기 목표를 거절했습니다');
    }
    case 'wageCut':
      if (key === 'accept') { m.wageCutPledge = { until: addDays(w.date, 30) }; return say('30일 안에 주급 총액을 예산 안으로 줄이기로 약속했습니다 (선수 판매 · 임대 · 방출)'); }
      addRelation(w, -6); return say('주급 줄이기 요구를 거절했습니다 · 이사회가 불만을 표했습니다');
    case 'protest':
      if (key === 'talk') { addFanMood(w, 8); m.confidence = clamp(m.confidence - 2, 0, 100); return say('팬들과 직접 대화했습니다 · 분위기가 조금 누그러졌습니다'); }
      addRelation(w, -8); m.confidence = clamp(m.confidence - 5, 0, 100); return say('팬 시위를 무시했습니다 · 이사회가 우려를 표했습니다');
  }
  return [];
}

/** 시즌 끝: 팬 여론 (우승 · 강등 · 목표) · 우승 보너스 예산 예약 */
export function fansSeasonEnd(w: World, o: { titles: number; relegated: boolean; met: boolean }) {
  const m = ensureManager(w);
  addFanMood(w, o.titles * 15 + (o.relegated ? -25 : 0) + (o.met ? 5 : -8));
  if (o.titles) m.titleBonus = (m.titleBonus ?? 0) + o.titles;
}

/** 새 시즌 (예산 정해진 뒤): 우승 보너스 · 예산 감점 · 드물게 구단주 교체 */
export function boardNewSeason(w: World, rng: Rng): GameEvent[] {
  const m = ensureManager(w);
  const c = w.clubs[w.userClubId];
  const rev = clubRevenue(w, c.id);
  const out: GameEvent[] = [];
  if (m.titleBonus) {
    const bonus = Math.round((rev * 0.04 * m.titleBonus) / 1e6) * 1e6;
    c.finance.transferBudget += bonus;
    out.push({ type: 'info', date: w.date, text: `우승 보너스 · 이사회가 이적 예산 ${Math.round(bonus / 1e6)}M 유로를 더 배정했습니다` });
    m.titleBonus = 0;
  }
  if (m.budgetPenalty) {
    c.finance.transferBudget = Math.round(c.finance.transferBudget * m.budgetPenalty);
    c.finance.wageBudget = Math.round(c.finance.wageBudget * m.budgetPenalty);
    out.push({ type: 'info', date: w.date, text: '지난 시즌 이사회와의 갈등으로 예산이 10% 줄었습니다' });
    m.budgetPenalty = undefined;
  }
  if (rng.chance(0.04)) {
    const rich = rng.chance(0.5);
    m.relation = 50;
    if (rich) { book(w, c.id, 'commercial', Math.round(rev * 0.4)); c.finance.transferBudget = Math.round(c.finance.transferBudget * 1.3 + rev * 0.1); c.finance.wageBudget = Math.round(c.finance.wageBudget * 1.15); }
    else { c.finance.transferBudget = Math.round(c.finance.transferBudget * 0.6); c.finance.wageBudget = Math.round(c.finance.wageBudget * 0.92); }
    out.push({ type: 'board', date: w.date, kind: rich ? 'ownerRich' : 'ownerCut' });
  }
  return out;
}
