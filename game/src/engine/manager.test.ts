// 감독 계약 · 신뢰도 · 제안 · 경질 · 이동 · 따라오는 선수 테스트
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createWorld, type SeasonInput } from './world';
import { acceptOffer, BOND_OK, boardTarget, chooseJob, declineOffer, ensureManager, followCheck, managerBond, managerDay, managerNewSeason, managerSeasonEnd, moveTo, sackRisk } from './manager';
import { sortTable } from './standings';
import { createRng } from './rng';
import { overall } from './ratings';
import type { ClubSeasonFile, LeagueSeasonFile } from '../data/types';

const DATA = path.resolve(__dirname, '../../../data-public');
const load = (season: string, ids: string[]): SeasonInput => ({
  season, leagues: ids.map((id) => {
    const dir = path.join(DATA, 'seasons', season, id);
    const meta: LeagueSeasonFile = JSON.parse(fs.readFileSync(path.join(dir, '_league.json'), 'utf8'));
    return { id, clubs: meta.clubs.map((c) => JSON.parse(fs.readFileSync(path.join(dir, `${c}.json`), 'utf8')) as ClubSeasonFile) };
  }),
});
const LIV = 'c83d96l';
const fresh = () => createWorld(load('2025-26', ['eng1']), LIV, 11);
/** 리그 순위를 강제로 정하기 (club 을 pos 위로) */
function forcePos(w: ReturnType<typeof fresh>, club: string, pos: number) {
  const t = w.competitions[w.clubs[club].league].table;
  const ids = Object.keys(t).filter((c) => c !== club);
  const order = [...ids.slice(0, pos - 1), club, ...ids.slice(pos - 1)];
  order.forEach((c, i) => Object.assign(t[c], { p: 10, w: 0, d: 0, l: 0, pts: 60 - i * 2, gf: 20, ga: 10 }));
}

/** club 의 리그 경기 n개를 결과 넣기 (lose: 다 짐) */
function playLeague(w: ReturnType<typeof fresh>, club: string, n: number, lose = true) {
  const fx = w.competitions[w.clubs[club].league].fixtures.filter((f) => f.home === club || f.away === club).sort((a, b) => a.date.localeCompare(b.date)).slice(0, n);
  for (const f of fx) f.result = { homeGoals: f.home === club === lose ? 0 : 2, awayGoals: f.home === club === lose ? 2 : 0 } as never;
}

