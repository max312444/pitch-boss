// 차출 대비 테스트: 평소엔 아무것도 안 함 · 차출로 모자라면 이적시장엔 단기 임대, 아니면 유스 임시 콜업 · 주급 계산이 장부와 같음
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { advanceDay, createWorld, type SeasonInput } from './world';
import { coverDay, coverOffers, mondays } from './cover';
import { callupShort, coverOf } from './squadSpec';
import { resolveBoardEvent } from './boardEvents';
import { academyOf, academySeason } from './academy';
import { ensureManager } from './manager';
import type { ClubSeasonFile, LeagueSeasonFile } from '../data/types';

const DATA = path.resolve(__dirname, '../../../data-public');
const meta = (season: string, league: string): LeagueSeasonFile => JSON.parse(fs.readFileSync(path.join(DATA, 'seasons', season, league, '_league.json'), 'utf8'));
const clubsOf = (season: string, league: string): ClubSeasonFile[] =>
  meta(season, league).clubs.map((c) => JSON.parse(fs.readFileSync(path.join(DATA, 'seasons', season, league, `${c}.json`), 'utf8')) as ClubSeasonFile);
const input = (s: string, leagues: string[]): SeasonInput => ({ season: s, leagues: leagues.map((id) => ({ id, clubs: clubsOf(s, id) })) });
const LIV = 'c83d96l';
const isMonday = (d: string) => new Date(d + 'T00:00:00Z').getUTCDay() === 1;

/** 내 구단 윙어를 3명만 남기고 나머지를 차출 상태로 (until 까지) */
function forceWingerShort(w: ReturnType<typeof createWorld>, until: string) {
  const ps = w.clubs[LIV].squad.map((id) => w.players[id]).filter((p) => coverOf(p).has('W'));
  for (const p of ps.slice(3)) p.away = { until, label: '시험용 대륙 대회', stage: 0 };
}

