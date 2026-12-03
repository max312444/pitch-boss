// 유럽 대회: 챔피언스리그(ucl) · 유로파리그(uel) — 게임에 있는 5개 나라 구단만으로 만든 16팀 축소판
//  - 출전권: 지난 시즌 1부 최종 순위 (게임 순위. 첫 시즌은 실제 지난 시즌 순위 → 없으면 명성 순)
//    챔피언스리그 ENG 4 · ESP 4 · ITA 3 · GER 3 · FRA 2, 유로파리그는 그다음 순위 ENG 3 · ESP 3 · ITA 4 · GER 3 · FRA 3
//    국내 컵 우승팀이 아직 출전권이 없으면 그 나라 유로파리그 마지막 자리를 가져간다. 빠진 나라가 있으면 명성 순으로 채움
//  - 조별리그: 4개 조 × 4팀 (명성 순 포트 1~4, 같은 나라는 같은 조에 넣지 않음), 홈 · 원정 6경기, 조 1 · 2위 진출
//  - 8강: 조 1위 vs 다른 조 2위, 4강: 자유 추첨 (2경기 합산, 원정 다득점 없음, 동점이면 2차전 뒤 승부차기), 결승 단판
//  - 일정: 챔피언스리그 화요일 · 유로파리그 목요일 (리그 경기 앞뒤 하루는 피함). 결승은 리그가 끝난 뒤
//  - 상금: 참가 · 조별리그 승 · 무 · 라운드 진출 · 우승 (2024년 기준, 시대 보정)
//  - 2024-25 부터 (실제로 바뀐 해) 리그 페이즈 축소판: 24팀 한 순위표, 팀마다 8경기 (4개 포트에서 2팀씩, 홈 4 · 원정 4, 같은 나라는 안 만남)
//    1~4위 8강 직행 · 5~12위 플레이오프 (5-12 · 6-11 · 7-10 · 8-9, 2경기 합산) → 이긴 4팀 8강 · 13~24위 탈락
//    출전권 챔스 ENG 5 · ESP 5 · ITA 5 · GER 5 · FRA 4, 유로파도 그다음 순위로 같은 수
import type { Fixture, GameEvent, TableRow, World } from './types';
import { createRng, hashSeed, type Rng } from './rng';
import { applyResult, emptyRow, sortTable } from './standings';
import { nationOf, PAIRS } from './pyramid';
import { book, ECONOMY } from './finance';
import { addFans, fansOf, type Award } from './awards';
import { shootout } from './cup';
import { money } from '../ui/format';

export type EuroId = 'ucl' | 'uel';
export const EURO_IDS: EuroId[] = ['ucl', 'uel'];
export const isEuro = (id: string): id is EuroId => id === 'ucl' || id === 'uel';

export interface EuroGroup { name: string; teams: string[]; table: Record<string, TableRow> }
export interface EuroTie { a: string; b: string; legs: string[]; winner?: string; agg?: [number, number]; pens?: boolean }
export interface EuroRound { name: string; ties: EuroTie[] }
export interface EuroComp {
  id: EuroId;
  /** 'league' = 리그 페이즈 (2024-25~). 없으면 예전 조별리그 */
  format?: 'league';
  season: string;
  entrants: string[];
  groups: EuroGroup[];
  /** group = 조별리그 · 리그 페이즈 경기일, po = 리그 페이즈 뒤 플레이오프 */
  dates: { group: string[]; po?: string[]; qf: string[]; sf: string[]; final: string };
  /** 8강 · 준결승 · 결승 (진행되며 추가) */
  knockout: EuroRound[];
  fixtures: Fixture[];
  paid?: boolean;
  winner?: string;
  runnerUp?: string;
}

const SLOTS: Record<EuroId, Record<string, number>> = {
  ucl: { ENG: 4, ESP: 4, ITA: 3, GER: 3, FRA: 2 },
  uel: { ENG: 3, ESP: 3, ITA: 4, GER: 3, FRA: 3 },
};
const SIZE = 16;
/** 리그 페이즈 (2024-25~) */
export const LEAGUE_FROM = '2024-25';
export const isLeagueFormat = (season: string) => season >= LEAGUE_FROM;
const LEAGUE_SLOTS: Record<string, number> = { ENG: 5, ESP: 5, ITA: 5, GER: 5, FRA: 4 };
export const LEAGUE_SIZE = 24, LEAGUE_MD = 8;
/** 리그 페이즈 순위: 1~4 8강 직행 · 5~12 플레이오프 · 나머지 탈락 */
export const LEAGUE_DIRECT = 4, LEAGUE_PLAYOFF = 12;
export const LEAGUE_GROUP = 'L';

