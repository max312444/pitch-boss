// 소리 켜기/끄기 버튼 (경기 화면): 효과음 · 배경 음악을 한 번에. 설정 → 소리 와 같은 값
import { useSettings } from '../../store/settings';
import { Icon } from './Icon';

export function SoundToggle({ className = '' }: { className?: string }) {
  const s = useSettings((x) => x.s);
  const set = useSettings((x) => x.set);
  const on = s.sfx || s.music;
  return (
    <button onClick={() => set({ sfx: !on, music: !on })} aria-label={on ? '소리 끄기' : '소리 켜기'} title={on ? '소리 끄기 (휘슬 · 음악)' : '소리 켜기 (휘슬 · 음악)'} data-testid="sound-toggle" aria-pressed={on}
      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-lg ring-1 ring-line transition-colors hover:text-hi ${on ? 'text-hi' : 'text-lo'} ${className}`}>
      <Icon name={on ? 'sound' : 'mute'} size={20} />
    </button>
  );
}
