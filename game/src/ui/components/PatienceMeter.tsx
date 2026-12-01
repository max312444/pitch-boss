// 협상 인내심 작은 막대 (선수 · 사는 구단): 횟수 대신 인내심이 바닥나면 결렬 (engine/patience.ts)
import { patienceLabel } from '../../engine/patience';

export function PatienceMeter({ label, value }: { label: string; value: number }) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  const tone = v >= 60 ? 'bg-neon' : v >= 30 ? 'bg-amber' : 'bg-red';
  return (
    <span className="ml-auto flex items-center gap-2 text-lo" title={`${label} ${v} — ${patienceLabel(v)} · 바닥나면 협상이 끝납니다 (원하는 값과 멀수록 많이 깎임)`} data-testid="patience">
      <span className="max-sm:hidden">{label}</span>
      <span className="h-1.5 w-16 overflow-hidden rounded-full bg-ink-700"><span className={`block h-full rounded-full ${tone}`} style={{ width: `${v}%` }} /></span>
      <span className="tnum">{v}</span>
    </span>
  );
}