/** 상금 (2024년 기준 유로) */
const PRIZE: Record<EuroId, { entry: number; win: number; draw: number; po: number; qf: number; sf: number; final: number; champion: number }> = {
  ucl: { entry: 18.6e6, win: 2.1e6, draw: 0.7e6, po: 1e6, qf: 11e6, sf: 12.5e6, final: 15.5e6, champion: 6.5e6 },
  uel: { entry: 4.3e6, win: 0.45e6, draw: 0.15e6, po: 0.3e6, qf: 1.8e6, sf: 2.8e6, final: 4.6e6, champion: 6e6 },
};
const eraFactor = (season: string) => ECONOMY * Math.min(1.3, 1.07 ** (+season.slice(0, 4) - 2024));
export const euroPrize = (c: EuroComp, k: keyof (typeof PRIZE)['ucl']) => Math.round((PRIZE[c.id][k] * eraFactor(c.season)) / 1000) * 1000;

const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (s: string, n: number) => iso(new Date(Date.parse(s + 'T00:00:00Z') + n * 86400000));
const dow = (s: string) => new Date(s + 'T00:00:00Z').getUTCDay();

/** 기간 안의 요일 중 리그 경기 앞뒤 하루가 아닌 날을 n개 고르게 */
function pickDates(from: string, to: string, weekday: number, n: number, busy: Set<string>): string[] {
  let d = from;
  while (dow(d) !== weekday) d = addDays(d, 1);
  const all: string[] = [];
  for (; d <= to; d = addDays(d, 7)) all.push(d);
  const free = all.filter((x) => ![-1, 0, 1].some((k) => busy.has(addDays(x, k))));
  const pool = free.length >= n ? free : all;
  if (n === 1) return [pool[0]];
  return Array.from({ length: n }, (_, i) => pool[Math.round((i * (pool.length - 1)) / (n - 1))]);
}

export function euroDates(id: EuroId, season: string, busy: Set<string>): EuroComp['dates'] {
  const y = +season.slice(0, 4);
  const wd = id === 'ucl' ? 2 : 4;
  const last = [...busy].filter((d) => d < `${y + 1}-08-31`).sort().at(-1) ?? `${y + 1}-05-25`;
  const fin = id === 'ucl' ? addDays(last, 7 + ((6 - dow(addDays(last, 7)) + 7) % 7)) : addDays(last, 4);
  if (isLeagueFormat(season)) return {
    group: pickDates(`${y}-09-14`, `${y + 1}-01-31`, wd, LEAGUE_MD, busy),
    po: pickDates(`${y + 1}-02-07`, `${y + 1}-02-28`, wd, 2, busy),
    qf: pickDates(`${y + 1}-03-01`, `${y + 1}-04-14`, wd, 2, busy),
    sf: pickDates(`${y + 1}-04-21`, `${y + 1}-05-16`, wd, 2, busy),
    final: fin,
  };
  return {
    group: pickDates(`${y}-09-14`, `${y}-12-14`, wd, 6, busy),
    qf: pickDates(`${y + 1}-03-01`, `${y + 1}-04-14`, wd, 2, busy),
    sf: pickDates(`${y + 1}-04-21`, `${y + 1}-05-16`, wd, 2, busy),
    final: fin,
  };
}

/** 나라별 1부 순위: 지난 시즌 게임 순위 → 실제 지난 시즌 순위 → 명성 순. 지금 경기하는 리그에 있는 구단만 */
function nationOrder(w: World, top: string, real?: string[]): string[] {
  const playing = (id: string) => !!w.clubs[id] && !!w.competitions[w.clubs[id].league];
  const prev = w.history.filter((h) => h.league === top).at(-1);
  const base = prev ? prev.table.map((r) => r.club) : real ?? [];
  const order = base.filter(playing);
  const rest = Object.values(w.clubs).filter((c) => c.league === top && !order.includes(c.id)).sort((a, b) => b.reputation - a.reputation).map((c) => c.id);
  return [...order, ...rest];
}

