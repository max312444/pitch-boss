// 이사회 이벤트 선택 창 (스타 판매 요구 · 유스 기용 요구 · 이사회가 원하는 선수 · 감독 교체 소문 · 팬 시위)
import type { World } from '../../engine/types';
import { overall } from '../../engine/ratings';
import { askingPrice, marketValue, wageDemand, wageRoom } from '../../engine/transfer';
import { coverOffers, eurExact } from '../../engine/cover';
import { academyOf } from '../../engine/academy';
import { SPEC_KO, type SpecGroup } from '../../engine/squadSpec';
import { PosTag } from './bits';
import { OvrText } from './Scout';
import { Crest } from './Crest';
import { clubKo, playerKo } from '../../data/db';
import { useGame } from '../../store/game';
import { money } from '../format';
import { useWorld } from '../hooks';

/** 이벤트 제목 · 설명 (받은편지함과 같이 씀) */
export function boardEventText(w: World, kind: string, player?: string, players?: string[]): { title: string; body: string } {
  const p = player ? w.players[player] : null;
  const name = p ? playerKo(p.id, p.name) : '';
  switch (kind) {
    case 'cover': {
      const ev = w.manager?.boardEvent?.kind === 'cover' ? w.manager.boardEvent : null;
      if (!ev?.group) return { title: '이사회: "대표 차출로 자리가 모자랍니다"', body: '대표팀에 간 선수들 때문에 한 자리가 비었습니다.' };
      const g = SPEC_KO[ev.group as SpecGroup];
      const until = (ev.until ?? '').slice(5).replace('-', '/');
      return {
        title: `이사회: "대표 차출로 ${g} 자리가 모자랍니다"`,
        body: `차출 선수를 빼면 ${g} ${ev.have}/${ev.need}명입니다 (보조 포지션 포함). 차출 선수는 늦어도 ${until} 에 돌아옵니다. ` +
          (ev.mode === 'loan' ? '이적시장이 열려 있어 그날까지 단기 임대를 추진할 수 있습니다. 영구 영입이 아니라 주급 부담은 그 기간뿐입니다.' : '이적시장이 닫혀 있어 아카데미 선수를 그날까지 잠시 1군에 올릴 수 있습니다.'),
      };
    }
    case 'sellStar': return { title: `이사회: "${name}를 팔아 재정을 메우시오"`, body: `구단 잔고가 마이너스입니다. 이사회는 가장 값비싼 선수(시장 가치 ${p ? money(marketValue(w, p)) : '–'})를 팔기를 원합니다.` };
    case 'youth': return { title: '이사회: "유스 선수에게 기회를 주시오"', body: '이사회는 구단이 키운 젊은 선수들이 더 뛰기를 원합니다.' };
    case 'wanted': {
      const n = players?.length ?? 1;
      if (n > 1) return { title: `이사회: "이 ${n}명 중 한 명을 데려오면 좋겠소"`, body: '예산과 주급 여유 안에서 데려올 수 있는 선수들입니다. 이번 이적시장 안에 한 명이라도 영입하면 이사회 관계가 오르고, 이적료 일부를 지원합니다.' };
      return { title: `이사회: "${name}를 데려오면 좋겠소"`, body: p ? `${clubKo(p.clubId ?? '')} · 능력 ${overall(p)} · 시장 가치 ${money(marketValue(w, p))}. 이적료 일부를 지원하겠다고 합니다.` : '' };
    }
    case 'ticket': return { title: '이사회: "입장권 가격을 올립시다"', body: '이사회가 다음 경기부터 입장권 가격을 올리자고 합니다. 수입은 늘지만 팬들은 좋아하지 않을 겁니다. (찬성: 관계 + · 팬 −, 반대: 관계 − · 팬 +)' };
    case 'dinner': return { title: '이사회 만찬 초대', body: '이사들이 감독과 저녁을 함께하며 구단 계획을 듣고 싶어 합니다. (참석: 관계 +, 사양: 관계 조금 −)' };
    case 'formPledge': return { title: '이사회: "다음 한 달 성적을 보여 주시오"', body: '이사회가 30일 동안 리그 경기당 승점 1.5 이상을 목표로 제시했습니다. 달성하면 관계가 크게 오르고, 못 하면 내려갑니다. (거절: 관계 조금 −)' };
    case 'wageCut': return { title: '이사회: "주급 총액이 예산을 넘었소"', body: '주급 총액이 주급 예산을 넘었습니다. 이사회는 30일 안에 예산 안으로 줄이기를 원합니다. (약속을 지키면 관계 +, 못 지키면 −, 거절: 관계 −)' };
    case 'rumour': return { title: '언론: "이사회가 후임 감독을 접촉했다"', body: '성적 부진 속에 감독 교체 소문이 돌고 있습니다.' };
    case 'sponsor': return { title: '스폰서 제안 · 베팅 회사', body: '해외 베팅 회사가 유니폼 소매 스폰서 계약을 제안했습니다. 계약금은 크지만 일부 팬들은 좋아하지 않을 수 있습니다.' };
    case 'tour': return { title: 'A매치 휴식기 해외 친선 투어 초청', body: '아시아의 한 리그가 A매치 휴식기에 친선 경기 두 번을 제안했습니다. 초청료가 나옵니다.' };
    case 'charity': return { title: '지역 자선 행사 초청', body: '연고지 어린이 병원 후원 행사에 구단을 초청했습니다.' };
    case 'meeting': return { title: '선수단: "이야기 좀 하고 싶습니다"', body: '최근 분위기가 가라앉자 고참 선수들이 선수단 미팅을 요청했습니다.' };
    case 'protest': return { title: '팬 시위', body: '경기장 밖에서 팬들이 감독과 구단을 비판하는 시위를 벌이고 있습니다.' };
    case 'ownerRich': return { title: '구단주가 바뀌었습니다 · 새 구단주가 대규모 투자를 약속했습니다', body: '잔고와 예산이 크게 늘었습니다 · 이사회 관계는 새로 시작합니다' };
    case 'ownerCut': return { title: '구단주가 바뀌었습니다 · 새 구단주는 긴축 재정을 원합니다', body: '이적 · 주급 예산이 줄었습니다 · 이사회 관계는 새로 시작합니다' };
  }
  return { title: '이사회', body: '' };
}

