// 받은 영입 제안 메시지: 마우스를 올리면 (휴대폰은 누르면) 팔았을 때 같은 자리에 누가 남는지 보여 준다
import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { saleImpact } from '../../engine/analysis';
import { overall } from '../../engine/ratings';
import { ageOn } from '../../engine/condition';
import type { World } from '../../engine/types';
import { playerKo } from '../../data/db';
import { ratingTone } from '../format';

function SamePosCard({ w, playerId }: { w: World; playerId: string }) {
  const im = useMemo(() => saleImpact(w, playerId), [w, playerId]);
  if (!im) return null;
  const p = w.players[playerId];
  return (
    <div className="w-full rounded-lg sm:w-[300px] sm:max-w-[calc(100vw-32px)] bg-ink-850 p-3 text-[12px] shadow-xl ring-1 ring-line-strong" data-testid="samepos-card">
      <div className="mb-1.5 flex flex-wrap items-baseline gap-x-2">
        <span className="text-hi">팔면 남는 {im.unit.label}</span>
        <span className="text-lo">주전 {im.need}자리 · {playerKo(p.id, p.name)}는 {im.rank}번째</span>
      </div>
      {im.rivals.length ? (
        <ul className="space-y-1">
          {im.rivals.slice(0, 6).map(({ p: q, rating }, i) => (
            <li key={q.id} className="flex items-center gap-2">
              <span className={`tnum w-6 text-right font-semibold ${ratingTone(overall(q))}`}>{Math.round(rating)}</span>
              <span className="min-w-0 flex-1 truncate text-mid">{playerKo(q.id, q.name)}</span>
              <span className="shrink-0 text-lo">{q.pos} · {ageOn(q.birth, w.date)}세{q.injury ? ' · 부상' : ''}{i < im.need ? '' : ' · 후보'}</span>
            </li>
          ))}
          {im.rivals.length > 6 && <li className="text-lo">외 {im.rivals.length - 6}명</li>}
        </ul>
      ) : <div className="text-red">없음 — 팔면 이 자리를 맡을 선수가 없습니다</div>}
      {im.rivals.length < im.need && im.rivals.length > 0 && <div className="mt-1.5 text-amber">팔면 주전 자리가 모자랍니다</div>}
      {im.newNeed && <div className="mt-1.5 text-amber">팔면 {im.unit.label} 보강이 필요해집니다</div>}
    </div>
  );
}

/** 우리 선수 영입 제안이면 감싸서 호버 카드를 붙인다. 아니면 그대로 */
export function SamePosHover({ w, playerId, children, className = '' }: { w: World; playerId?: string; children: React.ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<React.CSSProperties | null>(null);   // 마우스: 화면 위에 띄울 자리 (상자 밖으로 잘리지 않게)
  const ref = useRef<HTMLDivElement>(null);
  const show = () => {
    const r = ref.current?.getBoundingClientRect();
    if (r) setAt(r.bottom + 280 > window.innerHeight ? { left: r.left, bottom: window.innerHeight - r.top + 4 } : { left: r.left, top: r.bottom + 4 });
    setOpen(true);
  };
  const mine = !!playerId && w.players[playerId]?.clubId === w.userClubId;
  if (!mine) return <div className={className}>{children}</div>;
  return (
    <div className={`relative cursor-help ${className}`} ref={ref} onPointerEnter={(e) => e.pointerType === 'mouse' && show()} onPointerLeave={(e) => { if (e.pointerType === 'mouse') { setOpen(false); setAt(null); } }} onClick={(e) => { if ((e.nativeEvent as PointerEvent).pointerType !== 'mouse') { setAt(null); setOpen((v) => !v); } }} data-testid="samepos-hover">
      {children}
      {open && !at && <div className="mt-1"><SamePosCard w={w} playerId={playerId!} /></div>}
      {open && at && createPortal(<div className="pointer-events-none fixed z-[80]" style={at}><SamePosCard w={w} playerId={playerId!} /></div>, document.body)}
    </div>
  );
}
