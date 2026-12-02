// 이사회가 원하는 선수: 예산 · 주급 여유 안에서 실제로 데려올 수 있는 선수만
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createWorld } from './world';
import { boardEventDay, resolveBoardEvent, wantedPool } from './boardEvents';
import { ensureManager } from './manager';
import { completeTransfer } from './transfer';
import { createRng } from './rng';
import { relationOf } from './board';
import type { GameEvent } from './types';
import { askingPrice, marketValue, rankInClub, wageDemand, wageRoom } from './transfer';
import { saleTag } from './market';
import { overall } from './ratings';
import type { ClubSeasonFile, LeagueSeasonFile } from '../data/types';

const DATA = path.resolve(__dirname, '../../../data-public');
const clubsOf = (id: string) => {
  const dir = path.join(DATA, 'seasons', '2015-16', id);
  const meta: LeagueSeasonFile = JSON.parse(fs.readFileSync(path.join(dir, '_league.json'), 'utf8'));
  return meta.clubs.map((c) => JSON.parse(fs.readFileSync(path.join(dir, `${c}.json`), 'utf8')) as ClubSeasonFile);
};

describe('이사회 영입 요구', () => {
  it('부르는 값 · 주급이 감당 가능하고, 남의 구단 핵심 비매물은 고르지 않는다', () => {
    const leagues = ['eng1', 'esp1', 'ger1'].map((id) => ({ id, clubs: clubsOf(id) }));
    for (const club of ['c83d96l', leagues[0].clubs[15] ? (JSON.parse(fs.readFileSync(path.join(DATA, 'seasons', '2015-16', 'eng1', '_league.json'), 'utf8')) as LeagueSeasonFile).clubs[15] : 'c83d96l']) {
      const w = createWorld({ season: '2015-16', leagues }, club, 3);
      const c = w.clubs[club];
      const pool = wantedPool(w);
      console.log(club, '예산', Math.round(c.finance.transferBudget / 1e6) + 'M', pool.map((p) => `${p.pos} ${overall(p)} ${(askingPrice(w, p) / 1e6).toFixed(0)}M ${Math.round(wageDemand(w, p, club) / 1000)}K`));
      for (const p of pool) {
        expect(askingPrice(w, p)).toBeLessThanOrEqual(c.finance.transferBudget + marketValue(w, p) * 0.2);
        expect(wageDemand(w, p, club)).toBeLessThanOrEqual(wageRoom(w, club));
        if (rankInClub(w, p) <= 3) expect(saleTag(w, p)).not.toBeNull();
      }
    }
  });

  const leagues = ['eng1', 'esp1', 'ger1'].map((id) => ({ id, clubs: clubsOf(id) }));
  const fresh = () => { const w = createWorld({ season: '2015-16', leagues }, 'c83d96l', 3); w.date = '2015-07-10'; return w; };

  it('3명 중 한 명만 데려와도 성공 (관계 +)', () => {
    const w = fresh(); const m = ensureManager(w); const rng = createRng(5);
    const ps = wantedPool(w).slice(0, 3);
    expect(ps.length).toBe(3);
    m.boardEvent = { kind: 'wanted', date: w.date, player: ps[0].id, players: ps.map((p) => p.id), options: [] };
    resolveBoardEvent(w, 'accept');
    expect(m.wanted?.players).toHaveLength(3);
    const before = relationOf(w);
    completeTransfer(w, ps[2], w.userClubId, 0, ps[2].wage, 3);   // 세 번째 후보만 영입
    const ev = boardEventDay(w, [], rng);
    expect(relationOf(w)).toBe(Math.min(100, before + 10));
    expect(m.wanted).toBeUndefined();
    expect(ev.some((e) => e.type === 'info' && e.text.includes('만족'))).toBe(true);
  });

  it('6경기 무패면 칭찬 (관계 +3), 4연패면 경고 (관계 −4)', () => {
    const w = fresh(); const me = w.userClubId; const rng = createRng(1);
    const opp = Object.keys(w.clubs).find((id) => id !== me && w.clubs[id].league === 'eng1')!;
    const game = (g: number, o: number): GameEvent => ({ type: 'match', date: w.date, fixtureId: 'x', league: 'eng1', home: me, away: opp, score: [g, o], user: true } as GameEvent);
    let r = relationOf(w);
    for (let i = 0; i < 6; i++) boardEventDay(w, [game(1, 1)], rng);
    expect(relationOf(w)).toBe(r + 3);
    r = relationOf(w);
    for (let i = 0; i < 4; i++) boardEventDay(w, [game(0, 2)], rng);
    expect(relationOf(w)).toBe(r - 4);
  });

  it('주급 줄이기 약속: 예산 안으로 줄이면 관계 +, 기한 지나면 −', () => {
    const w = fresh(); const m = ensureManager(w); const rng = createRng(2);
    w.clubs[w.userClubId].finance.wageBudget = 1;   // 넘친 상태
    m.boardEvent = { kind: 'wageCut', date: w.date, options: [] };
    resolveBoardEvent(w, 'accept');
    const r = relationOf(w);
    w.date = '2015-08-20';
    boardEventDay(w, [], rng);
    expect(relationOf(w)).toBe(r - 8);
    expect(m.wageCutPledge).toBeUndefined();
  });
});
