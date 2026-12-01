// 소리: 음원 파일 없이 브라우저 안에서 직접 만든다 (Web Audio) — 저작권 걱정 없음 · 용량 0
// 효과음 (휘슬 · 골 함성 · 사진 셔터 · 팡파르) 과 배경 음악 (메뉴 반복곡 · 경기 중 관중 소리)
// 브라우저 규칙: 처음 누르기 전에는 소리를 낼 수 없어서, 첫 터치 · 클릭 때 켠다

export interface SoundPrefs { sfx: boolean; music: boolean; volume: number }
let prefs: SoundPrefs = { sfx: true, music: true, volume: 0.6 };
let ctx: AudioContext | null = null;
let master: GainNode | null = null, sfxBus: GainNode | null = null, musicBus: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
type Bgm = 'menu' | 'crowd' | null;
let want: Bgm = null;          // 지금 틀고 싶은 배경
let playing: { kind: Bgm; stop(): void } | null = null;

const MUSIC_LEVEL = 0.32, SFX_LEVEL = 0.9;

function ensure(): AudioContext | null {
  if (ctx) return ctx;
  const AC = typeof window !== 'undefined' ? (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) : undefined;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = prefs.volume; master.connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.gain.value = prefs.sfx ? SFX_LEVEL : 0; sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = prefs.music ? MUSIC_LEVEL : 0; musicBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ctx;
}
const ready = () => !!ctx && ctx.state === 'running';

/** 첫 터치 · 클릭 · 키 입력 때 소리를 켠다 (한 번만 걸어 두면 됨) */
export function installSoundUnlock() {
  if (typeof window === 'undefined') return;
  const unlock = () => {
    const c = ensure();
    if (!c) return;
    void c.resume().then(() => syncBgm());
  };
  for (const ev of ['pointerdown', 'keydown', 'touchend'] as const) window.addEventListener(ev, unlock, { passive: true });
  // 다른 탭으로 가면 조용히
  document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) void ctx.suspend(); else void ctx.resume(); });
}

export function setSoundPrefs(p: SoundPrefs) {
  prefs = p;
  if (!ctx || !master || !sfxBus || !musicBus) return;
  const t = ctx.currentTime;
  master.gain.setTargetAtTime(p.volume, t, 0.05);
  sfxBus.gain.setTargetAtTime(p.sfx ? SFX_LEVEL : 0, t, 0.05);
  musicBus.gain.setTargetAtTime(p.music ? MUSIC_LEVEL : 0, t, 0.2);
  syncBgm();
}

// ───────── 재료 ─────────
function noise(dest: AudioNode, at: number, dur: number) {
  const s = ctx!.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  s.connect(dest); s.start(at, Math.random()); s.stop(at + dur + 0.05);
  return s;
}
function env(at: number, a: number, peak: number, hold: number, r: number) {
  const g = ctx!.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + a);
  g.gain.setValueAtTime(peak, at + a + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, at + a + hold + r);
  return g;
}
function filt(type: BiquadFilterType, f: number, q = 1) { const b = ctx!.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }

// ───────── 효과음 ─────────
/** 휘슬 한 번: 높은 음 + 빠른 떨림 (호루라기 구슬) */
function whistleOnce(at: number, dur: number) {
  const o = ctx!.createOscillator(); o.type = 'sine'; o.frequency.value = 2850;
  const lfo = ctx!.createOscillator(); lfo.frequency.value = 32;
  const lg = ctx!.createGain(); lg.gain.value = 70; lfo.connect(lg).connect(o.frequency);
  const am = ctx!.createGain(); am.gain.value = 0.75;
  const amL = ctx!.createGain(); amL.gain.value = 0.25; lfo.connect(amL).connect(am.gain);
  const g = env(at, 0.015, 0.22, dur, 0.06);
  o.connect(am).connect(g).connect(sfxBus!);
  const n = filt('bandpass', 2900, 6); const ng = env(at, 0.01, 0.05, dur, 0.05);
  noise(n, at, dur + 0.1); n.connect(ng).connect(sfxBus!);
  for (const x of [o, lfo]) { x.start(at); x.stop(at + dur + 0.15); }
}
/** 'kickoff' 킥오프 (길게 한 번) · 'half' 전반 끝 (두 번) · 'full' 경기 끝 (짧게 둘 + 길게) */
export function whistle(kind: 'kickoff' | 'half' | 'full' = 'kickoff') {
  if (!ready() || !prefs.sfx) return;
  const t = ctx!.currentTime + 0.02;
  if (kind === 'kickoff') whistleOnce(t, 0.55);
  else if (kind === 'half') { whistleOnce(t, 0.22); whistleOnce(t + 0.34, 0.5); }
  else { whistleOnce(t, 0.2); whistleOnce(t + 0.32, 0.2); whistleOnce(t + 0.64, 0.8); }
}