/** 출전 구단 정하기 */
export function qualify(w: World, realStandings: Record<string, string[]> = {}, league = false): Record<EuroId, string[]> {
  const size = league ? LEAGUE_SIZE : SIZE;
  const slots = (id: EuroId, nation: string) => (league ? LEAGUE_SLOTS[nation] : SLOTS[id][nation]) ?? 0;
  const out: Record<EuroId, string[]> = { ucl: [], uel: [] };
  const used = new Set<string>();
  const orders: Record<string, string[]> = {};
  for (const [nation, [top]] of Object.entries(PAIRS)) if (w.competitions[top]) orders[nation] = nationOrder(w, top, realStandings[top]);
  const prevSeason = w.history.at(-1)?.season;
  for (const id of EURO_IDS) {
    for (const [nation, order] of Object.entries(orders)) {
      const picks = order.filter((c) => !used.has(c)).slice(0, slots(id, nation));
      // 국내 컵 우승팀: 출전권이 없으면 유로파리그 마지막 자리
      if (id === 'uel') {
        const cw = (w.cupHistory ?? []).find((h) => h.season === prevSeason && nationOf(w.clubs[h.winner]?.league ?? '') === nation)?.winner;
        if (cw && !used.has(cw) && !picks.includes(cw) && w.clubs[cw] && w.competitions[w.clubs[cw].league]) { picks.pop(); picks.push(cw); }
      }
      for (const c of picks) { used.add(c); out[id].push(c); }
    }
    // 모자라면 남은 구단 중 명성 순
    const extra = Object.values(orders).flat().filter((c) => !used.has(c)).sort((a, b) => w.clubs[b].reputation - w.clubs[a].reputation);
    while (out[id].length < size && extra.length) { const c = extra.shift()!; used.add(c); out[id].push(c); }
  }
  return out;
}

function shuffle<T>(xs: T[], rng: Rng): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = rng.int(0, i); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** 조 추첨: 명성 순 포트 4개, 같은 나라는 같은 조에 넣지 않음 (안 되면 다시, 끝내 안 되면 제한 없이) */
export function drawGroups(w: World, teams: string[], rng: Rng): string[][] {
  const seeded = [...teams].sort((a, b) => w.clubs[b].reputation - w.clubs[a].reputation);
  const pots = [0, 1, 2, 3].map((p) => seeded.slice(p * 4, p * 4 + 4));
  const nat = (c: string) => nationOf(w.clubs[c].league);
  for (let attempt = 0; attempt < 300; attempt++) {
    const groups: string[][] = [[], [], [], []];
    let ok = true;
    for (const pot of pots) {
      const order = shuffle(pot, rng);
      const free = [0, 1, 2, 3];
      // 남은 조 중 같은 나라가 없는 곳에 (선택지가 적은 팀부터)
      const fits = (c: string) => free.filter((g) => !groups[g].some((x) => nat(x) === nat(c)));
      order.sort((a, b) => fits(a).length - fits(b).length);
      for (const c of order) {
        const f = fits(c);
        if (!f.length) { ok = false; break; }
        const g = f[rng.int(0, f.length - 1)];
        groups[g].push(c);
        free.splice(free.indexOf(g), 1);
      }
      if (!ok) break;
    }
    if (ok) return groups;
  }
  return [0, 1, 2, 3].map((g) => pots.map((p) => p[g]));
}

/**
 * 리그 페이즈 대진 (24팀 · 8경기): 명성 순 포트 4개 (6팀씩). 포트 짝마다 팀이 상대 포트 (같은 포트 포함) 2팀과 한 번씩 (홈 1 · 원정 1)
 *  (포트는 leaguePots) 짝마다 한 바퀴 고리 (같은 포트: 6팀 고리, 다른 포트: a1 b1 a2 b2 … 12팀 고리) 로 만들어 고리 방향대로 홈 → 원정. 같은 나라끼리는 피한다
 *  고리는 짝수 길이라 경기일 2개로 나뉜다: (1·1 2·2 3·3 4·4) (1·2 3·4) (1·3 2·4) (1·4 2·3) × 2 = 8 경기일, 경기일마다 24팀 모두 한 경기
 */
