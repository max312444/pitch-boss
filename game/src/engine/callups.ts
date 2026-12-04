// 겨울 대륙 대회 차출 (구단 모드): 아프리카 · 아시아 대륙 대회가 시즌 중 (12~2월) 열리면 그 나라 대표 선수가 몇 주 동안 구단을 떠난다
//  - 언제: 실제로 겨울에 열린 대회 (CUPS). 실제 일정이 없는 뒤 시즌은 아프리카 2년 · 아시아 4년마다 1월에 연다고 본다
//  - 누가: 대회 7일 전, 참가국 (대륙 안 전력 순 16 · 24개국) 마다 상위 23명 → away (구단 경기 · 선발에서 빠짐, squad.ts available)
//  - 얼마나: 나라마다 전력 + 운으로 어디까지 가는지 정해 (조별리그 · 16강 · 8강 · 4강 · 결승) 탈락 이틀 뒤 돌아온다
//  - 돌아올 때: 체력 ↓ · 경기 감각 ↑, 우승국 선수는 사기 ↑ · A매치 기록 (caps) 은 치른 경기 수만큼. 대회 중 부상 위험
//  - 빠진 경기는 출전 불만 (loyalty.ts) 에 넣지 않는다. 세계 대회 모드 (w.intl) 에는 없음
import type { GameEvent, World } from './types';
import type { Rng } from './rng';
import { ALL_NATIONS, confedOf, nationStrength, playCap, selectSquad, type Confed } from './national';

export interface ContinentalCup { confed: Confed; name: string; start: string; end: string; teams: 16 | 24 }

const NAME: Partial<Record<Confed, string>> = { CAF: '아프리카 대륙 대회', AFC: '아시아 대륙 대회' };
// 실제로 시즌 중 (겨울) 에 열린 대회: [시작, 끝, 참가국 수]. 여름 대회 (2019 아프리카 · 2000 · 2004 · 2007 아시아 등) 는 구단 경기와 안 겹쳐 뺌
const CUPS: [Confed, string, string, 16 | 24][] = [
  ['CAF', '2002-01-19', '2002-02-10', 16], ['CAF', '2004-01-24', '2004-02-14', 16], ['CAF', '2006-01-20', '2006-02-10', 16],
  ['CAF', '2008-01-20', '2008-02-10', 16], ['CAF', '2010-01-10', '2010-01-31', 16], ['CAF', '2012-01-21', '2012-02-12', 16],
  ['CAF', '2013-01-19', '2013-02-10', 16], ['CAF', '2015-01-17', '2015-02-08', 16], ['CAF', '2017-01-14', '2017-02-05', 16],
  ['CAF', '2022-01-09', '2022-02-06', 24], ['CAF', '2024-01-13', '2024-02-11', 24], ['CAF', '2025-12-21', '2026-01-18', 24],
  ['AFC', '2011-01-07', '2011-01-29', 16], ['AFC', '2015-01-09', '2015-01-31', 16], ['AFC', '2019-01-05', '2019-02-01', 24],
  ['AFC', '2024-01-12', '2024-02-10', 24], ['AFC', '2027-01-07', '2027-02-05', 24],
];
/** 실제 일정이 끝난 뒤: 아프리카 2029 · 2031 …, 아시아 2031 · 2035 … (1월 셋째 주 무렵 · 4주) */
const LAST_REAL = 2027;

const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
const LEAVE = 7, BACK = 2;

/** 이 시즌 (7월 ~ 이듬해 6월) 에 열리는 겨울 대륙 대회 */
export function continentalCups(season: string): ContinentalCup[] {
  const y = +season.slice(0, 4);
  const from = `${y}-07-01`, to = `${y + 1}-06-30`;
  const list = CUPS.map(([confed, start, end, teams]) => ({ confed, name: NAME[confed]!, start, end, teams }));
  const ny = y + 1;
  if (ny > LAST_REAL) {
    if (ny % 2 === 1) list.push({ confed: 'CAF', name: NAME.CAF!, start: `${ny}-01-15`, end: `${ny}-02-11`, teams: 24 });
    if ((ny - 2031) % 4 === 0) list.push({ confed: 'AFC', name: NAME.AFC!, start: `${ny}-01-09`, end: `${ny}-02-05`, teams: 24 });
  }
  return list.filter((c) => c.start >= from && c.start <= to);
}

