import { onCustomChange } from './data/custom';
import { useApp } from './store/app';
import { useGame } from './store/game';
import { TitleScreen } from './ui/screens/TitleScreen';
import { NewGameScreen } from './ui/screens/NewGameScreen';
import { HubScreen } from './ui/screens/HubScreen';
import { MatchScreen } from './ui/screens/MatchScreen';
import { CrestGallery } from './ui/screens/CrestGallery';
import { UpdateBanner } from './ui/components/UpdateBanner';
import { useEffect, useState } from 'react';
import { setBgm } from './ui/sound';

export function App() {
  const screen = useApp((s) => s.screen);
  const [, tick] = useState(0);
  useEffect(() => onCustomChange(() => tick((x) => x + 1)), []);   // 바꾼 이름 · 사진 → 다시 그리기
  const hasWorld = useGame((s) => !!s.world);
  const inMatch = useGame((s) => !!s.match);
  const matchPhase = useGame((s) => s.match?.phase);
  const load = useGame((s) => s.load);
  const go = useApp((s) => s.go);
  // 데이터 전환 뒤 새로 고침된 경우: 이어서 불러오기
  useEffect(() => {
    let slot: string | null = null;
    try { slot = sessionStorage.getItem('pitchboss.resume'); sessionStorage.removeItem('pitchboss.resume'); } catch { /* 무시 */ }
    if (slot) void load(slot).then((ok) => ok && go('hub'));
  }, [load, go]);

  // 배경 음악: 메뉴 · 홈은 응원가 느낌, 경기는 킥오프부터 끝날 때까지 전투적인 음악 (선발 정하는 동안 · 경기 끝난 뒤는 조용)
  useEffect(() => { setBgm(!inMatch ? 'menu' : matchPhase === 'live' || matchPhase === 'pens' ? 'battle' : null); }, [inMatch, matchPhase]);

  if (import.meta.env.DEV && location.search.includes('crests')) return <CrestGallery />;
  const view = screen === 'newgame' ? <NewGameScreen /> : screen === 'hub' && hasWorld ? (inMatch ? <MatchScreen /> : <HubScreen />) : <TitleScreen />;
  return <>{view}<UpdateBanner /></>;
}
