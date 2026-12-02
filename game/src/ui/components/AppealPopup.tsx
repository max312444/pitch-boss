// 홈 팝업: 우리 구단에 오고 싶다고 연락해 온 선수 (이적 어필). 새로 온 것만 한 번 보여 준다
//  에이전트가 자료를 보내 와 능력치가 정확히 보인다 (appealDay 에서 스카우트 앎 95)
import type { World } from '../../engine/types';
import { activeAppeals } from '../../engine/appeal';
import { overall } from '../../engine/ratings';
import { ageOn } from '../../engine/condition';
import { marketValue, wageDemand } from '../../engine/transfer';
import { clubKo, playerKo } from '../../data/db';
import { useGame } from '../../store/game';
import { useApp } from '../../store/app';
import { Crest } from './Crest';
import { PosTag } from './bits';
import { OvrText } from './Scout';
import { TopAttrs } from './SortTh';
import { Icon } from './Icon';
import { koDate, money } from '../format';

export const newAppeals = (w: World) => activeAppeals(w).filter((a) => w.appealPopped?.[a.player] !== a.date);

export function AppealPopup({ w }: { w: World }) {
  const mark = useGame((s) => s.markAppealsPopped);
  const openTransfers = useApp((s) => s.openTransfers);
  const list = newAppeals(w);
  if (!list.length) return null;
  const close = () => mark();
  const go = () => { mark(); openTransfers(null, 'appeal'); };
  return (
    <div className="fixed inset-0 z-50 grid animate-[fade_0.2s_ease-out] place-items-center bg-ink-950/80 p-2 backdrop-blur-sm sm:p-8" data-testid="appeal-popup">
      <div className="panel flex max-h-[calc(100dvh-16px)] w-full max-w-[560px] flex-col overflow-hidden sm:max-h-[calc(100dvh-64px)]">
        <div className="shrink-0 px-5 pt-5 sm:px-6 sm:pt-6">
          <div className="text-[12px] text-lo">이적 희망 · 에이전트 연락</div>
          <h2 className="mt-1 text-[18px] font-semibold sm:text-[20px]">우리 구단에 오고 싶다는 선수 {list.length}명</h2>
          <p className="mt-1 text-[12px] text-lo">에이전트가 자료를 보내 와 능력치가 정확히 보입니다. 우리 구단에는 주급을 15% 덜 요구합니다.</p>
        </div>
        <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto px-5 py-4 sm:px-6">
          {list.map((a) => {
            const p = w.players[a.player];
            const rival = a.rival ? w.players[a.rival] : null;
            const diff = rival ? overall(p) - overall(rival) : null;
            return (
              <li key={a.player} className="rounded-lg bg-ink-900 px-3 py-3 ring-1 ring-line">
                <div className="flex items-center gap-2">
                  <PosTag pos={p.pos} />
                  <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{playerKo(p.id, p.name)}</span>
                  <OvrText w={w} p={p} className="text-[18px]" />
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-lo">
                  <span className="flex items-center gap-1"><Crest clubId={a.club} size={14} />{clubKo(a.club)}</span>
                  <span>{ageOn(p.birth, w.date)}세</span>
                  <span>시세 <b className="tnum text-mid">{money(marketValue(w, p))}</b></span>
                  <span>원하는 주급 <b className="tnum text-mid">{money(wageDemand(w, p, w.userClubId))}</b></span>
                </div>
                <TopAttrs w={w} p={p} n={5} className="mt-2" />
                <div className="mt-2 text-[12px] text-lo">
                  {rival
                    ? <>겨룰 우리 주전 <span className="text-mid">{playerKo(rival.id, rival.name)}</span> <span className="tnum">{overall(rival)}</span>
                        {diff != null && <span className={`tnum ml-1 font-semibold ${diff > 0 ? 'text-neon' : diff < 0 ? 'text-amber' : 'text-mid'}`}>({diff > 0 ? `+${diff}` : diff})</span>}</>
                    : '그 자리에 주전이 없습니다'}
                  <span className="ml-2">· {koDate(a.until)}까지</span>
                </div>
              </li>
            );
          })}
        </ul>
        <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-line px-5 py-3 sm:px-6 sm:py-4">
          <button onClick={close} className="h-10 rounded-lg px-4 text-[13px] text-mid ring-1 ring-line hover:text-hi">나중에</button>
          <button onClick={go} data-testid="appeal-go" className="flex h-10 items-center gap-2 rounded-lg bg-neon px-5 text-[14px] font-semibold text-ink-950 hover:bg-[#5bff3d]">이적 희망 탭에서 보기 <Icon name="arrow" size={16} /></button>
        </footer>
      </div>
    </div>
  );
}
