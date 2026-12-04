// 이적시장 팁 (내 구단): 이적시장이 열려 있을 때 한 번씩 옆에 띄우는 도움말. 강제는 없음
//  - 차출 예상: 이번 시즌 겨울 대륙 대회에 내 선수가 뽑힐 것 같고, 빠지면 한 자리가 모자랄 때 (대륙 대회는 1월, 여름 · 겨울 이적시장 때 미리 알림)
//    세계 대회는 게임에서 시즌이 끝난 뒤 (여름) 열려 구단 경기와 겹치지 않음 → 팁 없음
//  - 주급 정리: 주급 총액이 주급 예산을 넘을 때 · 출전이 적은데 주급이 큰 선수
//  - 얇은 자리: 평소 인원이 기준보다 2명 이상 적은 자리 · 골키퍼 1명
//  - 계약 만료: 이번 시즌 끝나면 계약이 끝나는 주전급 선수
//  - 떠날 위험: 다른 구단과 사전 계약 (시즌 끝에 떠남) · 이적 요청 (사가) · 출전 불만 · 바이아웃이 낮아 이번 이적시장에 바로 데려갈 수 있는 선수
//    (바이아웃 확률은 clauses.ts buyoutDailyChance 와 같은 값으로 남은 날 동안 계산)
//  - 은퇴 가능성: 시즌이 끝날 때 은퇴할 수 있는 주력 선수 (season.ts retireChance 와 같은 나이 기준 · 실제 데이터 시즌은 실제 은퇴를 따르므로 '추정')
//  보여 준 팁은 manager.tipsSeen 에 열쇠를 남겨, 같은 이적시장 · 같은 상태로는 다시 안 띄움
import type { PlayerState, World } from './types';
import { windowEnd, windowOpen } from './transfer';
import { buyoutDailyChance, buyoutOf } from './clauses';
import { baseAvg, retireChance } from './season';
import { ageOn } from './condition';
import { UNHAPPY } from './loyalty';
import { SAGA_STAGE_KO } from './saga';
import { wageBillOf } from './finance';
import { overall } from './ratings';
import { ALL_NATIONS, confedOf, nationStrength, selectSquad } from './national';
import { continentalCups } from './callups';
import { SPEC, SPEC_KO, specCounts, specShort, type SpecGroup } from './squadSpec';
import { expiring } from './contract';

export interface Tip {
  key: string;
  tone: 'warn' | 'info';
  title: string;
  body: string;
  /** 이름을 보여 줄 선수 (화면에서 한글 이름으로) */
  players?: string[];
  /** 선수별 짧은 설명 (이름 옆에) */
  notes?: Record<string, string>;
  /** 보러 갈 화면 */
  go?: 'transfers' | 'squad' | 'finance';
}

const md = (d: string) => `${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일`;
const eur = (v: number) => `€${Math.round(v).toLocaleString('en-US')}`;
const pct = (v: number) => `${Math.round(v * 100)}%`;
const days = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 864e5));

/** 이 선수가 시즌 끝에 은퇴할 확률 (나이 기준 추정, 다음 시즌 시작일 나이) */
export function retireRisk(w: World, p: PlayerState): number {
  const next = `${+w.season.slice(0, 4) + 1}-07-01`;
  return retireChance(ageOn(p.birth, next), baseAvg(p));
}

/** 대륙 대회 참가국 예상 (전력 순, 운 빼고) · 날짜마다 한 번만 계산 */
let cache: { k: string; v: Map<string, string[]> } | null = null;
function expectedCallups(w: World): Map<string, string[]> {
  const k = `${w.season}:${w.date}:${Object.keys(w.players).length}`;
  if (cache?.k === k) return cache.v;
  const out = new Map<string, string[]>();   // 대회 시작일 → 내 선수 id
  const mine = new Set(w.clubs[w.userClubId]?.squad ?? []);
  for (const cup of continentalCups(w.season)) {
    if (cup.start <= w.date) continue;
    const nations = ALL_NATIONS.filter((n) => confedOf(n) === cup.confed)
      .map((n) => ({ n, s: nationStrength(w, n) })).sort((a, b) => b.s - a.s).slice(0, cup.teams).map((x) => x.n);
    const ids: string[] = [];
    for (const n of nations) for (const p of selectSquad(w, n, 23)) if (mine.has(p.id)) ids.push(p.id);
    if (ids.length) out.set(cup.start, ids);
  }
  cache = { k, v: out };
  return out;
}

