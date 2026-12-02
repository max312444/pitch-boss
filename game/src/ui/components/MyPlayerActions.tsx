// 내 선수 바로 처리 (선수단 화면 선수 창): 이적 명단 올리기 · 빼기 · 임대 보내기 · 방출 (한 번 더 눌러 확인) + 계약
import { useState } from 'react';
import type { PlayerState } from '../../engine/types';
import { marketValue, windowOpen } from '../../engine/transfer';
import { useGame } from '../../store/game';
import { useWorld } from '../hooks';
import { ContractBox } from './ContractBox';
import { LoanOutModal } from './LoanModal';
import { money } from '../format';

export function MyPlayerActions({ p, onReleased }: { p: PlayerState; onReleased?: () => void }) {
  const w = useWorld();
  const { toggleTransferList, release } = useGame();
  const [loanOut, setLoanOut] = useState(false);
  const [sure, setSure] = useState(false);
  if (p.loan || p.clubId !== w.userClubId) return <ContractBox p={p} />;   // 빌려 온 선수 · 임대 보낸 선수는 이적 화면에서
  const listed = (w.transferList ?? []).includes(p.id);
  const open = !!windowOpen(w.season, w.date);
  return (
    <div data-testid="my-player-actions">
      <div className="mb-2 text-[12px] text-lo">시장 가치 <span className="tnum text-mid">{money(marketValue(w, p))}</span>{listed ? ' · 이적 명단에 있어 다른 구단이 제안해 옵니다' : ''}</div>
      <div className="mb-4 flex gap-2">
        <button onClick={() => toggleTransferList(p.id)} data-testid="list-toggle" className={`h-10 flex-1 rounded-lg text-[13px] font-semibold transition-colors ${listed ? 'bg-amber/15 text-amber' : 'bg-ink-700 text-hi hover:bg-ink-750'}`}>{listed ? '이적 명단에서 빼기' : '이적 명단에 올리기'}</button>
        <button onClick={() => setLoanOut(true)} disabled={!open} title={open ? '' : '이적시장 기간에만'} className="h-10 rounded-lg px-3 text-[13px] text-sky ring-1 ring-line transition-colors hover:bg-sky/10 disabled:opacity-40">임대</button>
        <button onClick={() => { if (!sure) { setSure(true); return; } release(p.id); setSure(false); onReleased?.(); }} onMouseLeave={() => setSure(false)}
          className={`h-10 rounded-lg px-3 text-[13px] ring-1 transition-colors ${sure ? 'bg-red text-ink-950 ring-red' : 'text-red ring-line hover:bg-red/10'}`}>{sure ? '정말 방출' : '방출'}</button>
      </div>
      <ContractBox p={p} />
      {loanOut && <LoanOutModal p={p} onClose={() => setLoanOut(false)} />}
    </div>
  );
}