/** 리그 페이즈 포트: 명성 순 6팀씩. 한 포트에 같은 나라가 4팀 이상이면 (같은 나라끼리 만날 수밖에 없음) 이웃 포트와 맞바꾼다 */
export function leaguePots(w: World, teams: string[]): string[][] {
  const seeded = [...teams].sort((a, b) => w.clubs[b].reputation - w.clubs[a].reputation);
  const pots = [0, 1, 2, 3].map((p) => seeded.slice(p * 6, p * 6 + 6));
  const nat = (c: string) => nationOf(w.clubs[c].league) ?? '';
  const n = (pot: string[], x: string) => pot.filter((t) => nat(t) === x).length;
  for (let guard = 0; guard < 40; guard++) {
    const p = pots.findIndex((pot) => pot.some((t) => n(pot, nat(t)) > 3));
    if (p < 0) break;
    const x = nat(pots[p].find((t) => n(pots[p], nat(t)) > 3)!);
    const out = [...pots[p]].reverse().find((t) => nat(t) === x)!;   // 그 나라 중 명성 가장 낮은 팀
    const q = p < 3 ? p + 1 : p - 1;
    const inn = (q > p ? pots[q] : [...pots[q]].reverse()).find((t) => nat(t) !== x && n(pots[p], nat(t)) < 3 && n(pots[q], x) < 3);
    if (!inn) break;
    pots[p][pots[p].indexOf(out)] = inn;
    pots[q][pots[q].indexOf(inn)] = out;
  }
  return pots;
}

export function drawLeague(w: World, teams: string[], rng: Rng): { home: string; away: string }[][] {
  const pots = leaguePots(w, teams);
  const nat = (c: string) => nationOf(w.clubs[c].league);
  /** 고리 하나: 순서대로 이어 붙이고, 같은 나라가 붙지 않게 여러 번 섞어 본다 */
  const ring = (p: number, q: number): string[] => {
    let best: string[] = [], bestBad = 99;
    for (let k = 0; k < 400 && bestBad; k++) {
      const a = shuffle(pots[p], rng), b = p === q ? [] : shuffle(pots[q], rng);
      const cyc = p === q ? a : a.flatMap((x, i) => [x, b[i]]);
      const bad = cyc.filter((x, i) => nat(x) === nat(cyc[(i + 1) % cyc.length])).length;
      if (bad < bestBad) { best = cyc; bestBad = bad; }
    }
    return best;
  };
  /** 고리 → 경기일 2개 (짝수 번째 이음 · 홀수 번째 이음). 경기일마다 방향을 바꿔 홈 · 원정이 한 번씩 */
  const split = (cyc: string[]) => [0, 1].map((par) => cyc.flatMap((x, i) => (i % 2 === par ? [{ home: x, away: cyc[(i + 1) % cyc.length] }] : [])));
  const days: { home: string; away: string }[][] = [];
  for (const set of [[[0, 0], [1, 1], [2, 2], [3, 3]], [[0, 1], [2, 3]], [[0, 2], [1, 3]], [[0, 3], [1, 2]]]) {
    const parts = set.map(([p, q]) => split(ring(p, q)));
    for (const d of [0, 1]) days.push(parts.flatMap((x) => x[d]));
  }
  // 경기일 순서는 섞는다 (같은 포트끼리 첫날에 몰리지 않게)
  return shuffle(days, rng);
}

// 4팀 조 6경기 (홈 · 원정 한 번씩)
const MD: [number, number][][] = [[[0, 1], [2, 3]], [[3, 0], [1, 2]], [[0, 2], [3, 1]], [[2, 0], [1, 3]], [[1, 0], [3, 2]], [[0, 3], [2, 1]]];
const GROUP_NAMES = ['A', 'B', 'C', 'D'];

