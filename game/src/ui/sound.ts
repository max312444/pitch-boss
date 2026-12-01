// 소리: 음원 파일 없이 브라우저 안에서 직접 만든다 (Web Audio) — 저작권 걱정 없음 · 용량 0
// 효과음 (경기 휘슬 · 사진 셔터 · 박수 · 팡파르) 과 배경 음악 (메뉴: 응원가 느낌 · 경기: 전투적인 느낌)
// 브라우저 규칙: 처음 누르기 전에는 소리를 낼 수 없어서, 첫 터치 · 클릭 때 켠다

export interface SoundPrefs { sfx: boolean; music: boolean; volume: number }
let prefs: SoundPrefs = { sfx: true, music: true, volume: 0.6 };
let ctx: AudioContext | null = null;
let master: GainNode | null = null, sfxBus: GainNode | null = null, musicBus: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
type Bgm = 'menu' | 'battle' | null;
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
  duck(kind === 'full' ? 2 : 1.2);
  if (kind === 'kickoff') whistleOnce(t, 0.55);
  else if (kind === 'half') { whistleOnce(t, 0.22); whistleOnce(t + 0.34, 0.5); }
  else { whistleOnce(t, 0.2); whistleOnce(t + 0.32, 0.2); whistleOnce(t + 0.64, 0.8); }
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

/** 경기 배경 음악: 전투적인 느낌 (D단조 i–VI–VII–V, 132bpm) — 쉬지 않는 베이스 · 16분 현악 반복 · 북 · 금관 찌르기.
 *  잡음 없이 음만으로 (북도 음높이가 떨어지는 사인파). 8마디마다 단계가 올라가 점점 격해진다 */
