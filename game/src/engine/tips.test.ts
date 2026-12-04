// 이적시장 팁 테스트: 이적시장에만 · 주급 초과 · 골키퍼 1명 · 차출 예상이 실제 차출과 맞는지 · 본 팁은 다시 안 뜸
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { advanceDay, createWorld, type SeasonInput } from './world';
import { clubTips, markTipSeen, nextTip, retireRisk } from './tips';
import { baseAvg, retireChance } from './season';
import { buyoutDailyChance } from './clauses';
import { marketValue } from './transfer';
import { wageBillOf } from './finance';
import { ensureManager } from './manager';
import { coverOf, specCounts, specShort } from './squadSpec';
import { confedOf } from './national';
import { overall } from './ratings';
import type { ClubSeasonFile, LeagueSeasonFile } from '../data/types';

const DATA = path.resolve(__dirname, '../../../data-public');
const meta = (season: string, league: string): LeagueSeasonFile => JSON.parse(fs.readFileSync(path.join(DATA, 'seasons', season, league, '_league.json'), 'utf8'));
const clubsOf = (season: string, league: string): ClubSeasonFile[] =>
  meta(season, league).clubs.map((c) => JSON.parse(fs.readFileSync(path.join(DATA, 'seasons', season, league, `${c}.json`), 'utf8')) as ClubSeasonFile);
const input = (s: string, leagues: string[]): SeasonInput => ({ season: s, leagues: leagues.map((id) => ({ id, clubs: clubsOf(s, id) })) });
const LIV = 'c83d96l';