/** 시즌 시작: 유럽 대회 만들기. busy = 리그 경기 날짜 */
export function createEurope(w: World, rng: Rng, realStandings: Record<string, string[]> = {}): Record<string, EuroComp> {
  // 나라가 3개 미만이면 만들지 않는다 (한 나라 구단끼리의 유럽 대회 방지)
  if (Object.values(PAIRS).filter(([top]) => w.competitions[top]).length < 3) return {};
  const season = Object.values(w.competitions)[0]?.season ?? w.season;
  const league = isLeagueFormat(season);
  const q = qualify(w, realStandings, league);
  const busy = new Set(Object.values(w.competitions).flatMap((c) => c.fixtures.map((f) => f.date)));
  const out: Record<string, EuroComp> = {};
  for (const id of EURO_IDS) {
    if (q[id].length < (league ? LEAGUE_SIZE : SIZE)) continue;
    const comp: EuroComp = { id, season, entrants: q[id], groups: [], dates: euroDates(id, season, busy), knockout: [], fixtures: [] };
    if (league) {
      comp.format = 'league';
      comp.groups.push({ name: LEAGUE_GROUP, teams: q[id], table: Object.fromEntries(q[id].map((t) => [t, emptyRow(t)])) });
      drawLeague(w, q[id], rng).forEach((games, md) => games.forEach(({ home, away }, k) => comp.fixtures.push({
        id: `${id}-${season}-L-${md + 1}-${k}`, league: id, round: md + 1, date: comp.dates.group[md],
        home, away, stage: 'euro', group: LEAGUE_GROUP, name: `리그 페이즈 ${md + 1}차전`,
      })));
      out[id] = comp;
      continue;
    }
    drawGroups(w, q[id], rng).forEach((teams, gi) => {
      const name = GROUP_NAMES[gi];
      comp.groups.push({ name, teams, table: Object.fromEntries(teams.map((t) => [t, emptyRow(t)])) });
      MD.forEach((pairs, md) => pairs.forEach(([h, a], k) => comp.fixtures.push({
        id: `${id}-${season}-${name}-${md + 1}-${k}`, league: id, round: md + 1, date: comp.dates.group[md],
        home: teams[h], away: teams[a], stage: 'euro', group: name, name: `${name}조 ${md + 1}차전`,
      })));
    });
    out[id] = comp;
  }
  return out;
}

/** 유럽 대회 경기 결과 (applyMatch 에서): 조 순위표 · 승무 상금 · 녹아웃 승부차기 */
export function onEuroResult(w: World, f: Fixture) {
  const c = w.europe?.[f.league];
  const s = f.result!;
  if (!c) return;
  if (f.group) {
    const g = c.groups.find((x) => x.name === f.group)!;
    applyResult(g.table, f.home, f.away, s.homeGoals, s.awayGoals);
    if (s.homeGoals === s.awayGoals) { book(w, f.home, 'prize', euroPrize(c, 'draw')); book(w, f.away, 'prize', euroPrize(c, 'draw')); }
    else book(w, s.homeGoals > s.awayGoals ? f.home : f.away, 'prize', euroPrize(c, 'win'));
    return;
  }
  // 녹아웃: 단판(결승)이거나 2차전에서 합산 동점이면 승부차기
  const tie = c.knockout.flatMap((r) => r.ties).find((t) => t.legs.includes(f.id));
  if (!tie || f.id !== tie.legs.at(-1)) return;
  const [a, b] = aggregate(c, tie, f);
  if (a === b) {
    const pens = shootout(w, f.home, f.away, f.id);
    s.pens = pens;
  }
}

function aggregate(c: EuroComp, t: EuroTie, last?: Fixture): [number, number] {
  let a = 0, b = 0;
  for (const id of t.legs) {
    const f = id === last?.id ? last : c.fixtures.find((x) => x.id === id);
    const r = f?.result;
    if (!f || !r) continue;
    if (f.home === t.a) { a += r.homeGoals; b += r.awayGoals; } else { a += r.awayGoals; b += r.homeGoals; }
  }
  return [a, b];
}

/** 대결 만들기: 2경기면 1차전은 b 홈, 2차전은 a 홈 */
function makeTie(c: EuroComp, round: string, a: string, b: string, dates: string[], idx: number): EuroTie {
  const legs = dates.map((date, i) => {
    const two = dates.length === 2;
    const home = two ? (i === 0 ? b : a) : a;
    const away = home === a ? b : a;
    const f: Fixture = {
      id: `${c.id}-${c.season}-ko-${round}-${idx}-${i + 1}`, league: c.id, round: 10 + c.knockout.length, date, home, away,
      stage: 'euro', name: two ? `${round} ${i + 1}차전` : round, ...(two ? { leg: i + 1 } : {}),
    };
    c.fixtures.push(f);
    return f.id;
  });
  return { a, b, legs };
}

/**
 * 매일 (경기 후): 참가 상금 · 조별리그 마감 · 8강 / 4강 / 결승 추첨 · 우승
 */