/** 이벤트 분류 표시 */
export const boardTag = (kind: string) => (kind === 'dinner' ? '이사회' : kind === 'rumour' ? '언론' : kind === 'protest' ? '팬' : kind === 'meeting' ? '선수단' : ['sponsor', 'tour', 'charity', 'ownerRich', 'ownerCut'].includes(kind) ? '구단' : '이사회');

export function BoardEventModal() {
  const w = useWorld();
  const ev = w.manager?.boardEvent;
  const choose = useGame((s) => s.boardChoose);
  const result = useGame((s) => s.eventResult);
  if (!ev || w.manager?.pendingJob || result) return null;
  const t = boardEventText(w, ev.kind, ev.player, ev.players);
  return (
    <div className="fixed inset-0 z-[65] grid animate-[fade_0.2s_ease-out] place-items-center bg-ink-950/85 p-2 sm:p-6 backdrop-blur-sm">
      <div className="panel w-full max-w-[540px] max-h-[calc(100dvh-3rem)] overflow-y-auto overscroll-contain">
        <div className="px-4 sm:px-7 pt-7 pb-4">
          <div className="text-[12px] font-semibold text-amber">{boardTag(ev.kind)}</div>
          <h2 className="mt-1 text-[19px] leading-snug font-semibold">{t.title}</h2>
          <div className="mt-2 text-[13px] text-mid">{t.body}</div>
          {ev.kind === 'wanted' && (ev.players ?? []).length > 0 && (
            <ul className="mt-3 space-y-1.5" data-testid="board-wanted">
              {(ev.players ?? []).map((id) => w.players[id]).filter(Boolean).map((p) => (
                <li key={p.id} className="flex items-center gap-2 rounded-lg bg-ink-900 px-3 py-2 text-[12px]">
                  <PosTag pos={p.pos} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-semibold text-hi">{playerKo(p.id, p.name)}</div>
                    <div className="flex flex-wrap items-center gap-x-1 text-lo"><span className="flex items-center gap-1">{p.clubId && <Crest clubId={p.clubId} size={12} />}{clubKo(p.clubId ?? '')}</span><span>· 요구 이적료 {money(askingPrice(w, p))}</span><span>· 주급 {money(wageDemand(w, p, w.userClubId))}</span></div>
                  </div>
                  <OvrText w={w} p={p} className="text-[16px]" />
                </li>
              ))}
            </ul>
          )}
        </div>
        {ev.kind === 'cover' ? <CoverChoices /> : <div className="space-y-2 px-4 sm:px-7 pb-7">
          {ev.options.map((o) => (
            <button key={o.key} onClick={() => choose(o.key)} className="w-full rounded-xl bg-ink-900 px-4 py-3 text-left transition-colors hover:bg-ink-800">
              <div className="text-[14px] font-semibold">{o.label}</div>
            </button>
          ))}
        </div>}
      </div>
    </div>
  );
}