/** 단계 (0 조별리그 · 1 16강 · 2 8강 · 3 4강 · 4 준우승 · 5 우승) 별 경기 수 · 탈락 날 (대회 기간 비율) */
const GAMES = [3, 4, 5, 6, 7, 7];
const OUT_AT = [0.45, 0.6, 0.73, 0.87, 1, 1];

/** 참가국과 어디까지 가는지: 전력 + 운 (표준편차 3) 순으로 우승 · 준우승 · 4강 2 · 8강 4 · 16강 8 (24개국) · 나머지 조별리그 */
export function cupRun(w: World, cup: ContinentalCup, rng: Rng): { nation: string; stage: number }[] {
  const nations = ALL_NATIONS.filter((n) => confedOf(n) === cup.confed)
    .map((n) => ({ n, s: nationStrength(w, n) }))
    .sort((a, b) => b.s - a.s).slice(0, cup.teams)
    .map((x) => ({ n: x.n, s: x.s + rng.normal() * 3 }))
    .sort((a, b) => b.s - a.s);
  const r16 = cup.teams === 24 ? 16 : 8;
  return nations.map((x, i) => ({ nation: x.n, stage: i === 0 ? 5 : i === 1 ? 4 : i < 4 ? 3 : i < 8 ? 2 : i < r16 && cup.teams === 24 ? 1 : 0 }));
}

/** 하루: 대회 7일 전 차출 · 돌아올 날이 된 선수 복귀 */
export function continentalDay(w: World, rng: Rng): GameEvent[] {
  if (w.intl) return [];
  const events: GameEvent[] = [];
  const me = w.userClubId;

  // 복귀: 대회 결과를 이때 반영 (경기 · 이동으로 지침, 감각 ↑, 우승국 사기 ↑ · 조별리그 탈락 조금 ↓, A매치 기록)
  const backMine: string[] = [], champs: string[] = [], hurtMine: string[] = [];
  for (const p of Object.values(w.players)) {
    if (!p.away || w.date < p.away.until) continue;
    const stage = p.away.stage ?? 0;
    p.away = undefined;
    for (let g = 0; g < GAMES[stage]; g++) if (rng.chance(0.75)) playCap(p, rng);
    p.fitness = Math.max(50, p.fitness - rng.int(10, 25));
    p.sharpness = Math.min(100, Math.max(p.sharpness, 70) + 10);
    p.morale = Math.max(0, Math.min(100, p.morale + (stage === 5 ? 20 : stage === 0 ? -5 : 0)));
    if (p.clubId === me) { backMine.push(p.id); if (stage === 5) champs.push(p.id); if (p.injury) hurtMine.push(p.id); }
  }
  if (backMine.length) events.push({ type: 'callup', kind: 'back', date: w.date, players: backMine, injured: hurtMine, champions: champs });

  // 차출
  for (const cup of continentalCups(w.season)) {
    if (w.date !== addDays(cup.start, -LEAVE)) continue;
    const len = (Date.parse(cup.end) - Date.parse(cup.start)) / 86400000;
    const mine: string[] = [], hurt: string[] = [];
    let until = '';
    for (const { nation, stage } of cupRun(w, cup, rng)) {
      const back = addDays(cup.start, Math.round(len * OUT_AT[stage]) + BACK);
      for (const p of selectSquad(w, nation, 23)) {
        p.away = { until: back, label: cup.name, stage };
        // 대회 중 부상 (떠나 있는 동안 낫기 시작해서, 길면 돌아온 뒤에도 남음)
        const injured = rng.chance(0.04 * (0.6 + p.hidden.injuryProne / 20));
        if (injured) p.injury = { days: rng.int(14, 45), label: `${cup.name} 중 부상` };
        if (p.clubId === me) { mine.push(p.id); if (injured) hurt.push(p.id); if (back > until) until = back; }
      }
    }
    if (mine.length) events.push({ type: 'callup', kind: 'continental', date: w.date, players: mine, injured: hurt, cup: cup.name, until });
  }
  return events;
}