export function euroDay(w: World): GameEvent[] {
  const ev: GameEvent[] = [];
  if (!w.europe) return ev;
  for (const c of Object.values(w.europe)) {
    if (c.winner) continue;
    const note = (club: string, round: string, result: 'through' | 'out' | 'champion', prize?: number) =>
      ev.push({ type: 'cup', date: w.date, cup: c.id, club, round, result, ...(prize ? { prize } : {}) });
    if (!c.paid && w.date >= c.dates.group[0]) {
      c.paid = true;
      for (const t of c.entrants) book(w, t, 'prize', euroPrize(c, 'entry'));
    }
    const groupFx = c.fixtures.filter((f) => f.group);
    if (groupFx.some((f) => !f.result)) continue;
    const rng = createRng((w.seed ^ hashSeed(`${c.id}-${c.season}-${c.knockout.length}`)) >>> 0);

    /** 다음 라운드 날짜: 정해 둔 날이 이미 지났으면 사흘 뒤부터 */
    const ahead = (ds: string[]) => (ds[0] <= w.date ? ds.map((_, i) => addDays(w.date, 3 + i * 7)) : ds);
    if (!c.knockout.length && c.format === 'league') {
      // 리그 페이즈 마감: 1~4위 8강 직행 · 5~12위 플레이오프 (5-12 · 6-11 · 7-10 · 8-9) · 나머지 탈락
      const order = sortTable(c.groups[0].table).map((r) => r.club);
      order.forEach((x, i) => note(x, '리그 페이즈', i < LEAGUE_PLAYOFF ? 'through' : 'out'));
      const po = order.slice(LEAGUE_DIRECT, LEAGUE_PLAYOFF);
      c.knockout.push({ name: '플레이오프', ties: [0, 1, 2, 3].map((k) => makeTie(c, '플레이오프', po[k], po[po.length - 1 - k], ahead(c.dates.po ?? c.dates.qf), k)) });
      for (const t of order.slice(0, LEAGUE_DIRECT)) book(w, t, 'prize', euroPrize(c, 'qf'));
      for (const t of po) book(w, t, 'prize', euroPrize(c, 'po'));
      continue;
    }
    if (!c.knockout.length) {
      // 조별리그 마감 → 8강 추첨 (조 1위 vs 다른 조 2위)
      const firsts: string[] = [], seconds: string[] = [];
      for (const g of c.groups) {
        const order = sortTable(g.table).map((r) => r.club);
        firsts.push(order[0]); seconds.push(order[1]);
        for (const x of order.slice(0, 2)) note(x, '조별리그', 'through');
        for (const x of order.slice(2)) note(x, '조별리그', 'out');
      }
      let pairs: [string, string][] = [];
      for (let k = 0; k < 100; k++) {
        const sh = shuffle([0, 1, 2, 3], rng);
        if (sh.every((j, i) => j !== i)) { pairs = firsts.map((f, i) => [f, seconds[sh[i]]]); break; }
      }
      if (!pairs.length) pairs = firsts.map((f, i) => [f, seconds[(i + 1) % 4]]);
      c.knockout.push({ name: '8강', ties: pairs.map(([a, b], i) => makeTie(c, '8강', a, b, c.dates.qf, i)) });
      for (const t of [...firsts, ...seconds]) book(w, t, 'prize', euroPrize(c, 'qf'));
      continue;
    }
    const round = c.knockout.at(-1)!;
    if (round.ties.some((t) => t.legs.some((id) => !c.fixtures.find((f) => f.id === id)?.result))) continue;
    for (const t of round.ties) {
      if (t.winner) continue;
      const [a, b] = aggregate(c, t);
      t.agg = [a, b];
      if (a !== b) t.winner = a > b ? t.a : t.b;
      else {
        const last = c.fixtures.find((f) => f.id === t.legs.at(-1))!;
        t.winner = last.result!.pens === 'away' ? last.away : last.home;
        t.pens = true;
      }
    }
    const winners = round.ties.map((t) => t.winner!);
    if (round.name === '결승') {
      const t = round.ties[0];
      c.winner = t.winner!;
      c.runnerUp = t.winner === t.a ? t.b : t.a;
      book(w, c.winner, 'prize', euroPrize(c, 'champion'));
      (w.cupHistory ??= []).push({ season: c.season, cup: c.id, winner: c.winner, runnerUp: c.runnerUp });
      winnerRewards(w, c);
      note(c.winner, '결승', 'champion', euroPrize(c, 'champion'));
      note(c.runnerUp, '결승', 'out');
      continue;
    }
    for (const t of round.ties) note(t.winner === t.a ? t.b : t.a, round.name, 'out');
    if (round.name === '플레이오프') {
      // 8강: 1위 vs 8-9 승자 · 2위 vs 7-10 승자 · 3위 vs 6-11 승자 · 4위 vs 5-12 승자 (2차전은 순위 높은 팀 홈)
      const top = sortTable(c.groups[0].table).map((r) => r.club).slice(0, LEAGUE_DIRECT);
      c.knockout.push({ name: '8강', ties: top.map((x, i) => makeTie(c, '8강', x, winners[LEAGUE_DIRECT - 1 - i], ahead(c.dates.qf), i)) });
      for (const x of winners) { book(w, x, 'prize', euroPrize(c, 'qf')); note(x, '플레이오프', 'through', euroPrize(c, 'qf')); }
      continue;
    }
    if (round.name === '8강') {
      const sh = shuffle(winners, rng);
      const dates = c.dates.sf.map((d) => (d <= w.date ? addDays(w.date, 3) : d));
      c.knockout.push({ name: '준결승', ties: [makeTie(c, '준결승', sh[0], sh[1], dates, 0), makeTie(c, '준결승', sh[2], sh[3], dates, 1)] });
      for (const x of winners) { book(w, x, 'prize', euroPrize(c, 'sf')); note(x, '8강', 'through', euroPrize(c, 'sf')); }
    } else {
      const sh = shuffle(winners, rng);
      const date = c.dates.final <= w.date ? addDays(w.date, 4) : c.dates.final;
      c.knockout.push({ name: '결승', ties: [makeTie(c, '결승', sh[0], sh[1], [date], 0)] });
      for (const x of winners) { book(w, x, 'prize', euroPrize(c, 'final')); note(x, '준결승', 'through', euroPrize(c, 'final')); }
    }
  }
  return ev;
}