describe('차출 대비', () => {
  it('월요일 수 (주급이 빠지는 날): 시작일 포함 · 끝나는 날 제외', () => {
    expect(mondays('2024-01-06', '2024-02-09')).toBe(5);   // 1/8 · 15 · 22 · 29 · 2/5
    expect(mondays('2024-01-08', '2024-01-15')).toBe(1);
    expect(mondays('2024-01-09', '2024-01-09')).toBe(0);
  });

  it('평소에는 아무 대책도 없음 (차출 선수가 없으면 모자람을 따지지 않음)', () => {
    const w = createWorld(input('2025-26', ['eng1']), LIV, 2);
    for (let i = 0; i < 30; i++) advanceDay(w);
    expect(Object.values(w.players).some((p) => p.cover)).toBe(false);
    expect(Object.values(w.clubs).every((c) => callupShort(w, c.id).length === 0)).toBe(true);
  });

  it('AI 구단 (2023-24 겨울): 차출로 모자라면 바로 메우고, 차출 선수가 돌아올 때 원래대로', () => {
    const w = createWorld(input('2023-24', ['eng1', 'fra1']), LIV, 6);
    while (w.date <= '2024-01-07') advanceDay(w);
    const ai = Object.values(w.clubs).filter((c) => c.id !== LIV && w.competitions[c.league]);
    expect(ai.filter((c) => callupShort(w, c.id).length)).toEqual([]);
    const covers = Object.values(w.players).filter((p) => p.cover);
    const youths = covers.filter((p) => p.cover!.kind === 'youth').map((p) => ({ p, club: p.cover!.club }));
    const loans = covers.filter((p) => p.cover!.kind === 'loan').map((p) => ({ p, from: p.loan!.from, until: p.cover!.until }));
    // 이적시장 (1월) 이라 단기 임대가 있고, 임대 기한은 차출 선수 복귀일
    for (const l of loans) expect(l.p.loan!.until).toBe(l.until);
    while (w.date < '2024-02-20') advanceDay(w);
    expect(Object.values(w.players).some((p) => p.cover)).toBe(false);
    for (const l of loans) { expect(l.p.loan).toBeUndefined(); expect(l.p.clubId).toBe(l.from); }
    // 유스 임시 콜업은 아카데미로 돌아가 1군 명단에서 사라짐 (영구 계약으로 남지 않음 · 그사이 AI 가 팔았다면 다른 구단)
    for (const y of youths) expect(w.players[y.p.id]?.clubId === y.club ? 'same' : 'left').toBe('left');
    for (const y of youths) expect(w.clubs[y.club].squad).not.toContain(y.p.id);
    expect(covers.length).toBeGreaterThan(0);
  });

  it('내 구단 · 이적시장: 이사회가 단기 임대를 제안 → 고르면 복귀일까지 · 낸 주급 = 주급 × 월요일 수', () => {
    const w = createWorld(input('2023-24', ['eng1']), LIV, 7);
    while (w.date < '2024-01-03') advanceDay(w);
    ensureManager(w).boardEvent = undefined;
    forceWingerShort(w, '2024-02-09');
    coverDay(w);
    const ev = ensureManager(w).boardEvent!;
    expect(ev.kind).toBe('cover');
    expect(ev.mode).toBe('loan');
    // 윙어를 빼면 보조로 ST 를 보던 선수도 빠져 ST 가 먼저 모자랄 수 있음 → 어느 묶음이든 실제로 모자란 묶음
    expect(callupShort(w, LIV).map((s) => s.g)).toContain(ev.group);
    const offers = coverOffers(w, ev);
    expect(offers.length).toBeGreaterThan(0);
    const o = offers[0];
    expect(o.weeks).toBe(mondays(w.date, '2024-02-09'));
    expect(o.total).toBe(o.wage * o.weeks);
    const parent = w.players[o.id].clubId;
    const text = resolveBoardEvent(w, `p:${o.id}`).map((e) => (e.type === 'info' ? e.text : '')).join();
    expect(text).toContain('단기 임대');
    const p = w.players[o.id];
    expect(p.clubId).toBe(LIV);
    expect(p.cover?.kind).toBe('loan');
    // 장부와 같은지: 우리 선수단에 있는 채로 맞은 월요일 수 = 계산한 주 수
    let paidWeeks = 0;
    while (w.date < '2024-02-12') {
      if (isMonday(w.date) && w.clubs[LIV].squad.includes(p.id) && w.date < '2024-02-09') paidWeeks++;
      advanceDay(w);
    }
    expect(paidWeeks).toBe(o.weeks);
    expect(p.clubId).toBe(parent);
    expect(p.cover).toBeUndefined();
    expect(w.inbox.some((e) => e.type === 'info' && e.text.includes('단기 임대 끝') && e.text.includes(`{p:${p.id}}`))).toBe(true);
  });

  it('내 구단 · 이적시장 밖 (12월): 아카데미 선수 임시 콜업 → 복귀일에 아카데미로', () => {
    const w = createWorld(input('2025-26', ['eng1']), LIV, 9);
    academySeason(w, '2025-26');
    while (w.date < '2025-12-15') advanceDay(w);
    ensureManager(w).boardEvent = undefined;
    // 아카데미에 윙어가 없으면 하나 만들어 둠 (시험용)
    const ac = academyOf(w);
    if (!ac.players.some((p) => coverOf(p).has('W'))) ac.players[0].pos = 'LW';
    forceWingerShort(w, '2026-01-20');
    coverDay(w);
    const ev = ensureManager(w).boardEvent!;
    expect(ev.mode).toBe('youth');
    const o = coverOffers(w, ev)[0];
    expect(o.total).toBe(o.wage * mondays(w.date, '2026-01-20'));
    resolveBoardEvent(w, `p:${o.id}`);
    expect(w.players[o.id]?.cover?.kind).toBe('youth');
    expect(w.clubs[LIV].squad).toContain(o.id);
    expect(academyOf(w).players.some((p) => p.id === o.id)).toBe(false);
    while (w.date <= '2026-01-20') advanceDay(w);
    expect(w.players[o.id]).toBeUndefined();
    expect(w.clubs[LIV].squad).not.toContain(o.id);
    const back = academyOf(w).players.find((p) => p.id === o.id)!;
    expect(back.wage).toBe(0);
    expect(back.cover).toBeUndefined();
  });

  it('"지금 선수들로 버틴다" 를 고르면 같은 상태로는 다시 묻지 않음', () => {
    const w = createWorld(input('2023-24', ['eng1']), LIV, 7);
    while (w.date < '2024-01-03') advanceDay(w);
    ensureManager(w).boardEvent = undefined;
    forceWingerShort(w, '2024-02-09');
    // 모자란 묶음마다 한 번씩 묻고, 다 "버틴다" 를 고르면 그다음부턴 묻지 않음
    let asked = 0;
    for (let i = 0; i < 5; i++) { coverDay(w); if (!ensureManager(w).boardEvent) break; asked++; resolveBoardEvent(w, 'skip'); }
    expect(asked).toBeGreaterThan(0);
    expect(asked).toBeLessThanOrEqual(callupShort(w, LIV).length);
    coverDay(w);
    expect(ensureManager(w).boardEvent).toBeUndefined();
  });
});
