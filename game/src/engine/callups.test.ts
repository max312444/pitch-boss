// 대표팀 차출 테스트: 겨울 대륙 대회 일정 · 차출 동안 구단 경기 불참 · 복귀 · A매치 기록
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { advanceDay, createWorld, type SeasonInput } from './world';
import { continentalCups } from './callups';
import { intlBreaks } from './national';
import { available } from './squad';
import type { ClubSeasonFile, LeagueSeasonFile } from '../data/types';

const DATA = path.resolve(__dirname, '../../../data-public');
const meta = (season: string, league: string): LeagueSeasonFile => JSON.parse(fs.readFileSync(path.join(DATA, 'seasons', season, league, '_league.json'), 'utf8'));
const clubsOf = (season: string, league: string): ClubSeasonFile[] =>
  meta(season, league).clubs.map((c) => JSON.parse(fs.readFileSync(path.join(DATA, 'seasons', season, league, `${c}.json`), 'utf8')) as ClubSeasonFile);
const LEAGUES = ['eng1', 'fra1'];
const input = (s: string): SeasonInput => ({ season: s, leagues: LEAGUES.map((id) => ({ id, clubs: clubsOf(s, id) })) });
const LIV = 'c83d96l';
const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);

describe('대표팀 차출', () => {
  it('겨울 대륙 대회 일정: 실제로 겨울에 열린 대회만 · 실제 일정 뒤는 규칙대로', () => {
    expect(continentalCups('2023-24').map((c) => `${c.confed} ${c.start}`).sort()).toEqual(['AFC 2024-01-12', 'CAF 2024-01-13']);
    expect(continentalCups('2025-26').map((c) => `${c.confed} ${c.start}`)).toEqual(['CAF 2025-12-21']);
    expect(continentalCups('2018-19').map((c) => c.confed)).toEqual(['AFC']);   // 2019 아프리카는 여름 대회
    expect(continentalCups('2020-21')).toEqual([]);
    expect(continentalCups('2028-29').map((c) => c.confed)).toEqual(['CAF']);
    expect(continentalCups('2030-31').map((c) => c.confed).sort()).toEqual(['AFC', 'CAF']);
    expect(continentalCups('2003-04')[0].teams).toBe(16);
  });

  it('2023-24: 대회 7일 전에 떠나 구단 경기에 안 나오고, 탈락 뒤 돌아옴 · 출전 불만 없음 · A매치 기록', () => {
    const w = createWorld(input('2023-24'), LIV, 5);
    const leave = addDays('2024-01-12', -7);   // 아시아 1/5 · 아프리카 1/6 출발
    // A매치 기간: 9월 차출 뒤 대표 선수에게 A매치 기록이 쌓임
    while (w.date <= intlBreaks('2023-24')[0]) advanceDay(w);
    expect(Object.values(w.players).filter((p) => p.caps?.apps).length).toBeGreaterThan(300);

    while (w.date < leave) advanceDay(w);
    expect(Object.values(w.players).some((p) => p.away)).toBe(false);
    const events = [...advanceDay(w), ...advanceDay(w)];   // 떠나는 날 (두 대회)
    const away = Object.values(w.players).filter((p) => p.away && p.clubId);
    expect(away.length).toBeGreaterThan(20);
    expect(new Set(away.map((p) => p.away!.label)).size).toBe(2);
    for (const p of away) expect(available(p)).toBe(false);
    const mine = away.filter((p) => p.clubId === LIV);
    if (mine.length) expect(events.some((e) => e.type === 'callup' && e.kind === 'continental')).toBe(true);

    // 떠나 있는 동안: 구단 경기 출전 없음 · 벤치 연속 경기 수도 안 늘어남
    const before = new Map(away.map((p) => [p.id, { club: p.clubId, apps: p.stats.apps + p.stats.subApps + (p.cupStats?.apps ?? 0), bench: p.benchStreak, caps: p.caps?.apps ?? 0 }]));
    const backs = new Map<string, string>();
    while (w.date < '2024-02-20') {
      for (const p of away) if (p.away) {
        const b = before.get(p.id)!;
        if (p.clubId !== b.club) continue;   // 1월 이적시장에서 팔린 선수 (새 구단에서 기록이 다시 시작)
        expect(p.stats.apps + p.stats.subApps + (p.cupStats?.apps ?? 0)).toBe(b.apps);
        expect(p.benchStreak).toBe(b.bench);
      } else if (!backs.has(p.id)) backs.set(p.id, w.date);
      advanceDay(w);
    }
    // 모두 돌아옴 (늦어도 결승 이틀 뒤) · 일찍 떨어진 나라는 일찍
    expect(away.every((p) => !p.away)).toBe(true);
    const dates = [...backs.values()].sort();
    expect(dates[0] < dates[dates.length - 1]).toBe(true);
    expect(dates[dates.length - 1] <= addDays('2024-02-11', 3)).toBe(true);
    // 대회 경기만큼 A매치 기록 ↑ (조별리그만 해도 3경기)
    const gained = away.filter((p) => (p.caps?.apps ?? 0) > before.get(p.id)!.caps).length;
    expect(gained / away.length).toBeGreaterThan(0.9);
  });

  it('리버풀 2023-24: 대륙 대회에 차출된 선수 = 받은편지함 소식', () => {
    const w = createWorld(input('2023-24'), LIV, 8);
    while (w.date <= '2024-01-06') advanceDay(w);
    const gone = w.clubs[LIV].squad.map((id) => w.players[id]).filter((p) => p.away);
    expect(gone.length).toBeGreaterThan(0);   // 리버풀에는 아프리카 대표 선수가 있음
    const sent = w.inbox.flatMap((e) => (e.type === 'callup' && e.kind === 'continental' ? e.players : []));
    expect(sent.sort()).toEqual(gone.map((p) => p.id).sort());   // 받은편지함 소식 (대회마다 하나)
  });
});
