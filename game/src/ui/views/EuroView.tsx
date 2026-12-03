// 유럽 대회 화면: 조별리그 (또는 2024-25~ 리그 페이즈) 순위 · 녹아웃 (순위 화면에서 유럽 대회 탭을 고르면 나온다)
import { useState } from 'react';
import type { EuroComp, EuroTie } from '../../engine/europe';
import { euroPrize, euroProgress, LEAGUE_DIRECT, LEAGUE_PLAYOFF } from '../../engine/europe';
import { useCompact } from '../components/fold';
import { sortTable } from '../../engine/standings';
import { clubKo, compKo } from '../../data/db';
import { Crest } from '../components/Crest';
import { koDate, money } from '../format';
import { useWorld } from '../hooks';

export function EuroView({ id }: { id: string }) {
  const w = useWorld();
  const c = w.europe?.[id];
  if (!c) return <div className="panel grid flex-1 place-items-center text-[13px] text-lo">이번 시즌에는 이 대회가 없습니다 (출전 구단이 모자람)</div>;
  const me = euroProgress(c, w.userClubId);
  const past = (w.cupHistory ?? []).filter((h) => h.cup === id && h.season !== c.season).slice(-5).reverse();
  const league = c.format === 'league';
  const names = league ? ['플레이오프', '8강', '준결승', '결승'] : ['8강', '준결승', '결승'];
  const dateOf = (name: string) => (name === '플레이오프' ? c.dates.po ?? [] : name === '8강' ? c.dates.qf : name === '준결승' ? c.dates.sf : [c.dates.final]);
  const ko = names.map((name, i) => ({ name, round: c.knockout[i], date: dateOf(name) }));
  const waitText = (name: string) => (name === '플레이오프' ? `리그 페이즈가 끝나면 ${LEAGUE_DIRECT + 1}-${LEAGUE_PLAYOFF} · ${LEAGUE_DIRECT + 2}-${LEAGUE_PLAYOFF - 1} … 대진`
    : name === '8강' ? (league ? `1~${LEAGUE_DIRECT}위 vs 플레이오프 승자` : '조별리그가 끝나면 추첨 (조 1위 vs 다른 조 2위)') : '앞 라운드가 끝나면 추첨');

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto">
      <div className="panel flex flex-wrap items-center gap-x-8 gap-y-2 px-6 py-4 text-[13px]">
        <div className="text-[16px] font-semibold">{compKo(id)} <span className="ml-1 text-[13px] font-normal text-lo">{c.season.replace('-', '/')} · {league ? `${c.entrants.length}개 구단 · 리그 페이즈 8경기 → 1~${LEAGUE_DIRECT}위 8강 직행 · ${LEAGUE_DIRECT + 1}~${LEAGUE_PLAYOFF}위 플레이오프 → 8강 · 준결승 (2경기 합산) → 결승` : '16개 구단 · 조별리그 → 8강 · 준결승 (2경기 합산) → 결승'}</span></div>
        {me && <div>내 구단: <span className={me === '우승' ? 'font-semibold text-[#f2c94c]' : me === '준우승' ? 'text-hi' : me.includes('탈락') ? 'text-red' : 'text-neon'}>{me}</span></div>}
        {c.winner && <div>우승 <span className="font-semibold text-[#f2c94c]">{clubKo(c.winner)}</span> · 준우승 {clubKo(c.runnerUp!)}</div>}
        <div className="text-lo">참가 {money(euroPrize(c, 'entry'))} · 승 {money(euroPrize(c, 'win'))} · 우승 {money(euroPrize(c, 'champion'))}</div>
        {past.length > 0 && <div className="ml-auto text-lo">지난 우승: {past.map((h) => `${h.season.slice(2, 4)}/${h.season.slice(5)} ${clubKo(h.winner)}`).join(' · ')}</div>}
      </div>

      {league ? <LeagueTable c={c} /> : <div className="grid shrink-0 grid-cols-1 gap-4 lg:grid-cols-2">
        {c.groups.map((g) => (
          <section key={g.name} className="panel px-4 py-3">
            <div className="mb-2 flex items-baseline justify-between">
              <span className="text-[14px] font-semibold">{g.name}조</span>
              <span className="text-[11px] text-lo">{koDate(c.dates.group[0])} ~ {koDate(c.dates.group[5])}</span>
            </div>
            <table className="w-full table-fixed text-[13px]">
              <thead><tr className="text-[11px] text-lo"><th className="w-7 text-left font-normal">#</th><th className="text-left font-normal">구단</th>{['경기', '승', '무', '패', '득실', '승점'].map((h) => <th key={h} className={`${h === "득실" || h === "승점" ? "w-9" : "w-7"} text-right font-normal`}>{h}</th>)}</tr></thead>
              <tbody>
                {sortTable(g.table).map((r, i) => (
                  <tr key={r.club} className={`${r.club === w.userClubId ? 'text-neon' : ''} ${i < 2 ? '' : 'text-mid'}`}>
                    <td className="py-1 whitespace-nowrap"><span className={`mr-1.5 inline-block h-3 w-0.5 rounded align-middle ${i < 2 ? 'bg-neon' : 'bg-transparent'}`} /><span className="tnum text-lo">{i + 1}</span></td>
                    <td className="py-1"><div className="flex min-w-0 items-center gap-2"><Crest clubId={r.club} size={14} /><span className="truncate">{clubKo(r.club)}</span></div></td>
                    {[r.p, r.w, r.d, r.l, r.gf - r.ga, r.pts].map((v, k) => <td key={k} className={`tnum text-right ${k === 5 ? 'font-semibold' : ''}`}>{k === 4 && v > 0 ? `+${v}` : v}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>}

      <div className={`grid shrink-0 grid-cols-1 gap-4 ${league ? 'md:grid-cols-2 xl:grid-cols-4' : 'lg:grid-cols-3'}`}>
        {ko.map(({ name, round, date }) => (
          <section key={name} className="panel flex flex-col">
            <div className="border-b border-line px-4 py-3">
              <div className="text-[14px] font-semibold">{name}</div>
              <div className="text-[11px] text-lo">{date.map(koDate).join(' · ')}{date.length === 2 ? ' · 2경기 합산' : ' · 단판'}</div>
            </div>
            <div className="space-y-2 p-3">
              {round ? round.ties.map((t, i) => <TieCard key={i} c={c} t={t} />)
                : <div className="py-6 text-center text-[12px] text-lo">{waitText(name)}</div>}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

/** 리그 페이즈 한 순위표 (24팀): 1~4위 8강 직행 (초록) · 5~12위 플레이오프 (주황) · 나머지 탈락. 휴대폰은 12위 + 내 구단만 먼저 */
function LeagueTable({ c }: { c: EuroComp }) {
  const w = useWorld();
  const compact = useCompact();
  const [all, setAll] = useState(false);
  const rows = sortTable(c.groups[0].table);
  const short = compact && !all;
  const shown = rows.filter((r, i) => !short || i < LEAGUE_PLAYOFF || r.club === w.userClubId);
  const zone = (i: number) => (i < LEAGUE_DIRECT ? 'bg-neon' : i < LEAGUE_PLAYOFF ? 'bg-amber' : 'bg-transparent');
  return (
    <section className="panel shrink-0 px-4 py-3" data-testid="euro-league">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-[14px] font-semibold">리그 페이즈</span>
        <span className="text-[11px] text-lo">{koDate(c.dates.group[0])} ~ {koDate(c.dates.group.at(-1)!)} · <span className="text-neon">■</span> 8강 직행 · <span className="text-amber">■</span> 플레이오프</span>
      </div>
      <table className="w-full table-fixed text-[13px]">
        <thead><tr className="text-[11px] text-lo"><th className="w-8 text-left font-normal">#</th><th className="text-left font-normal">구단</th>{['경기', '승', '무', '패', '득실', '승점'].map((h) => <th key={h} className={`${h === '득실' || h === '승점' ? 'w-9' : 'w-7'} text-right font-normal`}>{h}</th>)}</tr></thead>
        <tbody>
          {shown.map((r) => {
            const i = rows.indexOf(r);
            return (
              <tr key={r.club} className={`${r.club === w.userClubId ? 'text-neon' : ''} ${i < LEAGUE_PLAYOFF ? '' : 'text-mid'} ${i === LEAGUE_DIRECT || i === LEAGUE_PLAYOFF ? 'shadow-[inset_0_1px_0_var(--color-line-strong)]' : ''}`}>
                <td className="py-1 whitespace-nowrap"><span className={`mr-1.5 inline-block h-3 w-0.5 rounded align-middle ${zone(i)}`} /><span className="tnum text-lo">{i + 1}</span></td>
                <td className="py-1"><div className="flex min-w-0 items-center gap-2"><Crest clubId={r.club} size={14} /><span className="truncate">{clubKo(r.club)}</span></div></td>
                {[r.p, r.w, r.d, r.l, r.gf - r.ga, r.pts].map((v, k) => <td key={k} className={`tnum text-right ${k === 5 ? 'font-semibold' : ''}`}>{k === 4 && v > 0 ? `+${v}` : v}</td>)}
              </tr>
            );
          })}
        </tbody>
      </table>
      {compact && <button onClick={() => setAll((v) => !v)} className="tap mt-2 h-9 w-full rounded-lg text-[12px] text-mid ring-1 ring-line hover:text-hi">{all ? '접기' : `전체 ${rows.length}팀 보기`}</button>}
    </section>
  );
}

function TieCard({ c, t }: { c: EuroComp; t: EuroTie }) {
  const w = useWorld();
  const legs = t.legs.map((id) => c.fixtures.find((f) => f.id === id)!);
  const goals = (club: string) => legs.map((f) => (f.result ? (f.home === club ? f.result.homeGoals : f.result.awayGoals) : null));
  const mine = t.a === w.userClubId || t.b === w.userClubId;
  const last = legs.at(-1)!;
  return (
    <div className={`rounded-lg px-3 py-2 ${mine ? 'bg-neon-ghost ring-1 ring-neon/30' : 'bg-ink-900'}`}>
      {[t.a, t.b].map((id) => (
        <div key={id} className={`flex items-center gap-2 py-0.5 text-[13px] ${t.winner === id ? 'font-semibold text-hi' : t.winner ? 'text-lo' : 'text-mid'}`}>
          <Crest clubId={id} size={14} />
          <span className="min-w-0 flex-1 truncate">{clubKo(id)}</span>
          {goals(id).map((g, k) => <span key={k} className="tnum w-5 text-right text-lo">{g ?? ''}</span>)}
          {legs.length === 2 && <span className="tnum w-6 text-right font-semibold">{t.agg ? (id === t.a ? t.agg[0] : t.agg[1]) : ''}</span>}
        </div>
      ))}
      {last.result?.pens && <div className="mt-0.5 text-[11px] text-lo">승부차기 {clubKo(last.result.pens === 'home' ? last.home : last.away)} 승</div>}
    </div>
  );
}
