// 협상 인내심: 횟수 대신 인내심이 바닥나면 결렬 (개인 계약 · 재계약 · 판매 역제안)
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createWorld, type SeasonInput } from './world';
import { counterOffer, talkBanned } from './transfer';
import { PATIENCE_LAST, patienceHit } from './patience';
import type { ClubSeasonFile, LeagueSeasonFile } from '../data/types';

const DATA = path.resolve(__dirname, '../../../data-public');
const LIV = 'c83d96l';
const load = (season: string, id: string): SeasonInput => { const dir = path.join(DATA, 'seasons', season, id); const meta: LeagueSeasonFile = JSON.parse(fs.readFileSync(path.join(dir, '_league.json'), 'utf8')); return { season, leagues: [{ id, clubs: meta.clubs.map((c) => JSON.parse(fs.readFileSync(path.join(dir, `${c}.json`), 'utf8')) as ClubSeasonFile) }] }; };

describe('협상 인내심', () => {
  it('원하는 값과 멀수록 많이 깎이고, 침착한 선수 (기질 높음) 는 덜 깎인다', () => {
    expect(patienceHit(0.02)).toBeLessThan(patienceHit(0.1));
    expect(patienceHit(0.1)).toBeLessThan(patienceHit(0.4));
    expect(patienceHit(0.1, 20)).toBeLessThan(patienceHit(0.1, 10));
    expect(patienceHit(0.1, 1)).toBeGreaterThan(patienceHit(0.1, 10));
    // 조금 모자라면 여러 번 (3번 넘게) 버틴다
    expect(Math.ceil(100 / patienceHit(0.05))).toBeGreaterThan(3);
  });

  it('판매 역제안: 조금 높게 부르면 3번을 넘어도 계속 협상, 인내심이 얼마 안 남으면 최대 금액까지 · 바닥나면 손을 뗀다', () => {
    const w = createWorld(load('2025-26', 'eng1'), LIV, 7);
    w.date = '2025-07-05';
    const pid = w.clubs[LIV].squad[0], from = Object.keys(w.clubs).find((c) => c !== LIV)!;
    const o = { id: 'x', player: pid, from, fee: 20e6, max: 30e6, tries: 0, date: w.date, expires: '2025-07-08' };
    w.offers = [o];
    const results: string[] = [];
    let last = counterOffer(w, o, 32e6);   // 최대보다 약간 높게 (약 7%)
    results.push(last.result);
    while (last.result !== 'withdraw' && results.length < 30) { last = counterOffer(w, o, 32e6); results.push(last.result); }
    expect(results.length).toBeGreaterThan(3);              // 예전에는 3번이면 끝
    expect(results.at(-1)).toBe('withdraw');
    expect(talkBanned(w, `${pid}:${from}`)).not.toBeNull();
    // 인내심이 얼마 안 남았을 때는 최대 금액까지 올렸다
    const w2 = createWorld(load('2025-26', 'eng1'), LIV, 7);
    w2.date = '2025-07-05';
    const o2 = { id: 'y', player: pid, from, fee: 20e6, max: 30e6, tries: 0, date: w2.date, expires: '2025-07-08', mood: PATIENCE_LAST + 5 };
    w2.offers = [o2];
    const r = counterOffer(w2, o2, 32e6);
    expect(r.result).toBe('raise');
    expect(r.fee).toBe(30e6);
  });
});