function startBattle() {
  const c = ctx!;
  const out = c.createGain(); out.gain.setValueAtTime(0.0001, c.currentTime); out.gain.exponentialRampToValueAtTime(0.85, c.currentTime + 1.2);
  out.connect(musicBus!);
  const beat = 60 / 132, bar = beat * 4, s16 = beat / 4;
  // 화음 (MIDI): Dm · Bb · C · A
  const roots = [38, 34, 36, 33];
  const chords = [[62, 65, 69], [58, 62, 65], [60, 64, 67], [57, 61, 64]];
  // 16분 현악 반복: 화음 음을 오르내림 (0 · 1 · 2 = 화음 음, 3 = 한 옥타브 위 근음)
  const arp = [0, 1, 2, 1, 0, 1, 2, 3, 0, 1, 2, 1, 2, 3, 2, 1];
  // 영웅적인 금관 선율 (2마디 단위) [박, 음, 길이(박)]
  const mel: [number, number, number][][] = [
    [[0, 74, 1.5], [1.5, 77, 0.5], [2, 76, 1], [3, 74, 1]], [[0, 70, 2], [2, 72, 1], [3, 74, 1]],
    [[0, 72, 1.5], [1.5, 76, 0.5], [2, 79, 1], [3, 77, 1]], [[0, 76, 3], [3, 73, 1]],
  ];
  const kick = (at: number, lv = 0.5) => { const o = c.createOscillator(); o.frequency.setValueAtTime(110, at); o.frequency.exponentialRampToValueAtTime(40, at + 0.18); const g = env(at, 0.002, lv, 0.03, 0.22); o.connect(g).connect(out); o.start(at); o.stop(at + 0.35); };
  // 큰북 (태고 느낌): 낮은 사인 + 배음
  const tom = (at: number, f: number, lv = 0.3) => { for (const [m, l] of [[1, 1], [1.5, 0.35]] as const) { const o = c.createOscillator(); o.frequency.setValueAtTime(f * m * 1.4, at); o.frequency.exponentialRampToValueAtTime(f * m, at + 0.08); const g = env(at, 0.003, lv * l, 0.02, 0.32); o.connect(g).connect(out); o.start(at); o.stop(at + 0.45); } };
  // 스네어 대신: 짧고 단단한 음 (삼각파, 잡음 없이)
  const snap = (at: number, lv = 0.12) => { const o = c.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(330, at); o.frequency.exponentialRampToValueAtTime(180, at + 0.06); const g = env(at, 0.001, lv, 0.01, 0.09); o.connect(g).connect(out); o.start(at); o.stop(at + 0.15); };
  let barN = 0, next = c.currentTime + 0.05;
  const tick = () => {
    while (next < c.currentTime + 1.0) {
      const k = barN % 4, t = next, stage = Math.min(3, Math.floor(barN / 8));   // 0 → 3 점점 격하게
      // 베이스: 8분 쉬지 않고 (근음 · 옥타브 오르내림)
      const bf = filt('lowpass', 520 + stage * 120, 2); bf.connect(out);
      for (let i = 0; i < 8; i++) {
        const at = t + i * beat / 2, o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(roots[k] + (i % 4 === 3 ? 12 : 0));
        const g = env(at, 0.004, 0.13, beat / 2 * 0.55, 0.06); o.connect(g).connect(bf); o.start(at); o.stop(at + beat / 2 + 0.1);
      }
      // 16분 현악 반복 (스타카토)
      const sf = filt('lowpass', 1700 + stage * 300, 1); sf.connect(out);
      for (let i = 0; i < 16; i++) {
        const at = t + i * s16, idx = arp[i], m = idx === 3 ? chords[k][0] + 12 : chords[k][idx];
        for (const det of [-7, 7]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det; const g = env(at, 0.003, i % 4 === 0 ? 0.035 : 0.022, s16 * 0.35, 0.05); o.connect(g).connect(sf); o.start(at); o.stop(at + s16 + 0.1); }
      }
      // 북: 쿵 (1 · 2& · 3) · 단단한 딱 (2 · 4) · 마지막 마디는 큰북 몰아치기
      kick(t); kick(t + beat * 1.5, 0.35); kick(t + beat * 2);
      snap(t + beat); snap(t + beat * 3);
      if (stage >= 1) for (let i = 0; i < 4; i++) tom(t + i * beat, 70, 0.14);
      if (k === 3) [0, 0.5, 0.75, 1].forEach((x, i) => tom(t + beat * 2 + x * beat * 2, [98, 87, 78, 65][i], 0.28));
      // 금관 찌르기: 마디 첫 박 · 2박 반 (짧고 세게)
      if (stage >= 1) for (const at of [t, t + beat * 2.5]) for (const m of chords[k]) brass(at, hz(m), 0.14, 0.035, out);
      // 선율: 두 번째 단계부터, 8마디 중 뒤 4마디
      if (stage >= 2 && Math.floor(barN / 4) % 2 === 1) for (const [b0, m, d] of mel[k]) brass(t + b0 * beat, hz(m), d * beat * 0.9, 0.055, out);
      next += bar; barN++;
    }
  };
  tick();
  const id = setInterval(tick, 250);
  return () => { clearInterval(id); out.gain.setTargetAtTime(0.0001, c.currentTime, 0.35); setTimeout(() => out.disconnect(), 3000); };
}

/** 휘슬이 잘 들리게 잠깐 음악을 줄인다 */
function duck(sec: number) {
  if (!ctx || !musicBus || !prefs.music) return;
  const t = ctx.currentTime;
  musicBus.gain.cancelScheduledValues(t);
  musicBus.gain.setTargetAtTime(MUSIC_LEVEL * 0.3, t, 0.05);
  musicBus.gain.setTargetAtTime(MUSIC_LEVEL, t + sec, 0.3);
}

function syncBgm() {
  if (!ready()) return;
  const kind = prefs.music ? want : null;
  if (playing?.kind === kind) return;
  playing?.stop(); playing = null;
  if (kind === 'menu') playing = { kind, stop: startMenu() };
  else if (kind === 'battle') playing = { kind, stop: startBattle() };
}
/** 틀 배경: 'menu' (메뉴 · 홈) · 'battle' (경기 중, 킥오프부터) · null (끔) */
export function setBgm(kind: Bgm) { want = kind; syncBgm(); }
