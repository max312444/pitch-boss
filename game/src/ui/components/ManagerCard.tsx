// 감독 카드 (구단 메뉴): 계약 · 이사회 신뢰도 · 감독 명성 · 받은 제안 (수락 · 거절) · 다른 구단 제안 받기 · 감독 경력
// + 새 구단 고르기 창 (경질 · 계약 만료 때, 고를 때까지 진행 멈춤)
import { useState } from 'react';
import { BOND_OK, bondLabel, confidenceLabel, ensureManager, FOLLOW_MAX, followCheck, managerBond, offerLevel, sackRisk } from '../../engine/manager';
import { clubKo as clubName, playerKo } from '../../data/db';
import { PosTag } from './bits';
import { approvalChance, askCooldown, budgetFactor, relationLabel, relationOf, type BoardAsk } from '../../engine/board';
import { clubRevenue } from '../../engine/finance';
import { fanMoodLabel, fanMoodOf } from '../../engine/boardEvents';
import { overall } from '../../engine/ratings';
import { levelOf } from '../../engine/pyramid';
import { clubKo, compKo } from '../../data/db';
import { useGame } from '../../store/game';
import { useApp } from '../../store/app';
import { koDate, money } from '../format';
import { useWorld } from '../hooks';
import { Card } from './bits';
import { Crest } from './Crest';

const season = (d: string) => `${d.slice(2, 4)}.${d.slice(5, 7)}`;