/** 지금 보여 줄 수 있는 팁 전부 (중요한 순) */
export function clubTips(w: World): Tip[] {
  if (w.intl || !w.userClubId) return [];
  const win = windowOpen(w.season, w.date);
  if (!win) return [];
  const club = w.clubs[w.userClubId];
  const squad = club.squad.map((id) => w.players[id]).filter(Boolean) as PlayerState[];
  const tag = `${w.season}:${win}`;
  const tips: Tip[] = [];

  // 1) 차출 예상
  const exp = expectedCallups(w);
  for (const cup of continentalCups(w.season)) {
    const ids = exp.get(cup.start);
    if (!ids?.length) continue;
    // 차출 때문에 줄어드는 자리만 (원래 얇은 자리는 아래 「얇은 자리」 팁이 따로 알림)
    const before = specCounts(squad.filter((p) => !p.away));
    const short = specShort(squad.filter((p) => !ids.includes(p.id) && !p.away)).filter((x) => x.have < before[x.g]);
    if (!short.length) continue;
    const s = short.map((x) => `${SPEC_KO[x.g]} ${x.have}/${x.need}`).join(' · ');
    tips.push({
      key: `callup:${tag}:${cup.start}:${short.map((x) => x.g + x.have).join(',')}`,
      tone: 'warn',
      title: `${md(cup.start)} ${cup.name}: 차출 예상 ${ids.length}명`,
      body: `이 선수들이 대표팀에 가면 ${s} 명으로 줄어듭니다 (보조 포지션 포함). 이번 이적시장에 보충하거나, 그때 이사회가 단기 임대 · 유스 임시 콜업을 제안합니다.`,
      players: ids,
      go: 'transfers',
    });
  }

  // 떠날 위험 (주력 = 능력 상위 16명 · 사전 계약 · 이적 요청은 누구든)
  const rank = new Map([...squad].sort((a, b) => overall(b) - overall(a)).map((p, i) => [p.id, i]));
  const end = windowEnd(w.season, w.date) ?? w.date;
  const left = days(w.date, end) + 1;
  const risk: { p: PlayerState; why: string; level: number }[] = [];
  for (const p of squad) {
    if (p.loan && p.loan.from !== club.id) continue;   // 빌려 온 선수는 뺌
    const core = (rank.get(p.id) ?? 99) < 16;
    if (p.precontract && p.precontract.club !== club.id) { risk.push({ p, why: `{c:${p.precontract.club}} 와 사전 계약 · 시즌 끝에 떠남`, level: 4 }); continue; }
    if (p.saga?.kind === 'move') { risk.push({ p, why: `이적 요청 (${SAGA_STAGE_KO[p.saga.stage]})${p.saga.target ? ` · {c:${p.saga.target}} 원함` : ''}`, level: 3 + p.saga.stage / 10 }); continue; }
    if (!core) continue;
    const daily = buyoutDailyChance(w, p);
    const raid = 1 - Math.pow(1 - daily, left);
    if (raid >= 0.05) { risk.push({ p, why: `바이아웃 ${eur(buyoutOf(w, p))} · 이번 이적시장에 다른 구단이 낼 확률 최대 ${pct(raid)}`, level: 2 + raid }); continue; }
    if (p.loyalty < UNHAPPY) risk.push({ p, why: `출전 불만 (충성도 ${Math.round(p.loyalty)})`, level: 1 });
  }
  if (risk.length) {
    risk.sort((a, b) => b.level - a.level);
    tips.push({
      key: `leave:${tag}:${risk.map((x) => x.p.id + ':' + Math.floor(x.level)).join(',')}`,
      tone: 'warn',
      title: `떠날 위험이 있는 선수 ${risk.length}명`,
      body: '바이아웃은 거절할 수 없고, 사전 계약 선수는 시즌이 끝나면 떠납니다. 재계약 (바이아웃 올리기) · 대화 · 출전 시간으로 붙잡거나, 대신할 선수를 미리 알아 두세요.',
      players: risk.map((x) => x.p.id),
      notes: Object.fromEntries(risk.map((x) => [x.p.id, x.why])),
      go: 'squad',
    });
  }

  // 2) 주급 정리
  const bill = wageBillOf(w, club.id), budget = club.finance.wageBudget;
  if (budget > 0 && bill > budget) {
    const apps = (p: PlayerState) => p.stats.apps + p.stats.subApps;
    const sorted = [...squad].filter((p) => !p.loan || p.loan.from !== club.id).sort((a, b) => apps(a) - apps(b));
    const few = sorted.slice(0, Math.ceil(sorted.length / 2)).sort((a, b) => b.wage - a.wage).slice(0, 3);
    tips.push({
      key: `wage:${tag}`,
      tone: 'warn',
      title: `주급 총액이 예산을 ${eur(bill - budget)}/주 넘습니다`,
      body: `주급 ${eur(bill)} / 예산 ${eur(budget)}. 출전이 적은데 주급이 큰 선수를 팔거나 임대 보내면 줄일 수 있습니다:`,
      players: few.map((p) => p.id),
      go: 'transfers',
    });
  }

  // 은퇴 가능성 (주력 = 능력 상위 18명, 15% 이상)
  const old = [...squad].filter((p) => !p.loan && (rank.get(p.id) ?? 99) < 18)
    .map((p) => ({ p, c: retireRisk(w, p) })).filter((x) => x.c >= 0.15).sort((a, b) => b.c - a.c);
  if (old.length) {
    const nextStart = `${+w.season.slice(0, 4) + 1}-07-01`;
    const likely = old.filter((x) => x.c >= 0.45).map((x) => x.p.id);
    const before = specCounts(squad);
    const short = likely.length ? specShort(squad.filter((p) => !likely.includes(p.id))).filter((x) => x.have < before[x.g]) : [];
    tips.push({
      key: `retire:${tag}:${old.map((x) => x.p.id).join(',')}`,
      tone: short.length ? 'warn' : 'info',
      title: `시즌이 끝나면 은퇴할 수도 있는 선수 ${old.length}명`,
      body: (short.length ? `은퇴 가능성이 높은 선수가 떠나면 ${short.map((x) => `${SPEC_KO[x.g]} ${x.have}/${x.need}`).join(' · ')} 명이 됩니다. 그 자리 보충을 미리 생각해 두세요. ` : '주력 중 나이가 많은 선수입니다. 대신할 선수를 미리 생각해 두세요. ')
        + '(나이로 본 추정, 33세부터)',
      players: old.map((x) => x.p.id),
      notes: Object.fromEntries(old.map((x) => [x.p.id, `${ageOn(x.p.birth, nextStart)}세 · 은퇴 가능성 ${x.c >= 0.45 ? '높음' : '있음'} (${pct(x.c)})`])),
      go: 'transfers',
    });
  }

  // 3) 얇은 자리 (평소 인원)
  for (const x of specShort(squad)) {
    if (!(x.g === 'GK' ? x.have < 2 : x.have <= SPEC[x.g as SpecGroup] - 2)) continue;
    tips.push({
      key: `thin:${tag}:${x.g}:${x.have}`,
      tone: 'info',
      title: `${SPEC_KO[x.g]} 자리가 얇습니다 (${x.have}명)`,
      body: x.g === 'GK' ? '골키퍼가 1명뿐이라 다치거나 퇴장당하면 대신 뛸 선수가 없습니다. 값싼 백업 골키퍼를 고려해 보세요.'
        : `${SPEC_KO[x.g]} 자리를 뛸 수 있는 선수가 ${x.have}명입니다 (보조 포지션 포함 · 권장 ${x.need}명). 부상 · 징계가 겹치면 다른 포지션 선수가 메워야 합니다.`,
      go: 'transfers',
    });
  }

  // 4) 계약 만료 (주전급: 우리 선수단 능력 상위 11명)
  const top = [...squad].filter((p) => !p.loan).sort((a, b) => overall(b) - overall(a)).slice(0, 11);
  const ending = top.filter((p) => expiring(w, p) && !p.precontract);
  if (ending.length) {
    tips.push({
      key: `contract:${tag}:${ending.map((p) => p.id).join(',')}`,
      tone: 'info',
      title: `주전 ${ending.length}명 계약이 이번 시즌에 끝납니다`,
      body: win === 'winter' ? '1월부터는 다른 구단이 사전 계약을 할 수 있습니다. 붙잡으려면 재계약을, 아니면 지금 파는 것도 방법입니다:' : '재계약하지 않으면 시즌이 끝나고 자유계약으로 떠납니다:',
      players: ending.map((p) => p.id),
      go: 'squad',
    });
  }
  return tips;
}

/** 아직 안 본 팁 중 첫 번째 */
export function nextTip(w: World): Tip | null {
  const seen = new Set(w.manager?.tipsSeen ?? []);
  return clubTips(w).find((t) => !seen.has(t.key)) ?? null;
}

/** 팁을 봤다고 표시 (최근 60개만 남김) */
export function markTipSeen(w: World, key: string) {
  if (!w.manager) return;
  const s = (w.manager.tipsSeen ?? []).filter((k) => k !== key);
  s.push(key);
  w.manager.tipsSeen = s.slice(-60);
}
