// 주급 요구: 구단 수준에 맞게 (2부 선수가 재계약 때 갑자기 1부 큰 구단 주급을 부르지 않게)
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createWorld, type SeasonInput } from './world';
import { payScale, wageDemand, wageForAbility } from './transfer';
import { renewDemand } from './contract';
import { overall } from './ratings';
import { investStart } from './myclub';
import type { ClubSeasonFile, LeagueSeasonFile } from '../data/types';

const DATA = path.resolve(__dirname, '../../../data-public');
const clubsOf = (season: string, id: string) => {
  const dir = path.join(DATA, 'seasons', season, id);
  const meta: LeagueSeasonFile = JSON.parse(fs.readFileSync(path.join(dir, '_league.json'), 'utf8'));
  return meta.clubs.map((c) => JSON.parse(fs.readFileSync(path.join(dir, `${c}.json`), 'utf8')) as ClubSeasonFile);
};
const load = (season: string, ids: string[]): SeasonInput => ({ season, leagues: ids.map((id) => ({ id, clubs: clubsOf(season, id) })) });
const med = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[s.length >> 1]; };

describe('주급 수준', () => {
  const w = createWorld(load('2015-16', ['eng1', 'eng2']), 'c83d96l', 3);
  const eng2 = Object.values(w.clubs).filter((c) => c.league === 'eng2');
  const eng1 = Object.values(w.clubs).filter((c) => c.league === 'eng1');

  it('2부 구단 주급 수준은 1부보다 낮다', () => {
    const s2 = med(eng2.map((c) => payScale(w, c.id))), s1 = med(eng1.map((c) => payScale(w, c.id)));
    console.log('구단 주급 수준 중간값', { '1부': s1.toFixed(2), '2부': s2.toFixed(2) });
    expect(s2).toBeLessThan(s1);
  });

  it('2부 선수 재계약: 갑자기 2~3배를 부르지 않는다 (예전 방식과 비교)', () => {
    const ps = eng2.flatMap((c) => c.squad.map((id) => w.players[id])).filter((p) => p.wage >= 2000);
    const now = ps.map((p) => renewDemand(w, p) / p.wage);
    const old = ps.map((p) => Math.max(wageForAbility(w, overall(p)), p.wage * 1.1) / p.wage);
    console.log('재계약 요구 ÷ 지금 주급', { 예전_중간: med(old).toFixed(2), 예전_2배넘음: old.filter((r) => r >= 2).length, 지금_중간: med(now).toFixed(2), 지금_최대: Math.max(...now).toFixed(2), 선수: ps.length });
    expect(med(now)).toBeLessThan(1.5);
    expect(Math.max(...now)).toBeLessThanOrEqual(2.2);
  });

  it('이적할 때 원하는 주급: 지금 주급의 2배 (23세 이하 2.5배) 를 넘지 않는다 (능력에 비해 아주 적게 받던 선수 제외)', () => {
    const big = [...eng1].sort((a, b) => payScale(w, b.id) - payScale(w, a.id))[0].id;
    const ps = Object.values(w.players).filter((p) => p.clubId && p.clubId !== big && !p.loan && p.wage >= 2000);
    const r = ps.map((p) => wageDemand(w, p, big) / p.wage);
    const over = ps.filter((p) => wageDemand(w, p, big) > Math.max(3000, p.wage * 2.5) + 500 && wageDemand(w, p, big) > wageForAbility(w, overall(p)) * 0.25 + 500);
    console.log('이적 요구 주급 ÷ 지금 주급 (큰 구단으로)', { 중간: med(r).toFixed(2), 최대: Math.max(...r).toFixed(2), 두배넘음: r.filter((x) => x > 2).length, 선수: ps.length });
    expect(over.length).toBe(0);
  });

  it('자유계약 선수는 데려가는 구단 형편에 맞춘다: 2부 구단에는 덜 요구', () => {
    const p = Object.values(w.players).find((x) => x.clubId && overall(x) >= 70)!;
    const fa = { ...p, clubId: null };
    const small = eng2.sort((a, b) => payScale(w, a.id) - payScale(w, b.id))[0].id;
    const big = eng1.sort((a, b) => payScale(w, b.id) - payScale(w, a.id))[0].id;
    expect(wageDemand(w, fa, small)).toBeLessThan(wageDemand(w, fa, big));
  });

  it('투자 인수: 주급 예산이 리그 상위 1/3 수준', () => {
    const clubs = clubsOf('2015-16', 'eng2');
    const last = [...clubs].sort((a, b) => a.reputation - b.reputation)[0];
    const top = [...clubs].sort((a, b) => b.reputation - a.reputation).slice(0, Math.ceil(clubs.length / 3));
    const s = investStart(clubs, last);
    console.log('투자 인수 주급 예산', { 꼴찌구단: last.finance.wageBudget, 리그중간: med(clubs.map((c) => c.finance.wageBudget)), 투자인수: s.finance.wageBudget });
    expect(s.finance.wageBudget).toBeGreaterThanOrEqual(med(top.map((c) => c.finance.wageBudget)) - 1000);   // 1000 단위 반올림
  });
});