describe('이적시장 팁', () => {
  it('이적시장이 닫혀 있으면 팁 없음', () => {
    const w = createWorld(input('2023-24', ['eng1']), LIV, 3);
    while (w.date < '2023-10-10') advanceDay(w);
    w.clubs[LIV].finance.wageBudget = 1;
    expect(clubTips(w)).toEqual([]);
  });

  it('주급 초과 · 골키퍼 1명 팁, 닫으면 같은 이적시장엔 다시 안 뜸', () => {
    const w = createWorld(input('2023-24', ['eng1']), LIV, 3);
    while (w.date < '2023-07-05') advanceDay(w);
    const c = w.clubs[LIV];
    const gks = c.squad.filter((id) => w.players[id].pos === 'GK' && !(w.players[id].dataAlt ?? []).length);
    c.squad = c.squad.filter((id) => !gks.slice(1).includes(id));
    c.finance.wageBudget = wageBillOf(w, LIV) - 50000;   // 골키퍼를 뺀 뒤 주급 기준
    const tips = clubTips(w);
    const wage = tips.find((t) => t.key.startsWith('wage:'))!;
    expect(wage.title).toContain(`€${(wageBillOf(w, LIV) - c.finance.wageBudget).toLocaleString('en-US')}`);
    expect(wage.players!.length).toBeGreaterThan(0);
    expect(specShort(c.squad.map((id) => w.players[id])).find((x) => x.g === 'GK')?.have).toBe(1);
    expect(tips.some((t) => t.key.startsWith('thin:') && t.title.includes('골키퍼'))).toBe(true);
    ensureManager(w);
    for (const t of tips) { expect(nextTip(w)?.key).toBe(t.key); markTipSeen(w, t.key); }
    expect(nextTip(w)).toBeNull();
  });

  it('차출 예상 (2023-24 1월 이적시장) = 실제로 대륙 대회에 간 내 선수', () => {
    const w = createWorld(input('2023-24', ['eng1', 'fra1']), LIV, 5);
    while (w.date < '2024-01-02') advanceDay(w);
    const c = w.clubs[LIV];
    const tipsBefore = clubTips(w).filter((t) => t.key.startsWith('callup:'));
    const predicted = new Set(tipsBefore.flatMap((t) => t.players ?? []));
    while (w.date < '2024-01-08') advanceDay(w);
    const actual = new Set(c.squad.filter((id) => w.players[id].away));
    if (tipsBefore.length) {
      // 예상한 선수 대부분이 실제로 감 (그사이 부상 · 전력 순위 변동은 조금 다를 수 있음)
      const hit = [...predicted].filter((id) => actual.has(id)).length;
      expect(hit / predicted.size).toBeGreaterThanOrEqual(0.7);
      for (const t of tipsBefore) expect(t.title).toMatch(/대륙 대회: 차출 예상 \d+명/);
    } else {
      // 팁이 없으면: 차출 때문에 기준 아래로 줄어드는 자리가 없어야 함 (원래 얇은 자리는 그대로)
      const all = specCounts(c.squad.map((id) => w.players[id]));
      for (const x of specShort(c.squad.map((id) => w.players[id]).filter((p) => !actual.has(p.id)))) expect(x.have).toBe(all[x.g]);
    }
  });
  it('차출로 윙어가 기준 아래로 줄면 팁 (2023-24 1월): 팁에 나온 선수가 실제로 차출됨', () => {
    const w = createWorld(input('2023-24', ['eng1']), LIV, 5);
    while (w.date < '2024-01-02') advanceDay(w);
    const c = w.clubs[LIV];
    const ws = c.squad.map((id) => w.players[id]).filter((p) => coverOf(p).has('W'));
    const star = ws.find((p) => ['CAF', 'AFC'].includes(confedOf(p.nation) ?? '') && overall(p) >= 80)!;
    expect(star).toBeTruthy();
    const keep = [star, ...ws.filter((p) => p !== star).slice(0, 3)];
    c.squad = c.squad.filter((id) => !ws.some((p) => p.id === id) || keep.some((p) => p.id === id));
    const tip = clubTips(w).find((t) => t.key.startsWith('callup:') && t.players?.includes(star.id))!;
    expect(tip.body).toContain('윙어 3/4');
    while (w.date < '2024-01-08') advanceDay(w);
    expect(w.players[star.id].away).toBeTruthy();
  });
  it('은퇴 가능성: 나이 많은 주력 선수 (게임의 은퇴 확률과 같은 값)', () => {
    const w = createWorld(input('2023-24', ['eng1']), LIV, 3);
    while (w.date < '2024-01-03') advanceDay(w);
    const c = w.clubs[LIV];
    const star = c.squad.map((id) => w.players[id]).sort((a, b) => overall(b) - overall(a))[0];
    star.birth = '1987-01-01';   // 다음 시즌 시작에 37세
    const tip = clubTips(w).find((t) => t.key.startsWith('retire:'))!;
    expect(tip.players).toContain(star.id);
    expect(retireRisk(w, star)).toBe(retireChance(37, baseAvg(star)));
    expect(tip.notes![star.id]).toContain('37세 · 은퇴 가능성 높음');
  });

  it('떠날 위험: 사전 계약 · 이적 요청 · 낮은 바이아웃 (남은 날 동안 확률)', () => {
    const w = createWorld(input('2023-24', ['eng1']), LIV, 3);
    while (w.date < '2024-01-21') advanceDay(w);
    const c = w.clubs[LIV];
    const [a, b, d] = c.squad.map((id) => w.players[id]).filter((p) => !p.loan && !p.precontract && !p.saga).sort((x, y) => overall(y) - overall(x));
    const other = Object.keys(w.clubs).find((id) => id !== LIV && w.competitions[w.clubs[id].league])!;
    a.precontract = { club: other, wage: 1000, years: 3, date: w.date };
    b.saga = { kind: 'move', stage: 1, since: w.date, next: '2024-02-10', target: other, club: LIV };
    d.buyout = Math.round(marketValue(w, d)); d.buyoutClub = LIV;
    const tip = clubTips(w).find((t) => t.key.startsWith('leave:'))!;
    expect(tip.players!.slice(0, 2)).toEqual([a.id, b.id]);
    expect(tip.notes![a.id]).toContain(`{c:${other}} 와 사전 계약`);
    expect(tip.notes![b.id]).toContain('이적 요청 (공개 인터뷰)');
    const left = 11;   // 1/21 ~ 1/31
    expect(tip.notes![d.id]).toContain(`최대 ${Math.round((1 - Math.pow(1 - buyoutDailyChance(w, d), left)) * 100)}%`);
  });
});