export function ManagerCard() {
  const w = useWorld();
  const m = w.manager ?? ensureManager(w);
  const { managerSetOpen } = useGame();
  const left = (Date.parse(m.contract) - Date.parse(w.date)) / (365.25 * 864e5);
  const tone = m.confidence >= 60 ? 'bg-neon' : m.confidence >= 40 ? 'bg-amber' : 'bg-red';
  return (
    <Card title="감독" action={
      <label className="flex cursor-pointer items-center gap-2 text-[11px] text-lo" title="켜 두면 다른 구단 제안이 더 자주 옵니다">
        다른 구단 제안 받기
        <input type="checkbox" checked={!!m.open} onChange={(e) => managerSetOpen(e.target.checked)} className="accent-[#39ff14]" />
      </label>}>
      <div className="space-y-4 px-5 py-4 text-[13px]">
        <div className="grid grid-cols-2 gap-4">
          <div><div className="text-[12px] text-lo">계약</div><div className="tnum mt-1 font-semibold">{koDate(m.contract).replace(/\s*\(.\)$/, '')}까지</div><div className={`text-[11px] ${left < 1 ? 'text-amber' : 'text-lo'}`}>남은 기간 {Math.max(0, left).toFixed(1)}년</div></div>
          <div><div className="text-[12px] text-lo">감독 명성</div><div className="tnum mt-1 font-semibold">{m.reputation}</div><OfferLevel /></div>
        </div>
        <div>
          <div className="mb-1 flex justify-between text-[12px]"><span className="text-lo">이사회 신뢰도</span><span className="font-semibold">{confidenceLabel(m.confidence)} <span className="tnum text-lo">{Math.round(m.confidence)}</span></span></div>
          <div className="h-1.5 overflow-hidden rounded-full bg-ink-700"><div className={`h-full rounded-full ${tone}`} style={{ width: `${m.confidence}%` }} /></div>
          <div className="mt-1 text-[11px] text-lo">순위가 목표보다 높으면 오르고 낮으면 떨어집니다</div>
          <SackRisk />
        </div>
        {m.pendingMove && (
          <div className="rounded-lg bg-sky/10 px-3 py-2.5 ring-1 ring-sky/30" data-testid="pending-move">
            <div className="flex items-center gap-2 font-semibold"><Crest clubId={m.pendingMove.club} size={18} />시즌이 끝나면 {clubKo(m.pendingMove.club)} 감독으로 갑니다</div>
            <div className="mt-1 text-[11px] text-mid">{m.pendingMove.players.length ? `함께 가는 선수: ${m.pendingMove.players.map((id) => playerKo(id, w.players[id]?.name ?? id)).join(', ')} — 여름 이적시장에 새 구단이 시장가로 영입` : '함께 가는 선수 없음'} · 남은 시즌은 지금 구단을 맡습니다</div>
          </div>
        )}
        <FanMood />
        <BoardRelation />
        <ManagerOffers />
        <div>
          <div className="mb-1.5 text-[12px] text-lo">감독 경력</div>
          {[...m.history].reverse().map((h) => (
            <div key={h.club + h.from} className="flex items-center gap-2 py-1">
              <Crest clubId={h.club} size={14} />
              <span className="min-w-0 flex-1 truncate">{clubKo(h.club)}</span>
              {h.titles?.length ? <span className="text-[11px] text-[#f2c94c]">우승 {h.titles.length}</span> : null}
              <span className="tnum text-[11px] text-lo">{season(h.from)} – {h.to ? season(h.to) : '현재'}{h.why === 'sacked' ? ' · 경질' : ''}</span>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}

/** 감독 명성으로 제안이 올 만한 구단 수준: 명성 범위 · 주로 어느 리그 · 예시 구단 */
function OfferLevel() {
  const w = useWorld();
  const o = offerLevel(w);
  if (!o.n) return <div className="text-[11px] text-lo">명성 {o.lo}~{o.hi} 구단에서 제안 · 지금 해당 구단 없음</div>;
  return (
    <div className="text-[11px] leading-[1.5] text-lo" data-testid="offer-level">
      <div>제안 오는 구단 · 명성 {o.lo}~{o.hi}</div>
      <div className="text-mid">{[1, 2].map((lv) => [lv, o.leagues.filter((l) => levelOf(l.league) === lv).reduce((a, l) => a + l.n, 0)] as const).filter(([, n]) => n).map(([lv, n]) => `${lv}부 ${n}곳`).join(' · ')}</div>
      <div className="truncate">예: {o.examples.map((id) => clubKo(id)).join(' · ')}</div>
    </div>
  );
}

/** 다른 구단 · 이사회 제안 (홈 · 구단 탭 감독 카드 둘 다): 수락 · 거절 · 데려갈 선수 고르기 */
export function ManagerOffers({ home = false }: { home?: boolean }) {
  const w = useWorld();
  const m = w.manager ?? ensureManager(w);
  const { managerAccept, managerDecline } = useGame();
  const [pick, setPick] = useState<number | null>(null);   // 수락 창을 연 제안
  if (!m.offers.length) return null;
  return (
    <>
        {m.offers.length > 0 && (
          <div className="space-y-2">
            {!home && <div className="text-[12px] text-lo">받은 제안</div>}
            {m.offers.map((o, i) => (
              <div key={o.club + o.date} className="flex items-center gap-3 rounded-lg bg-ink-900 px-3 py-2.5">
                <Crest clubId={o.club} size={20} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{o.kind === 'renew' ? `재계약 ${o.years}년` : clubKo(o.club)}</div>
                  <div className="truncate text-[11px] text-lo">{o.kind === 'renew' ? '이사회 제안' : `${compKo(w.clubs[o.club]?.league ?? '')} · 명성 ${w.clubs[o.club]?.reputation ?? '–'}`} · {koDate(o.until).replace(/\s*\(.\)$/, '')}까지</div>
                </div>
                <button onClick={() => managerDecline(i)} className="h-8 rounded-md px-3 text-[12px] text-lo ring-1 ring-line hover:text-hi">거절</button>
                <button onClick={() => (o.kind === 'renew' ? managerAccept(i) : setPick(i))} className="h-8 rounded-md bg-neon px-3 text-[12px] font-semibold text-ink-950">수락</button>
              </div>
            ))}
            {m.offers.some((o) => o.kind === 'offer') && <div className="text-[11px] text-lo">다른 구단 제안을 수락할 때 지금 선수를 최대 {FOLLOW_MAX}명까지 데려가는 조건을 걸 수 있습니다. 시즌 중에 수락하면 시즌이 끝나고 옮깁니다.</div>}
          </div>
        )}
        {pick != null && m.offers[pick] && <AcceptOffer idx={pick} onClose={() => setPick(null)} accept={managerAccept} />}
    </>
  );
}

function FanMood() {
  const w = useWorld();
  const v = fanMoodOf(w);
  const tone = v >= 60 ? 'bg-neon' : v >= 40 ? 'bg-amber' : 'bg-red';
  return (
    <div>
      <div className="mb-1 flex justify-between text-[12px]"><span className="text-lo">팬 여론</span><span className="font-semibold">{fanMoodLabel(v)} <span className="tnum text-lo">{Math.round(v)}</span></span></div>
      <div className="h-1.5 overflow-hidden rounded-full bg-ink-700"><div className={`h-full rounded-full ${tone}`} style={{ width: `${v}%` }} /></div>
      <div className="mt-1 text-[11px] text-lo">경기 결과 · 영입 · 판매로 바뀝니다 · 높으면 이사회가 쉽게 경질하지 못하고, 낮으면 이사회 관계가 나빠집니다</div>
    </div>
  );
}

/** 이사회 관계 · 예산 영향 · 요청 (추가 이적 · 주급 예산, 찬성 확률) */
function BoardRelation() {
  const w = useWorld();
  const boardAsk = useGame((s) => s.boardAsk);
  const [msg, setMsg] = useState<{ t: string; ok: boolean } | null>(null);
  const rel = relationOf(w);
  const f = budgetFactor(w);
  const c = w.clubs[w.userClubId];
  const rev = clubRevenue(w, c.id);
  const amt = (share: number, min: number) => Math.max(min, Math.round((rev * share) / 1e5) * 1e5);
  const small = amt(0.05, 5e5), big = Math.max(amt(0.12, 1e6), small * 2);
  const asks: { label: string; a: BoardAsk }[] = [
    { label: `이적 예산 +${money(small)}`, a: { kind: 'transfer', amount: small } },
    { label: `이적 예산 +${money(big)}`, a: { kind: 'transfer', amount: big } },
    { label: `주급 예산 +${money(Math.round((c.finance.wageBudget * 0.08) / 1e3) * 1e3)}/주`, a: { kind: 'wage', amount: Math.round((c.finance.wageBudget * 0.08) / 1e3) * 1e3 } },
  ];
  const tone = rel >= 60 ? 'bg-sky' : rel >= 40 ? 'bg-amber' : 'bg-red';
  return (
    <div>
      <div className="mb-1 flex justify-between text-[12px]"><span className="text-lo">이사회 관계</span><span className="font-semibold">{relationLabel(rel)} <span className="tnum text-lo">{Math.round(rel)}</span></span></div>
      <div className="h-1.5 overflow-hidden rounded-full bg-ink-700"><div className={`h-full rounded-full ${tone}`} style={{ width: `${rel}%` }} /></div>
      <div className="mt-1 text-[11px] text-lo">새 시즌 예산 {f >= 1 ? '+' : ''}{Math.round((f - 1) * 100)}% · 요청이 거절되면 나빠지고, 성적 · 우승으로 좋아집니다</div>
      <div className="mt-2.5 text-[12px] text-lo">이사회에 요청</div>
      <div className="mt-1.5 space-y-1.5">
        {asks.map(({ label, a }, i) => {
          const cd = askCooldown(w, a.kind);
          const p = Math.round(approvalChance(w, a) * 100);
          return (
            <div key={i} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate">{label}</span>
              <span className={`tnum text-[11px] ${p >= 60 ? 'text-neon' : p >= 35 ? 'text-amber' : 'text-red'}`}>찬성 {p}%</span>
              <button disabled={!!cd} title={cd ?? ''} onClick={() => { const r = boardAsk(a); setMsg({ t: r.text, ok: r.ok }); }}
                className="h-7 rounded-md px-2.5 text-[11px] font-semibold ring-1 ring-line hover:text-hi disabled:opacity-40">요청</button>
            </div>
          );
        })}
      </div>
      {msg && <div className={`mt-1.5 text-[11px] ${msg.ok ? 'text-neon' : 'text-red'}`}>{msg.t}</div>}
    </div>
  );
}

const REASON = { sacked: '이사회가 감독님을 경질했습니다', expired: '계약이 끝났습니다', declined: '재계약하지 않고 계약이 끝났습니다' } as const;

/** 새 구단 고르기 (경질 · 계약 만료) */
export function JobModal() {
  const w = useWorld();
  const job = w.manager?.pendingJob;
  const managerChoose = useGame((s) => s.managerChoose);
  if (!job) return null;
  const pick = (c: string) => { managerChoose(c); useApp.getState().setTab('club'); };
  const str = (c: string) => { const top = w.clubs[c].squad.map((id) => overall(w.players[id])).sort((a, b) => b - a).slice(0, 11); return Math.round(top.reduce((a, b) => a + b, 0) / Math.max(1, top.length)); };
  return (
    <div className="fixed inset-0 z-[70] grid animate-[fade_0.2s_ease-out] place-items-center bg-ink-950/90 p-2 sm:p-6 backdrop-blur-sm">
      <div className="panel w-full max-w-[560px] max-h-[calc(100dvh-3rem)] overflow-y-auto overscroll-contain">
        <div className="px-4 sm:px-7 pt-7 pb-4">
          <div className="text-[12px] text-lo">{clubKo(w.userClubId)}</div>
          <h2 className="mt-1 text-[20px] font-semibold">{REASON[job.reason]}</h2>
          <div className="mt-1 text-[13px] text-mid">감독님을 원하는 구단이 있습니다. 새로 맡을 구단을 고르세요.</div>
        </div>
        <div className="space-y-2 px-4 sm:px-7 pb-7">
          {job.clubs.map((c) => (
            <button key={c} onClick={() => pick(c)} className="flex w-full items-center gap-4 rounded-xl bg-ink-900 px-4 py-3 text-left transition-colors hover:bg-ink-800">
              <Crest clubId={c} size={32} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-semibold">{clubKo(c)}</div>
                <div className="truncate text-[12px] text-lo">{compKo(w.clubs[c].league)} · 명성 {w.clubs[c].reputation} · 주전 전력 {str(c)}</div>
              </div>
              <span className="text-[12px] font-semibold text-neon">맡기</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** 시즌 중 해임 위험: 단계 · 이유 (엔진 sackRisk 와 같은 규칙) */
function SackRisk() {
  const w = useWorld();
  if (w.manager?.pendingMove) return null;
  const r = sackRisk(w);
  const tone = r.level === 'danger' ? 'text-red' : r.level === 'watch' ? 'text-amber' : 'text-neon';
  const label = r.level === 'danger' ? '해임 위험 높음' : r.level === 'watch' ? '해임 주의' : '해임 걱정 없음';
  return (
    <div className="mt-2 text-[11px]" data-testid="sack-risk">
      <span className={`font-semibold ${tone}`}>{label}</span>
      {r.reasons.length > 0 && <span className="text-lo"> · {r.reasons.join(' · ')}</span>}
      <div className="mt-0.5 text-lo">시즌 중 해임: 신뢰도가 낮고 + 강등권 · 목표보다 5계단 아래 · 최근 6경기 승점 4 이하 중 하나 (부임 10경기는 유예)</div>
    </div>
  );
}

/** 다른 구단 제안 수락 창: 데려갈 선수 (최대 FOLLOW_MAX 명) 고르기 · 새 구단이 받아들이는지 미리 보기 */
function AcceptOffer({ idx, onClose, accept }: { idx: number; onClose: () => void; accept: (i: number, players?: string[]) => import('../../engine/types').GameEvent[] }) {
  const w = useWorld();
  const o = w.manager!.offers[idx];
  const [sel, setSel] = useState<string[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const squad = w.clubs[w.userClubId].squad.map((id) => w.players[id]).filter((p) => !p.loan)
    .map((p) => ({ p, bond: managerBond(w, p) })).sort((a, b) => b.bond - a.bond || overall(b.p) - overall(a.p));
  const check = followCheck(w, o.club, sel);
  const verdict = (id: string) => followCheck(w, o.club, [id]).items[0];
  const inSeason = w.competitions[w.clubs[w.userClubId].league]?.fixtures.some((f) => !f.result);
  const go = (players: string[]) => {
    const ev = accept(idx, players);
    const no = ev.find((e) => e.type === 'manager' && e.kind === 'condRefused');
    if (no && no.type === 'manager') { setMsg(`${clubName(o.club)}가 조건을 받아들이지 않았습니다: ${no.reason ?? ''}`); return; }
    onClose();
  };
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink-950/80 p-2 backdrop-blur-sm sm:p-6" onClick={onClose} data-testid="accept-offer">
      <div className="panel flex max-h-[calc(100dvh-1rem)] w-full max-w-[560px] flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center gap-3 border-b border-line px-5 py-4">
          <Crest clubId={o.club} size={28} />
          <div className="min-w-0 flex-1"><div className="truncate text-[16px] font-semibold">{clubName(o.club)} 감독 제안 수락</div>
            <div className="text-[12px] text-lo">{inSeason ? '시즌 중이라 이번 시즌이 끝나고 옮깁니다 (그때까지 지금 구단을 맡음)' : '바로 옮깁니다'}</div></div>
          <button onClick={onClose} className="h-9 rounded-lg px-3 text-[13px] text-mid ring-1 ring-line hover:text-hi">닫기</button>
        </header>
        <div className="border-b border-line px-5 py-3 text-[12px] text-mid">
          선임 조건으로 지금 선수를 최대 {FOLLOW_MAX}명 데려갈 수 있습니다. 감독과 사이가 {BOND_OK} 이상이어야 하고, 새 구단이 수준 · 이적 예산 · 주급 여유를 보고 받아들입니다. 여름 이적시장에 새 구단이 지금 구단에 시장가를 냅니다.
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
          {squad.map(({ p, bond }) => {
            const v = verdict(p.id);
            const on = sel.includes(p.id);
            const can = v.ok && (on || sel.length < FOLLOW_MAX);
            return (
              <li key={p.id}>
                <label className={`flex items-center gap-3 rounded-lg px-2 py-2 ${can ? 'cursor-pointer hover:bg-ink-850' : 'opacity-50'}`}>
                  <input type="checkbox" disabled={!can} checked={on} onChange={() => setSel(on ? sel.filter((x) => x !== p.id) : [...sel, p.id])} className="accent-[#39ff14]" />
                  <PosTag pos={p.pos} />
                  <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{playerKo(p.id, p.name)} <span className="tnum font-normal text-lo">{overall(p)}</span></span>
                    <span className="block truncate text-[11px] text-lo">{v.ok ? `시장가 ${money(v.fee)}` : v.why}</span></span>
                  <span className={`tnum shrink-0 text-right text-[11px] ${bond >= BOND_OK ? 'text-neon' : 'text-lo'}`}>감독과 사이<br />{bondLabel(bond)} {bond}</span>
                </label>
              </li>
            );
          })}
        </ul>
        <div className="space-y-2 border-t border-line px-5 py-3">
          {sel.length > 0 && <div className={`text-[12px] ${check.ok ? 'text-mid' : 'text-red'}`}>이적료 합계 {money(check.fee)} · 새 구단 이적 예산 {money(check.budget)}{check.why ? ` — ${check.why}` : ''}</div>}
          {msg && <div className="text-[12px] text-red">{msg}</div>}
          <div className="flex gap-2">
            <button onClick={() => go([])} className="h-10 flex-1 rounded-lg text-[13px] text-mid ring-1 ring-line hover:text-hi">조건 없이 수락</button>
            <button onClick={() => go(sel)} disabled={!sel.length || !check.ok} className="h-10 flex-1 rounded-lg bg-neon text-[13px] font-semibold text-ink-950 disabled:bg-ink-700 disabled:text-lo">{sel.length ? `${sel.length}명 데려가는 조건으로 수락` : '선수를 고르세요'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
