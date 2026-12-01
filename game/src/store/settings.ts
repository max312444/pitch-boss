// 설정 (이 PC 브라우저에 저장). 게임 규칙 설정 (팝업 · 난이도) 은 진행 중인 게임의 w.settings 에도 넣는다
import { create } from 'zustand';
import type { Difficulty, Freq, GameSettings, PopupKind } from '../engine/gameSettings';
import type { World } from '../engine/types';
import { registerFormations } from '../engine/squad';
import { setNameStyle } from '../data/db';
import { setSoundPrefs } from '../ui/sound';

export interface Settings {
  /** '계속' 이 어디서 멈출지: 내 경기마다 · 중요한 일만 (큰 경기 · 사건) · 이적시장 · 시즌 끝까지 */
  stopAt: 'match' | 'important' | 'window';
  /** 경기: 직접 지휘 (스쿼드 설정 → 경기 화면) · 결과만 */
  matchMode: 'manage' | 'result';
  /** 경기 중 자동 교체 (지친 선수 → 후보, 55~80분) */
  autoSubs: boolean;
  /** 경기 화면 기본 속도 (0 보통 · 1 빠르게 · 2 매우 빠르게) */
  /** 0 보통 · 1 빠르게 · 2 매우 빠르게 · 3 느리게 */
  matchSpeed: 0 | 1 | 2 | 3;
  popups: Record<PopupKind, Freq>;
  patience: NonNullable<GameSettings['patience']>;
  rules: NonNullable<GameSettings['rules']>;
  transfers: NonNullable<GameSettings['transfers']>;
  /** 난이도 묶음 (AI 경기력 · 이사회 · 재정 규정 · 이적 협상) */
  difficulty: Difficulty;
  /** 스카우트: 다른 구단 선수 능력치를 아는 만큼만 (끄면 모두 정확히) */
  scoutFog: boolean;
  /** 자동 저장: 진행할 때마다 · 1주 · 1달 · 안 함 */
  autosave: 'day' | 'week' | 'month' | 'off';
  /** 글자 크기 (화면 배율) */
  fontScale: 0.9 | 1 | 1.1 | 1.2;
  /** 선수 이름 표기 */
  names: 'full' | 'short';
  /** 효과음 (휘슬 · 골 함성 · 셔터 · 팡파르) */
  sfx: boolean;
  /** 배경 음악 (메뉴) · 경기장 관중 소리 */
  music: boolean;
  /** 음량 0~1 */
  volume: number;
}

export const DEFAULT_SETTINGS: Settings = {
  stopAt: 'match', matchMode: 'manage', matchSpeed: 0, autoSubs: true,
  popups: { press: 'normal', board: 'normal', scandal: 'normal', saga: 'normal' },
  difficulty: 'normal', patience: 'normal', rules: 'normal', transfers: 'normal', scoutFog: true,
  autosave: 'day', fontScale: 1, names: 'full',
  // 휴대폰 · 태블릿 (터치) 은 처음에 소리 끔 — 지하철에서 갑자기 소리 나지 않게
  sfx: !touchDevice(), music: !touchDevice(), volume: 0.6,
};
function touchDevice() { try { return matchMedia('(pointer: coarse)').matches; } catch { return false; } }

const KEY = 'pitchboss.settings';
function read(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    const s = JSON.parse(raw ?? '{}');
    // 난이도가 생기기 전 설정 = 지금까지의 게임 (쉬움)
    if (raw && !s.difficulty) s.difficulty = 'easy';
    return { ...DEFAULT_SETTINGS, ...s, popups: { ...DEFAULT_SETTINGS.popups, ...(s.popups ?? {}) } };
  } catch { return DEFAULT_SETTINGS; }
}

/** 화면에 바로 반영되는 것 (글자 크기 · 이름 표기) */
function apply(s: Settings) {
  try { document.documentElement.style.zoom = String(s.fontScale); } catch { /* 무시 */ }
  setNameStyle(s.names);
  setSoundPrefs({ sfx: s.sfx, music: s.music, volume: s.volume });
}

/** 게임 규칙 설정만 골라 세이브에 */
export const gameSettingsOf = (s: Settings): GameSettings => ({ popups: { ...s.popups }, difficulty: s.difficulty, patience: s.patience, rules: s.rules, transfers: s.transfers, scoutFog: s.scoutFog !== false });
export function syncWorld(w: World | null, s = useSettings.getState().s) { if (w) { w.settings = gameSettingsOf(s); registerFormations(w.customFormations); } }

export const useSettings = create<{ s: Settings; set(change: Partial<Settings>): void; reset(): void }>((setState, get) => ({
  s: read(),
  set(change) {
    const s = { ...get().s, ...change, popups: { ...get().s.popups, ...(change.popups ?? {}) } };
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 무시 */ }
    apply(s);
    setState({ s });
  },
  reset() {
    try { localStorage.removeItem(KEY); } catch { /* 무시 */ }
    apply(DEFAULT_SETTINGS);
    setState({ s: DEFAULT_SETTINGS });
  },
}));
apply(useSettings.getState().s);