/** 관중 함성 (골): mine = 우리 골이면 크게 터지고, 상대 골이면 짧은 탄식 */
export function crowdRoar(mine = true) {
  if (!ready() || !prefs.sfx) return;
  const t = ctx!.currentTime + 0.02;
  if (mine) {
    for (const [f, q, lv] of [[500, 0.7, 0.55], [1200, 0.9, 0.35], [2600, 1.2, 0.15]] as const) {
      const b = filt('bandpass', f, q); const g = env(t, 0.18, lv, 1.4, 1.6);
      noise(b, t, 3.4); b.connect(g).connect(sfxBus!);
    }
  } else {
    const b = filt('lowpass', 520, 0.8); const g = env(t, 0.1, 0.32, 0.25, 0.9);
    b.frequency.setValueAtTime(700, t); b.frequency.exponentialRampToValueAtTime(260, t + 1.2);
    noise(b, t, 1.4); b.connect(g).connect(sfxBus!);
  }
}

/** 카메라 셔터 "찰칵": 짧은 금속 딸깍 두 번 + 필름 감는 소리 */
export function shutter() {
  if (!ready() || !prefs.sfx) return;
  const t = ctx!.currentTime + 0.01;
  for (const [dt, f, lv] of [[0, 3200, 0.6], [0.055, 1800, 0.45]] as const) {
    const b = filt('bandpass', f, 3); const g = env(t + dt, 0.002, lv, 0.006, 0.04);
    noise(b, t + dt, 0.06); b.connect(g).connect(sfxBus!);
  }
  const w = filt('highpass', 4000, 0.7); const wg = env(t + 0.12, 0.01, 0.05, 0.12, 0.05);
  noise(w, t + 0.12, 0.2); w.connect(wg).connect(sfxBus!);
}

/** 금관 느낌 음 하나 (톱니파 + 저역 통과, 살짝 떨림) */
function brass(at: number, freq: number, dur: number, lv = 0.12, dest: AudioNode = sfxBus!) {
  const g = env(at, 0.04, lv, dur, 0.25);
  const f = filt('lowpass', 900); f.frequency.setValueAtTime(600, at); f.frequency.linearRampToValueAtTime(2400, at + 0.08); f.frequency.linearRampToValueAtTime(1300, at + dur);
  for (const det of [-6, 5]) {
    const o = ctx!.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freq; o.detune.value = det;
    o.connect(f); o.start(at); o.stop(at + dur + 0.35);
  }
  f.connect(g).connect(dest);
}
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** 팡파르: level 1 (상 하나) ~ 3 (우승 · 큰 상) — 클수록 길고 화려하게 */
export function fanfare(level: 1 | 2 | 3 = 1) {
  if (!ready() || !prefs.sfx) return;
  const t = ctx!.currentTime + 0.03;
  // 도-미-솔-도 오르고 마지막 화음
  const notes: [number, number, number][] = level === 1
    ? [[0, 67, 0.12], [0.14, 72, 0.12], [0.28, 76, 0.5]]
    : [[0, 67, 0.1], [0.12, 67, 0.1], [0.24, 67, 0.1], [0.36, 72, 0.32], [0.72, 76, 0.18], [0.92, 79, 0.7]];
  for (const [dt, m, d] of notes) brass(t + dt, hz(m), d);
  const end = t + (level === 1 ? 0.28 : 0.92);
  for (const m of level === 3 ? [60, 64, 67, 72] : [64, 67]) brass(end, hz(m), level === 3 ? 1.1 : 0.6, 0.06);
  if (level === 3) { crowdRoar(true); cymbal(end); }
}
function cymbal(at: number) {
  const b = filt('highpass', 6000, 0.5); const g = env(at, 0.005, 0.18, 0.05, 1.6);
  noise(b, at, 1.8); b.connect(g).connect(sfxBus!);
}

/** 박수 (입단 발표) */
export function applause(sec = 2) {
  if (!ready() || !prefs.sfx) return;
  const t = ctx!.currentTime;
  const n = Math.round(sec * 26);
  for (let i = 0; i < n; i++) {
    const at = t + Math.random() * sec, b = filt('bandpass', 1100 + Math.random() * 1400, 1.4);
    const g = env(at, 0.002, 0.05 + Math.random() * 0.05, 0.004, 0.05);
    noise(b, at, 0.07); b.connect(g).connect(sfxBus!);
  }
}

// ───────── 배경 ─────────
/** 경기 중 관중 웅성거림 (계속, 가끔 커졌다 작아짐) */
function startCrowd() {
  const c = ctx!, t = c.currentTime;
  const out = c.createGain(); out.gain.setValueAtTime(0.0001, t); out.gain.exponentialRampToValueAtTime(0.5, t + 1.5);
  out.connect(musicBus!);
  const srcs: AudioScheduledSourceNode[] = [];
  for (const [f, q, lv] of [[380, 0.6, 0.6], [900, 0.8, 0.35], [2000, 1, 0.1]] as const) {
    const b = filt('bandpass', f, q), g = c.createGain(); g.gain.value = lv;
    const s = c.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.connect(b).connect(g).connect(out); s.start(t, Math.random());
    // 파도처럼: 느린 떨림
    const lfo = c.createOscillator(); lfo.frequency.value = 0.07 + Math.random() * 0.08;
    const lg = c.createGain(); lg.gain.value = lv * 0.4; lfo.connect(lg).connect(g.gain); lfo.start(t);
    srcs.push(s, lfo);
  }
  return () => { const e = c.currentTime; out.gain.setTargetAtTime(0.0001, e, 0.4); for (const s of srcs) s.stop(e + 2); };
}