function winnerRewards(w: World, c: EuroComp) {
  const club = c.winner!;
  const final = c.fixtures.find((f) => f.id === c.knockout.at(-1)!.ties[0].legs[0])!;
  const s = final.result!;
  const [g, o] = final.home === club ? [s.homeGoals, s.awayGoals] : [s.awayGoals, s.homeGoals];
  const award: Award = { kind: 'euro', season: c.season, league: c.id, club, value: `결승 ${g}-${o}${s.pens ? ' (승부차기)' : ''}`, rewards: [] };
  const before = fansOf(w, club);
  addFans(w, club, c.id === 'ucl' ? 1.08 : 1.04);
  award.rewards.push(`팬 +${Math.round((fansOf(w, club) - before) / 1000).toLocaleString()}천 명`, `우승 상금 ${money(euroPrize(c, 'champion'))}`);
  for (const id of w.clubs[club].squad) {
    const p = w.players[id];
    if ((p.cupStats?.apps ?? 0) < 1) continue;
    p.morale = Math.min(100, p.morale + 12);
    p.loyalty = Math.min(100, p.loyalty + 5);
    (p.honours ??= []).push({ season: c.season, kind: 'euro', league: c.id });
  }
  award.rewards.push('우승 멤버 사기 · 충성도 상승');
  if (club === w.userClubId) (w.cupAwards ??= []).push(award);
}

/** 이 구단이 유럽 대회에서 어디까지 갔는지 */
export function euroProgress(c: EuroComp, club: string): string | null {
  if (!c.entrants.includes(club)) return null;
  const first = c.format === 'league' ? '리그 페이즈' : '조별리그';
  if (c.winner === club) return '우승';
  if (c.runnerUp === club) return '준우승';
  for (const r of c.knockout) {
    const t = r.ties.find((x) => x.a === club || x.b === club);
    if (!t && r.name === '플레이오프' && c.knockout.length > 1) continue;   // 8강 직행 (플레이오프를 건너뜀)
    if (!t) return r.name === '플레이오프' && sortTable(c.groups[0].table).findIndex((x) => x.club === club) < LEAGUE_DIRECT ? '8강 직행' : `${first} 탈락`;
    if (t.winner && t.winner !== club) return `${r.name} 탈락`;
    if (!t.winner) return `${r.name} 진출`;
  }
  return first;
}