/** 차출 대비 후보: 선수마다 주급 계산 (장부와 같은 방식: 남은 월요일 수 × 주급) · 주급 여유 변화 */
function CoverChoices() {
  const w = useWorld();
  const ev = w.manager!.boardEvent!;
  const choose = useGame((s) => s.boardChoose);
  const offers = coverOffers(w, ev);
  const room = wageRoom(w, w.userClubId);
  const loan = ev.mode === 'loan';
  const until = (ev.until ?? '').slice(5).replace('-', '/');
  return (
    <div className="space-y-2 px-4 sm:px-7 pb-7" data-testid="board-cover">
      {offers.map((o) => {
        const p = w.players[o.id] ?? academyOf(w).players.find((x) => x.id === o.id);
        return (
          <button key={o.id} onClick={() => choose(`p:${o.id}`)} className="w-full rounded-xl bg-ink-900 px-4 py-3 text-left transition-colors hover:bg-ink-800">
            <div className="flex items-center gap-2">
              <PosTag pos={o.pos} />
              <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{loan ? '단기 임대' : '임시 콜업'} · {playerKo(o.id, o.name)}</span>
              {p ? <OvrText w={w} p={p} className="text-[16px]" /> : <span className="tnum text-[16px] font-semibold">{o.ovr}</span>}
            </div>
            <div className="mt-1 text-[12px] text-lo">
              {loan ? <span className="inline-flex items-center gap-1">{o.club && <Crest clubId={o.club} size={12} />}{clubKo(o.club ?? '')} · 임대료 없음 · 주급 100% 우리 구단</span> : <span>아카데미 · 계약 없이 그동안만 주급 · {until} 아카데미로 복귀</span>}
            </div>
            <div className="tnum mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[12px]">
              <span className="text-lo">주급</span><span className="text-hi">{eurExact(o.wage)} / 주</span>
              <span className="text-lo">기간</span><span className="text-hi">{until} 까지 · 주급 나가는 월요일 {o.weeks}번</span>
              <span className="text-lo">총 주급</span><span className="font-semibold text-amber">{eurExact(o.wage)} × {o.weeks} = {eurExact(o.total)}</span>
              <span className="text-lo">주급 여유</span><span className={room - o.wage < 0 ? 'text-red' : 'text-hi'}>{eurExact(room)} → {eurExact(room - o.wage)} / 주</span>
            </div>
          </button>
        );
      })}
      <button onClick={() => choose('skip')} className="w-full rounded-xl bg-ink-900 px-4 py-3 text-left transition-colors hover:bg-ink-800">
        <div className="text-[14px] font-semibold">지금 선수들로 버틴다</div>
        <div className="mt-0.5 text-[12px] text-lo">추가 주급 없음 · 그 자리는 다른 포지션 선수가 메웁니다</div>
      </button>
    </div>
  );
}