describe('감독', () => {
  it('처음: 3시즌 계약 · 신뢰도 60 · 명성은 구단 명성 근처', () => {
    const w = fresh();
    const m = ensureManager(w);
    expect(m.contract).toBe('2028-06-30');
    expect(m.confidence).toBe(60);
    expect(Math.abs(m.reputation - w.clubs[LIV].reputation)).toBeLessThanOrEqual(6);
    expect(m.history[0]).toMatchObject({ club: LIV, to: null });
  });

  it('목표보다 한참 낮은 순위가 이어지면 신뢰도가 떨어지고 시즌 중 경질 → 갈 구단 3곳', () => {
    const w = fresh();
    const m = ensureManager(w);
    expect(boardTarget(w)).toBeLessThanOrEqual(4);
    playLeague(w, LIV, 12);   // 실제로 12경기를 졌다 (부임 10경기 유예가 지남 · 최근 6경기 승점 0)
    forcePos(w, LIV, 19);
    const rng = createRng(3);
    let sacked = false;
    for (const d of ['2025-10-01', '2025-11-01', '2025-12-01', '2026-01-01', '2026-02-01', '2026-03-01', '2026-04-01']) {
      w.date = d;
      const ev = managerDay(w, rng);
      if (ev.some((e) => e.type === 'manager' && e.kind === 'sacked')) { sacked = true; break; }
    }
    expect(sacked).toBe(true);
    expect(m.pendingJob?.clubs.length).toBe(3);
    expect(m.pendingJob?.clubs).not.toContain(LIV);
    // 고르면 그 구단 감독이 된다
    const to = m.pendingJob!.clubs[0];
    chooseJob(w, to, rng);
    expect(w.userClubId).toBe(to);
    expect(m.pendingJob).toBeUndefined();
    expect(m.history.at(-2)).toMatchObject({ club: LIV, why: 'sacked' });
  });

  it('계약 마지막 해 3월: 신뢰도가 높으면 재계약 제안 → 수락하면 연장, 낮으면 재계약 없음', () => {
    const w = fresh();
    const m = ensureManager(w);
    m.contract = '2026-06-30';
    m.confidence = 80;
    w.date = '2026-03-01';
    managerDay(w, createRng(1));
    const i = m.offers.findIndex((o) => o.kind === 'renew');
    expect(i).toBeGreaterThanOrEqual(0);
    acceptOffer(w, i, createRng(1));
    expect(m.contract).toBe('2029-06-30');

    const w2 = fresh();
    const m2 = ensureManager(w2);
    m2.contract = '2026-06-30';
    m2.confidence = 30;
    w2.date = '2026-03-01';
    const ev = managerDay(w2, createRng(1));
    expect(ev.some((e) => e.type === 'manager' && e.kind === 'norenew')).toBe(true);
    // 시즌이 바뀌어 계약이 끝나면 새 구단 고르기
    w2.date = '2026-07-01';
    managerNewSeason(w2, createRng(2));
    expect(m2.pendingJob?.reason).toBe('expired');
  });

  it('다른 구단 제안: 이적 희망을 켜면 시즌 동안 제안이 오고, 거절하면 사라진다', () => {
    const w = fresh();
    const m = ensureManager(w);
    m.open = true;
    forcePos(w, LIV, 1);   // 리그가 10경기쯤 진행 — 목표보다 한참 아래인 구단들이 감독을 바꾸고 싶어 함
    const rng = createRng(5);
    let got = 0;
    for (let k = 0; k < 12 && !m.offers.length; k++) { w.date = `2025-${String(8 + (k >> 1)).padStart(2, '0')}-${k % 2 ? '15' : '01'}`; got += managerDay(w, rng).filter((e) => e.type === 'manager' && e.kind === 'offer').length; }
    expect(got).toBeGreaterThan(0);
    const n = m.offers.length;
    declineOffer(w, 0);
    expect(m.offers.length).toBe(n - 1);
  });

  it('구단을 옮기면 오래 함께한 충성도 높은 선수가 따라오고, 이적시장에 시장가로 합류', () => {
    const w = fresh();
    const m = ensureManager(w);
    m.since = '2024-07-01';   // 1시즌 넘게 함께함
    // 새 구단: 리버풀보다 조금 약한 구단 · 리버풀 선수 모두 충성도 높게
    const to = Object.values(w.clubs).filter((c) => c.id !== LIV).sort((a, b) => b.reputation - a.reputation)[1].id;
    for (const id of w.clubs[LIV].squad) { const p = w.players[id]; p.loyalty = 90; p.stats.apps = 25; }
    w.clubs[to].finance.transferBudget = 2e9; w.clubs[to].finance.wageBudget = 5e7; w.clubs[to].finance.balance = 3e9; w.clubs[to].finance.revenue = 5e9;
    let follow: string[] = [];
    for (let seed = 1; seed < 20 && !follow.length; seed++) {
      const ww = fresh(); Object.assign(ww, structuredClone({ ...w }));
      const ev = moveTo(ww, to, 'offer', createRng(seed));
      const f = ev.find((e) => e.type === 'manager' && e.kind === 'follow');
      if (f && f.type === 'manager') {
        follow = f.players ?? [];
        expect(ww.userClubId).toBe(to);
        // 여름 이적시장에 처리
        ww.date = '2025-08-10';
        const done = managerDay(ww, createRng(1)).filter((e) => e.type === 'manager' && (e.kind === 'followDone' || e.kind === 'followFail'));
        expect(done.length).toBe(follow.length);
        for (const id of follow) if (done.some((e) => e.type === 'manager' && e.kind === 'followDone' && e.players?.includes(id))) expect(ww.players[id].clubId).toBe(to);
        console.log('따라온 선수', follow.map((id) => `${ww.players[id].name}(${overall(ww.players[id])})`).join(', '), done.map((e) => e.type === 'manager' && e.kind).join(', '));
      }
    }
    expect(follow.length).toBeGreaterThan(0);
  });

  describe('강등 · 경질', () => {
    // 우리 구단을 pos 위로 놓고 시즌 끝 판정
    const end = (w: ReturnType<typeof fresh>, club: string, pos: number) => {
      forcePos(w, club, pos);
      const lg = w.clubs[club].league;
      return managerSeasonEnd(w, [{ season: w.season, league: lg, table: sortTable(w.competitions[lg].table), champion: '', topScorer: null }]);
    };
    const second = () => { const w = createWorld(load('2025-26', ['esp1', 'esp2']), 'x', 11); const id = Object.keys(w.competitions.esp2.table)[0]; return { w: createWorld(load('2025-26', ['esp1', 'esp2']), id, 11), id }; };

    it('1부 강등 + 이사회와 사이가 나쁘면 바로 경질 (이유가 받은편지함에)', () => {
      const w = fresh(); const m = ensureManager(w);
      m.relation = 30;
      expect(end(w, LIV, 20)?.relegated).toBe(true);
      expect(m.sackAtEnd).toBe(true);
      w.season = '2026-27';
      const ev = managerNewSeason(w, createRng(1));
      expect(ev.some((e) => e.type === 'manager' && e.kind === 'sacked')).toBe(true);
      expect(ev.some((e) => e.type === 'info' && e.text.includes('이사회와의 관계'))).toBe(true);
    });

    it('1부 강등이어도 이사회와 사이가 좋고 신뢰가 남아 있으면 경질 안 됨', () => {
      const w = fresh(); const m = ensureManager(w);
      m.relation = 80; m.confidence = 100;
      end(w, LIV, 20);
      expect(m.sackAtEnd).toBeFalsy();
    });

    it('2부 강등권: 처음엔 마지막 기회 (잔류 · 벌칙), 다음 시즌도 강등권이면 확실히 경질', () => {
      const { w, id } = second(); const m = ensureManager(w);
      m.relation = 60; m.confidence = 30;
      const n = Object.keys(w.competitions.esp2.table).length;
      end(w, id, n);
      expect(m.sackAtEnd).toBeFalsy();
      expect(m.dropSeason).toBe('2025-26');
      expect(m.relation).toBeLessThan(60);
      // 다음 시즌도 강등권
      w.season = '2026-27'; m.confidence = 100; m.relation = 90;
      end(w, id, n);
      expect(m.sackAtEnd).toBe(true);
      expect(m.sackWhy).toContain('두 시즌 연속');
    });

    it('2부 강등권 + 이사회와 사이가 나쁘면 처음이라도 경질', () => {
      const { w, id } = second(); const m = ensureManager(w);
      m.relation = 30;
      end(w, id, Object.keys(w.competitions.esp2.table).length);
      expect(m.sackAtEnd).toBe(true);
    });
  });

  describe('구단 이동 · 선임 조건 · 해임 기준 (v2.23)', () => {
    const offerFrom = (w: ReturnType<typeof fresh>) => {
      const m = ensureManager(w);
      const to = Object.values(w.clubs).filter((c) => c.id !== LIV).sort((a, b) => b.reputation - a.reputation)[1].id;
      w.clubs[to].finance.transferBudget = 2e9; w.clubs[to].finance.wageBudget = 5e7; w.clubs[to].finance.balance = 3e9; w.clubs[to].finance.revenue = 5e9;
      m.offers.push({ club: to, date: w.date, until: '2026-12-31', kind: 'offer', years: 3 });
      return { m, to };
    };

    it('시즌 중 수락: 바로 옮기지 않고 시즌 끝까지 지휘 → 새 시즌에 이동, 조건으로 고른 선수는 여름에 새 구단이 사 온다', () => {
      const w = fresh(); w.date = '2025-11-01';
      const { m, to } = offerFrom(w);
      m.since = '2024-07-01';
      const pick = w.clubs[LIV].squad.map((id) => w.players[id]).filter((p) => overall(p) >= 78).slice(0, 2);
      for (const p of pick) { p.loyalty = 95; p.morale = 90; p.stats.apps = 10; p.career.push({ season: '2024-25', club: LIV, apps: 30, goals: 0, assists: 0, rating: 7 }); }
      expect(pick.every((p) => managerBond(w, p) >= BOND_OK)).toBe(true);
      const rel0 = m.relation ?? 55;
      const ev = acceptOffer(w, 0, createRng(1), pick.map((p) => p.id));
      expect(ev.some((e) => e.type === 'manager' && e.kind === 'agreed')).toBe(true);
      expect(w.userClubId).toBe(LIV);                       // 아직 리버풀
      expect(m.pendingMove?.club).toBe(to);
      expect(m.relation).toBe(rel0 - 8);                    // 소식이 알려져 이사회 관계 ↓
      expect(managerDay(w, createRng(2)).some((e) => e.type === 'manager' && e.kind === 'offer')).toBe(false);   // 남은 시즌 새 제안 없음
      w.date = '2026-07-01'; w.season = '2026-27';   // 실제 게임처럼 새 시즌으로 바뀐 뒤
      const mv = managerNewSeason(w, createRng(3));
      expect(w.userClubId).toBe(to);
      expect(mv.some((e) => e.type === 'manager' && e.kind === 'follow' && e.deal)).toBe(true);
      w.date = '2026-07-10';
      const done = managerDay(w, createRng(4)).filter((e) => e.type === 'manager' && e.kind === 'followDone');
      expect(done.length).toBe(pick.length);
      for (const p of pick) expect(p.clubId).toBe(to);
    });

    it('선임 조건: 감독과 사이가 먼 선수 · 4명 이상 · 예산 초과는 새 구단이 거절 (수락 안 됨, 이유를 알려 줌)', () => {
      const w = fresh(); w.date = '2025-11-01';
      const { m, to } = offerFrom(w);
      const sq = w.clubs[LIV].squad.map((id) => w.players[id]);
      const cold = sq[0]; cold.loyalty = 10; cold.morale = 20; cold.unhappy = true; cold.benchStreak = 8;
      expect(managerBond(w, cold)).toBeLessThan(BOND_OK);
      const ev = acceptOffer(w, 0, createRng(1), [cold.id]);
      expect(ev[0]).toMatchObject({ type: 'manager', kind: 'condRefused', players: [cold.id] });
      expect(m.pendingMove).toBeUndefined();
      expect(m.offers.length).toBe(1);                       // 제안은 그대로 (조건을 바꿔 다시)
      expect(followCheck(w, to, sq.slice(0, 4).map((p) => p.id)).ok).toBe(false);   // 최대 3명
      w.clubs[to].finance.transferBudget = 1e6;
      const rich = followCheck(w, to, [sq[1].id]);
      expect(rich.ok).toBe(false);
      expect(rich.why).toContain('이적 예산');
    });

    it('시즌 중 해임: 부임 10경기 유예 · 신뢰도만 낮고 위기가 없으면 해임 안 함', () => {
      const w = fresh();
      const m = ensureManager(w);
      m.confidence = 5;
      w.date = '2025-10-01';
      playLeague(w, LIV, 6);
      forcePos(w, LIV, 19);
      expect(sackRisk(w).level).not.toBe('danger');          // 6경기: 아직 유예
      expect(sackRisk(w).reasons.join(' ')).toContain('유예');
      // 12경기 다 이겼고 1위: 신뢰도가 낮아도 위기가 없으면 안전
      const w2 = fresh(); const m2 = ensureManager(w2);
      m2.confidence = 5; w2.date = '2025-11-01';
      playLeague(w2, LIV, 12, false);
      forcePos(w2, LIV, 1);
      expect(sackRisk(w2).level).toBe('safe');
      expect(managerDay(w2, createRng(1)).some((e) => e.type === 'manager' && e.kind === 'sacked')).toBe(false);
    });

    it('시즌 끝: 우승이 있으면 신뢰도만으로는 해임 안 함 · 목표에 크게 못 미침 두 시즌 연속이면 해임', () => {
      const endAt = (w: ReturnType<typeof fresh>, pos: number) => { forcePos(w, LIV, pos); return managerSeasonEnd(w, [{ season: w.season, league: 'eng1', table: sortTable(w.competitions.eng1.table), champion: '', topScorer: null }]); };
      const w = fresh(); const m = ensureManager(w);
      m.confidence = 0;
      (w.cupHistory ??= []).push({ season: w.season, cup: 'eng-cup', winner: LIV, runnerUp: 'x' });
      endAt(w, 9);
      expect(m.sackAtEnd).toBeFalsy();                       // 컵 우승으로 한 번 더 기회
      const w2 = fresh(); const m2 = ensureManager(w2);
      m2.confidence = 90; m2.relation = 90;
      const target = boardTarget(w2);
      m2.missSeason = `${+w2.season.slice(0, 4) - 1}-${w2.season.slice(2, 4)}`;   // 지난 시즌도 크게 못 미침
      endAt(w2, target + 6);
      expect(m2.sackAtEnd).toBe(true);
      expect(m2.sackWhy).toContain('두 시즌 연속');
    });
  });
});
