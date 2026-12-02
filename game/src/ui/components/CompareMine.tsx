// 이적 시장 우클릭: 이 선수와 우리 팀 같은 자리 선수를 능력치로 비교. 이 선수가 더 높은 칸은 초록, 낮은 칸은 주황
//  다른 구단 선수 능력치는 아는 만큼 (스카우트 범위의 가운데 값, 정확하지 않으면 ~ 표시)
import { useEffect } from 'react';
import type { AttrKey } from '../../data/types';
import type { PlayerState, World } from '../../engine/types';
import { UNITS } from '../../engine/analysis';
import { attr, overall, slotRating } from '../../engine/ratings';
import { ageOn } from '../../engine/condition';
import { estOverall, knowledge, REPORT_K } from '../../engine/scout';
import { playerKo } from '../../data/db';
import { seenAttr } from './SortTh';
import { ATTR_KO } from '../format';

const GK_KEYS: AttrKey[] = ['ref', 'han', 'one', 'aer', 'pos', 'pas', 'com'];
const FIELD_KEYS: AttrKey[] = ['sho', 'pas', 'dri', 'tac', 'pos', 'aer', 'pac', 'sta', 'str', 'vis', 'com'];
const MAX_MINE = 4;

export function CompareMine({ w, playerId, onClose }: { w: World; playerId: string; onClose: () => void }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  const p = w.players[playerId];
  if (!p) return null;
  const unit = UNITS.find((u) => u.members.includes(p.pos)) ?? UNITS[3];
  const mine: PlayerState[] = w.clubs[w.userClubId].squad.map((id) => w.players[id])
    .filter((q) => q && q.id !== p.id && unit.members.includes(q.pos))
    .sort((a, b) => slotRating(b, unit.slot) - slotRating(a, unit.slot)).slice(0, MAX_MINE);
  const exact = knowledge(w, p) >= REPORT_K;
  const keys = (p.pos === 'GK' ? GK_KEYS : FIELD_KEYS).filter((k) => p.base[k] != null);
  const tv = (k: AttrKey) => Math.round(seenAttr(w, p, k));
  const ovr = Math.round(estOverall(w, p));
  const beats = mine.filter((q) => ovr > overall(q)).length;
  const cell = (target: number, ours: number) => (ours > target ? "text-amber" : ours < target ? "text-neon" : "text-mid");   // 우리 선수 칸 색

  return (
    <div className="fixed inset-0 z-50 grid animate-[fade_0.15s_ease-out] place-items-center bg-ink-950/75 p-2 backdrop-blur-sm sm:p-8" onClick={onClose} onContextMenu={(e) => { e.preventDefault(); onClose(); }}>
      <div className="panel flex max-h-[calc(100dvh-16px)] w-full max-w-[640px] flex-col overflow-hidden" onClick={(e) => e.stopPropagation()} data-testid="compare-mine">
        <header className="flex shrink-0 items-start gap-3 px-5 pt-5 pb-3">
          <div className="min-w-0 flex-1">
            <div className="text-[12px] text-lo">우리 {unit.label}와 비교</div>
            <div className="mt-0.5 truncate text-[17px] font-semibold">{playerKo(p.id, p.name)} <span className="text-[13px] font-normal text-lo">{p.pos} · {ageOn(p.birth, w.date)}세</span></div>
            <div className="mt-1 text-[12px] text-mid">
              {mine.length ? <>우리 {unit.label} {mine.length}명 중 <b className="text-neon">{beats}명</b>보다 능력이 높습니다</> : <>우리 팀에 이 자리 선수가 없습니다</>}
              {!exact && <span className="text-lo"> · 스카우트 전이라 능력치는 대략 (~)</span>}
            </div>
          </div>
          <button onClick={onClose} aria-label="닫기" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-lo ring-1 ring-line hover:text-hi"><span className="text-[18px] leading-none">×</span></button>
        </header>
        <div className="min-h-0 overflow-auto px-5 pb-5">
          <table className="w-full text-[13px]">
            <thead className="sticky top-0 bg-ink-850 text-[12px] text-lo">
              <tr>
                <th className="py-2 text-left font-normal">능력치</th>
                <th className="px-2 py-2 text-right font-semibold text-hi">{playerKo(p.id, p.name).split(' ').slice(-1)[0]}</th>
                {mine.map((q) => <th key={q.id} className="max-w-[90px] truncate px-2 py-2 text-right font-normal" title={playerKo(q.id, q.name)}>{playerKo(q.id, q.name).split(' ').slice(-1)[0]}</th>)}
              </tr>
            </thead>
            <tbody className="tnum">
              <tr className="shadow-[inset_0_-1px_0_var(--color-line)]">
                <td className="py-1.5 text-mid">종합</td>
                <td className="px-2 text-right font-semibold text-hi">{exact ? '' : '~'}{ovr}</td>
                {mine.map((q) => <td key={q.id} className={`px-2 text-right font-semibold ${cell(ovr, overall(q))}`}>{overall(q)}</td>)}
              </tr>
              {keys.map((k) => {
                const v = tv(k);
                return (
                  <tr key={k} className="shadow-[inset_0_-1px_0_var(--color-line)]">
                    <td className="py-1.5 text-lo">{ATTR_KO[k]}</td>
                    <td className="px-2 text-right text-hi">{exact ? '' : '~'}{v}</td>
                    {mine.map((q) => { const m = Math.round(attr(q, k)); return <td key={q.id} className={`px-2 text-right ${cell(v, m)}`}>{m}</td>; })}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {mine.length > 0 && <div className="mt-2 text-[11px] text-lo">우리 선수 칸: <span className="text-neon">초록</span> = 이 선수가 더 높음 · <span className="text-amber">주황</span> = 우리 선수가 더 높음</div>}
        </div>
      </div>
    </div>
  );
}
