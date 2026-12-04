// 이적시장 팁: 화면 오른쪽 아래 (휴대폰은 진행 막대 위) 에 떠 있는 작은 카드. 닫으면 같은 팁은 다시 안 뜸
import { useMemo } from 'react';
import { useGame } from '../../store/game';
import { useApp } from '../../store/app';
import { useWorld } from '../hooks';
import { clubTips } from '../../engine/tips';
import { clubKo, playerKo } from '../../data/db';
import { PosTag } from './bits';

const fillClub = (s: string) => s.replace(/{c:([^}]+)}/g, (_, id) => clubKo(id));
const eur = (v: number) => `€${Math.round(v).toLocaleString('en-US')}`;

export function TipFloat() {
  const w = useWorld();
  const see = useGame((s) => s.seeTip);
  const blocked = useGame((s) => !!s.match || !!s.seasonReport || !!s.awards || !!s.news || !!s.ceremony || !!s.eventResult);
  const openTransfers = useApp((s) => s.openTransfers);
  const setTab = useApp((s) => s.setTab);
  const tips = useMemo(() => clubTips(w), [w, w.date, w.manager?.tipsSeen?.length, w.clubs[w.userClubId]?.squad.length]);
  const seen = new Set(w.manager?.tipsSeen ?? []);
  const left = tips.filter((t) => !seen.has(t.key));
  const tip = left[0];
  const modal = !!w.manager?.boardEvent || !!w.manager?.pendingJob || !!w.deadlineAlert || !!w.pendingRenewals?.length;
  if (!tip || blocked || modal) return null;
  const wageTip = tip.key.startsWith('wage:');
  const go = () => {
    see(tip.key);
    if (tip.go === 'transfers') openTransfers(null, wageTip ? 'mine' : 'search');
    else if (tip.go) setTab(tip.go);
  };
  return (
    <div data-testid="tip-float" role="status"
      className="fixed right-3 bottom-[calc(76px+env(safe-area-inset-bottom))] z-[30] w-[calc(100%-1.5rem)] max-w-[360px] animate-[fade_0.3s_ease-out] lg:right-6 lg:bottom-[88px]">
      <div className={`panel border-l-4 ${tip.tone === 'warn' ? 'border-l-amber' : 'border-l-neon'} px-4 py-3 shadow-2xl`}>
        <div className="flex items-center gap-2 text-[11px] font-semibold">
          <span className={tip.tone === 'warn' ? 'text-amber' : 'text-neon'}>이적시장 팁</span>
          {left.length > 1 && <span className="text-lo">· {left.length}개 중 1</span>}
          <button onClick={() => see(tip.key)} aria-label="팁 닫기" className="ml-auto -mr-1 grid h-6 w-6 place-items-center rounded text-[15px] text-lo hover:bg-ink-800 hover:text-hi">×</button>
        </div>
        <div className="mt-1 text-[14px] leading-snug font-semibold">{tip.title}</div>
        <div className="mt-1 text-[12px] leading-relaxed text-mid">{tip.body}</div>
        {!!tip.players?.length && (
          <ul className="mt-2 max-h-[150px] space-y-1.5 overflow-y-auto">
            {tip.players.map((id) => w.players[id]).filter(Boolean).slice(0, 6).map((p) => (
              <li key={p.id} className="text-[12px]">
                <div className="flex items-center gap-2">
                  <PosTag pos={p.pos} />
                  <span className="min-w-0 flex-1 truncate text-hi">{playerKo(p.id, p.name)}</span>
                  {wageTip && <span className="tnum shrink-0 text-lo">{eur(p.wage)}/주 · {p.stats.apps + p.stats.subApps}경기</span>}
                </div>
                {tip.notes?.[p.id] && <div className="tnum mt-0.5 pl-1 text-[11px] text-lo">{fillClub(tip.notes[p.id])}</div>}
              </li>
            ))}
            {tip.players.length > 6 && <li className="text-[11px] text-lo">외 {tip.players.length - 6}명</li>}
          </ul>
        )}
        <div className="mt-3 flex gap-2">
          <button onClick={() => see(tip.key)} className="h-9 flex-1 rounded-lg bg-ink-700 text-[13px] font-semibold text-hi hover:bg-ink-750">닫기</button>
          {tip.go && <button onClick={go} className="h-9 flex-1 rounded-lg bg-neon text-[13px] font-semibold text-ink-950 hover:bg-[#5bff3d]">{tip.go === 'squad' ? '선수단 보기' : wageTip ? '내 선수 보기' : '이적시장 보기'}</button>}
        </div>
      </div>
    </div>
  );
}