/** 메뉴 배경 음악: 경기장 응원가 느낌의 짧은 반복 (D장조 I–V–vi–IV, 96bpm) — 미리 조금씩 예약해 두는 방식 */
function startMenu() {
  const c = ctx!;
  const out = c.createGain(); out.gain.setValueAtTime(0.0001, c.currentTime); out.gain.exponentialRampToValueAtTime(1, c.currentTime + 2);
  out.connect(musicBus!);
  const beat = 60 / 96, bar = beat * 4;
  // 화음 (MIDI): D · A · Bm · G
  const chords = [[62, 66, 69], [61, 64, 69], [59, 62, 66], [59, 62, 67]];
  const bass = [38, 33, 35, 31];
  // 멜로디 (2마디 단위, 응원가처럼 단순하게) [박, 음, 길이(박)]
  const mel: [number, number, number][][] = [
    [[0, 74, 1], [1, 74, 0.5], [1.5, 76, 0.5], [2, 78, 1.5]], [[0, 76, 1], [1, 73, 1], [2, 69, 2]],
    [[0, 71, 1], [1, 74, 0.5], [1.5, 78, 0.5], [2, 76, 1.5]], [[0, 74, 1], [1, 71, 1], [2, 74, 2]],
  ];
  let barN = 0, next = c.currentTime + 0.1;
  const tick = () => {
    while (next < c.currentTime + 1.2) {
      const k = barN % 4, t = next;
      // 패드
      const pg = c.createGain(); pg.gain.setValueAtTime(0.0001, t); pg.gain.exponentialRampToValueAtTime(0.05, t + 0.4); pg.gain.setValueAtTime(0.05, t + bar - 0.3); pg.gain.exponentialRampToValueAtTime(0.0001, t + bar + 0.1);
      const pf = filt('lowpass', 1400, 0.5); pf.connect(pg).connect(out);
      for (const m of chords[k]) for (const det of [-8, 8]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det; o.connect(pf); o.start(t); o.stop(t + bar + 0.2); }
      // 베이스 (8분음)
      for (let i = 0; i < 8; i++) {
        const at = t + i * beat / 2, o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = hz(bass[k] + (i % 2 ? 12 : 0));
        const g = env(at, 0.005, 0.16, 0.08, 0.12); o.connect(g).connect(out); o.start(at); o.stop(at + 0.3);
      }
      // 드럼: 쿵 (1 · 3박) · 짝 (2 · 4박, 박수) · 칙 (8분)
      for (let i = 0; i < 4; i++) {
        const at = t + i * beat;
        if (i % 2 === 0) { const o = c.createOscillator(); o.frequency.setValueAtTime(120, at); o.frequency.exponentialRampToValueAtTime(42, at + 0.15); const g = env(at, 0.003, 0.4, 0.02, 0.2); o.connect(g).connect(out); o.start(at); o.stop(at + 0.3); }
        else { const b = filt('bandpass', 1500, 0.9); const g = env(at, 0.002, 0.18, 0.01, 0.12); noise(b, at, 0.16); b.connect(g).connect(out); }
        for (const h of [0, 0.5]) { const ht = at + h * beat; const b = filt('highpass', 7000); const g = env(ht, 0.001, 0.035, 0.005, 0.04); noise(b, ht, 0.06); b.connect(g).connect(out); }
      }
      // 멜로디: 두 바퀴에 한 번 (계속 나오면 지겹다)
      if (Math.floor(barN / 4) % 2 === 1) for (const [b0, m, d] of mel[k]) brass(t + b0 * beat, hz(m), d * beat * 0.85, 0.05, out);
      next += bar; barN++;
    }
  };
  tick();
  const id = setInterval(tick, 300);
  return () => { clearInterval(id); out.gain.setTargetAtTime(0.0001, c.currentTime, 0.5); setTimeout(() => out.disconnect(), 3000); };
}

function syncBgm() {
  if (!ready()) return;
  const kind = prefs.music ? want : null;
  if (playing?.kind === kind) return;
  playing?.stop(); playing = null;
  if (kind === 'menu') playing = { kind, stop: startMenu() };
  else if (kind === 'crowd') playing = { kind, stop: startCrowd() };
}
/** 틀 배경: 'menu' (메뉴 · 홈) · 'crowd' (경기 중) · null (끔) */
export function setBgm(kind: Bgm) { want = kind; syncBgm(); }
