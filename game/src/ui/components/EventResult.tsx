// 이벤트(기자회견 · 이사회 · 선수 논란 · 언론 플레이) 를 고른 뒤 같은 자리에 이어서 보여 주는 결과
import { useGame } from '../../store/game';
import { clubKo, playerKo } from '../../data/db';

export function EventResultModal() {
  const r = useGame((s) => s.eventResult);
  const close = useGame((s) => s.closeEventResult);
  const w = useGame((s) => s.world);
  if (!r) return null;
  // 엔진 문구의 {p:선수ID} · {c:구단ID} → 이름
  const fill = (t: string) => t.replace(/{p:([^}]+)}/g, (_, id: string) => playerKo(id, w?.players[id]?.name ?? w?.academy?.players.find((x) => x.id === id)?.name ?? id)).replace(/{c:([^}]+)}/g, (_, id: string) => clubKo(id));
  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-ink-950/85 p-2 sm:p-6 backdrop-blur-sm">
      <div className="panel w-full max-w-[540px] animate-[fade_0.2s_ease-out] max-h-[calc(100dvh-3rem)] overflow-y-auto overscroll-contain">
        <div className="px-4 sm:px-7 pt-7 pb-5">
          <div className={`text-[12px] font-semibold ${r.tone}`}>{r.tag}</div>
          {r.choice && <h2 className="mt-2 text-[17px] leading-snug font-semibold">{fill(r.choice)}</h2>}
          <ul className="mt-3 space-y-1.5 text-[14px] text-mid">
            {r.lines.map((l, i) => <li key={i} className="flex gap-2"><span className="mt-[8px] h-1 w-1 shrink-0 rounded-full bg-neon/70" />{fill(l)}</li>)}
          </ul>
        </div>
        <div className="border-t border-line px-4 sm:px-7 py-3 text-right">
          <button autoFocus onClick={close} className="rounded-md bg-neon px-5 py-2 text-[13px] font-semibold text-ink-950">{r.next ?? '확인'}</button>
        </div>
      </div>
    </div>
  );
}
